/**
 * Pitch frames → voicing decision → median smoothing → MIDI note segmentation. Pure.
 */
import type { Note } from "../../types";
import type { PitchFrame } from "./yin";

export interface SegmentOptions {
  /** Max YIN aperiodicity for a frame to count as voiced. Default 0.2. */
  maxAperiodicity: number;
  /** Absolute RMS floor for voicing. Default 0.005 (≈ -46 dBFS). */
  minRms: number;
  /** RMS floor relative to the loudest frame. Default 0.1 (-20 dB). */
  relativeRms: number;
  /** Median filter length in frames (odd). Default 5. */
  medianFrames: number;
  /** Notes shorter than this are absorbed into a touching neighbour or dropped. Default 0.08 s. */
  minNoteSec: number;
  /** Same-pitch notes separated by an unvoiced gap up to this length are merged. Default 0.05 s. */
  maxGapSec: number;
}

export const DEFAULT_SEGMENT_OPTIONS: SegmentOptions = {
  maxAperiodicity: 0.2,
  minRms: 0.005,
  relativeRms: 0.1,
  medianFrames: 5,
  minNoteSec: 0.08,
  maxGapSec: 0.05,
};

export function hzToMidi(hz: number): number {
  return 69 + 12 * Math.log2(hz / 440);
}

/**
 * Per-frame fractional MIDI pitch, or NaN for unvoiced frames.
 * Median smoothing is applied within each contiguous voiced run only, so
 * silence never pulls a note's pitch.
 */
export function voicedMidiTrack(
  frames: PitchFrame[],
  opts: SegmentOptions = DEFAULT_SEGMENT_OPTIONS,
): Float64Array {
  let maxRms = 0;
  for (const f of frames) if (f.rms > maxRms) maxRms = f.rms;
  const gate = Math.max(opts.minRms, opts.relativeRms * maxRms);

  const raw = new Float64Array(frames.length);
  for (let i = 0; i < frames.length; i++) {
    const f = frames[i];
    const voiced = f.hz > 0 && f.aperiodicity <= opts.maxAperiodicity && f.rms >= gate;
    raw[i] = voiced ? hzToMidi(f.hz) : NaN;
  }
  return medianWithinRuns(raw, opts.medianFrames);
}

export function medianWithinRuns(track: Float64Array, size: number): Float64Array {
  const half = Math.max(0, Math.floor(size / 2));
  const out = new Float64Array(track.length);
  const buf: number[] = [];
  let i = 0;
  while (i < track.length) {
    if (Number.isNaN(track[i])) {
      out[i] = NaN;
      i++;
      continue;
    }
    let j = i;
    while (j < track.length && !Number.isNaN(track[j])) j++;
    for (let k = i; k < j; k++) {
      buf.length = 0;
      for (let m = Math.max(i, k - half); m <= Math.min(j - 1, k + half); m++) buf.push(track[m]);
      buf.sort((a, b) => a - b);
      out[k] = buf[buf.length >> 1];
    }
    i = j;
  }
  return out;
}

interface Run {
  /** First and last frame index (inclusive). */
  a: number;
  b: number;
  midi: number;
  /** Fractional pitches, kept to re-estimate the note pitch after merges. */
  pitches: number[];
}

/** Convert a smoothed per-frame MIDI track into discrete notes. */
export function segmentNotes(
  track: Float64Array,
  frameTimes: ArrayLike<number>,
  hopSec: number,
  opts: SegmentOptions = DEFAULT_SEGMENT_OPTIONS,
): Note[] {
  const startOf = (r: Run) => frameTimes[r.a] - hopSec / 2;
  const endOf = (r: Run) => frameTimes[r.b] + hopSec / 2;
  const dur = (r: Run) => endOf(r) - startOf(r);
  const touching = (l: Run, r: Run) => r.a === l.b + 1;

  // 1. Group consecutive voiced frames with the same rounded pitch.
  let runs: Run[] = [];
  for (let i = 0; i < track.length; i++) {
    const v = track[i];
    if (Number.isNaN(v)) continue;
    const m = Math.round(v);
    const last = runs[runs.length - 1];
    if (last && last.b === i - 1 && last.midi === m) {
      last.b = i;
      last.pitches.push(v);
    } else {
      runs.push({ a: i, b: i, midi: m, pitches: [v] });
    }
  }

  // 2. Absorb short runs into a touching neighbour (transitions, vibrato flips).
  //    Shortest first, so a note's body wins over its glide frames.
  let changed = true;
  while (changed) {
    changed = false;
    let idx = -1;
    for (let k = 0; k < runs.length; k++) {
      const r = runs[k];
      if (dur(r) >= opts.minNoteSec) continue;
      const prev = runs[k - 1];
      const next = runs[k + 1];
      if ((prev && touching(prev, r)) || (next && touching(r, next))) {
        if (idx < 0 || dur(r) < dur(runs[idx])) idx = k;
      }
    }
    if (idx >= 0) {
      const r = runs[idx];
      const prev = runs[idx - 1];
      const next = runs[idx + 1];
      const canPrev = prev && touching(prev, r);
      const canNext = next && touching(r, next);
      let target: Run;
      if (canPrev && canNext) {
        target = Math.abs(prev.midi - r.midi) <= Math.abs(next.midi - r.midi) ? prev : next;
      } else {
        target = canPrev ? prev : next;
      }
      target.a = Math.min(target.a, r.a);
      target.b = Math.max(target.b, r.b);
      target.pitches.push(...r.pitches);
      runs.splice(idx, 1);
      changed = true;
    }
  }

  // 3. Merge same-pitch runs across short gaps (consonants, brief dropouts).
  const merged: Run[] = [];
  for (const r of runs) {
    const last = merged[merged.length - 1];
    if (last && last.midi === r.midi && startOf(r) - endOf(last) <= opts.maxGapSec + 1e-9) {
      last.b = r.b;
      last.pitches.push(...r.pitches);
    } else {
      merged.push(r);
    }
  }
  runs = merged;

  // 4. Drop what is still too short; set the pitch from the median of all frames.
  const notes: Note[] = [];
  for (const r of runs) {
    if (dur(r) < opts.minNoteSec - 1e-9) continue;
    const sorted = [...r.pitches].sort((x, y) => x - y);
    notes.push({
      startSec: round3(Math.max(0, startOf(r))),
      durationSec: round3(dur(r)),
      midi: Math.round(sorted[sorted.length >> 1]),
    });
  }
  return notes;
}

function round3(x: number): number {
  return Math.round(x * 1000) / 1000;
}
