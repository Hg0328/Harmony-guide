import type { Note } from "@/lib/types";
import { ANALYSIS } from "./constants";

/** Approximate tempo from inter-onset-interval voting, folded into [bpmMin, bpmMax). */
export function estimateBpm(notes: Note[]): number | undefined {
  if (notes.length < 4) return undefined;
  const bins = new Float64Array(ANALYSIS.bpmMax + 2);
  for (let i = 1; i < notes.length; i++) {
    const ioi = notes[i].startSec - notes[i - 1].startSec;
    if (ioi < 0.1) continue;
    let bpm = 60 / ioi;
    while (bpm < ANALYSIS.bpmMin) bpm *= 2;
    while (bpm >= ANALYSIS.bpmMax) bpm /= 2;
    if (bpm < ANALYSIS.bpmMin) continue;
    const c = Math.round(bpm);
    // Spread votes to neighbouring bins to tolerate jitter.
    bins[c] += 1;
    bins[c - 1] += 0.5;
    bins[c + 1] += 0.5;
  }
  let best = -1;
  let bestVotes = 0;
  for (let b = ANALYSIS.bpmMin; b < ANALYSIS.bpmMax; b++) {
    if (bins[b] > bestVotes) {
      bestVotes = bins[b];
      best = b;
    }
  }
  return best > 0 ? best : undefined;
}
