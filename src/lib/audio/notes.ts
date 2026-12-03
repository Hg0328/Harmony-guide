import type { Note } from "@/lib/types";
import { ANALYSIS } from "./constants";

interface Run {
  midi: number;
  start: number;
  end: number; // exclusive
}

/**
 * Split a per-frame MIDI track (NaN = unvoiced) into notes.
 * frameSec = hop duration; offsetSec = time of the first frame's centre.
 */
export function segmentNotes(midi: Float64Array, frameSec: number, offsetSec = 0): Note[] {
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

  // 3. Merge same-pitch runs separated by a short gap.
  const maxGap = Math.round(ANALYSIS.maxGapSec / frameSec);
  const merged: Run[] = [];
  for (const r of kept) {
    const last = merged[merged.length - 1];
    if (last && last.midi === r.midi && r.start - last.end <= maxGap) last.end = r.end;
    else merged.push({ ...r });
  }

  return merged.map((r) => ({
    startSec: offsetSec + r.start * frameSec,
    durationSec: (r.end - r.start) * frameSec,
    midi: r.midi,
  }));
}
