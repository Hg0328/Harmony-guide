/**
 * Approximate tempo from an inter-onset-interval (IOI) histogram of note starts.
 * Melody-only onsets are sparse, so the result has octave ambiguity (60 vs 120)
 * and is folded into [minBpm, 2 * minBpm). Treat as a hint, not ground truth.
 */
import type { Note } from "../../types";

export interface TempoOptions {
  /** Lower bound of the one-octave folding range. Default 80 → range [80, 160). */
  minBpm: number;
  /** Compare each onset with up to this many following onsets. Default 4. */
  neighbours: number;
  /** Ignore IOIs longer than this (seconds). Default 2.5. */
  maxIoiSec: number;
  /** Ignore IOIs shorter than this (seconds). Default 0.1. */
  minIoiSec: number;
  /** Gaussian smear of each vote in BPM. Default 2. */
  sigmaBpm: number;
  /** Need at least this many onsets. Default 4. */
  minOnsets: number;
}

export const DEFAULT_TEMPO_OPTIONS: TempoOptions = {
  minBpm: 80,
  neighbours: 4,
  maxIoiSec: 2.5,
  minIoiSec: 0.1,
  sigmaBpm: 2,
  minOnsets: 4,
};

export function estimateBpm(notes: Note[], opts: TempoOptions = DEFAULT_TEMPO_OPTIONS): number | undefined {
  const onsets = [...new Set(notes.map((n) => n.startSec))].sort((a, b) => a - b);
  if (onsets.length < opts.minOnsets) return undefined;

  const lo = opts.minBpm;
  const hi = 2 * opts.minBpm;
  const bins = new Float64Array(hi - lo);
  let votes = 0;

  for (let i = 0; i < onsets.length; i++) {
    for (let k = 1; k <= opts.neighbours && i + k < onsets.length; k++) {
      const ioi = onsets[i + k] - onsets[i];
      if (ioi < opts.minIoiSec || ioi > opts.maxIoiSec) continue;
      let bpm = 60 / ioi;
      while (bpm < lo) bpm *= 2;
      while (bpm >= hi) bpm /= 2;
      const w = 1 / k;
      votes++;
      for (let b = 0; b < bins.length; b++) {
        const d = lo + b - bpm;
        bins[b] += w * Math.exp(-(d * d) / (2 * opts.sigmaBpm * opts.sigmaBpm));
      }
    }
  }
  if (votes === 0) return undefined;

  let peak = 0;
  for (let b = 1; b < bins.length; b++) if (bins[b] > bins[peak]) peak = b;
  // Refine with a weighted mean around the peak bin.
  let num = 0;
  let den = 0;
  for (let b = Math.max(0, peak - 3); b <= Math.min(bins.length - 1, peak + 3); b++) {
    num += (lo + b) * bins[b];
    den += bins[b];
  }
  return Math.round(num / den);
}
