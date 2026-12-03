import type { Note } from "@/lib/types";
import { ANALYSIS } from "./constants";

interface Run {
  midi: number;
  start: number;
  end: number; // exclusive
}

/**
 * Mark frames whose short-window energy dips well below the local peak as unvoiced, so that a
 * short re-articulation gap between two same-pitch notes becomes visible to the segmenter.
 */
function markEnergyDips(midi: Float64Array, energy: Float64Array): Float64Array {
  const out = Float64Array.from(midi);
  const r = ANALYSIS.energyPeakFrames;
  for (let i = 0; i < out.length; i++) {
    if (Number.isNaN(out[i])) continue;
    let peak = 0;
    for (let j = Math.max(0, i - r); j <= Math.min(energy.length - 1, i + r); j++) peak = Math.max(peak, energy[j]);
    if (energy[i] < ANALYSIS.energyDipRatio * peak) out[i] = NaN;
  }
  return out;
}

/**
 * Split a per-frame MIDI track (NaN = unvoiced) into notes.
 * frameSec = hop duration; offsetSec = time of the first frame's centre.
 */
export function segmentNotes(
  midiIn: Float64Array,
  frameSec: number,
  offsetSec = 0,
  energy?: Float64Array,
): Note[] {
  const midi = energy ? markEnergyDips(midiIn, energy) : midiIn;
  // 1. Runs of identical rounded pitch.
  const runs: Run[] = [];
  for (let i = 0; i < midi.length; i++) {
    if (Number.isNaN(midi[i])) continue;
    const m = Math.round(midi[i]);
    const last = runs[runs.length - 1];
    if (last && last.midi === m && last.end === i) last.end = i + 1;
    else runs.push({ midi: m, start: i, end: i + 1 });
  }

  // 2. Drop runs shorter than the minimum note length.
  const minFrames = Math.max(1, Math.round(ANALYSIS.minNoteSec / frameSec));
  const kept = runs.filter((r) => r.end - r.start >= minFrames);

  // 3. Merge same-pitch runs separated by a short gap. A gap containing voiced frames is pitch
  //    wobble inside one note; a fully unvoiced gap is a re-articulation, so it only bridges
  //    tracker dropouts (a couple of frames).
  const maxVoicedGap = Math.round(ANALYSIS.maxGapSec / frameSec);
  const maxUnvoicedGap = Math.round(ANALYSIS.maxUnvoicedGapSec / frameSec);
  const hasVoiced = (from: number, to: number) => {
    for (let i = from; i < to; i++) if (!Number.isNaN(midi[i])) return true;
    return false;
  };
  const merged: Run[] = [];
  for (const r of kept) {
    const last = merged[merged.length - 1];
    if (last && last.midi === r.midi) {
      const gap = r.start - last.end;
      const limit = hasVoiced(last.end, r.start) ? maxVoicedGap : maxUnvoicedGap;
      if (gap <= limit) {
        last.end = r.end;
        continue;
      }
    }
    merged.push({ ...r });
  }

  return merged.map((r) => ({
    startSec: offsetSec + r.start * frameSec,
    durationSec: (r.end - r.start) * frameSec,
    midi: r.midi,
  }));
}
