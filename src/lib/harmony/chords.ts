import type { Note } from "../types";
import type { Key } from "./key";
import { scaleDegree, scaleSteps } from "./scale";

/**
 * Chord roots available to the bass, as scale degrees: I, IV, V, vi in major
 * (i, iv, v, VI in natural minor). Order = preference when several fit.
 */
const ROOT_PREFERENCE = [0, 4, 3, 5] as const;

/** Degrees (0–6) contained in the diatonic triad built on `root`. */
function triad(root: number): number[] {
  return [root, (root + 2) % 7, (root + 4) % 7];
}

/**
 * One chord root (scale degree) per melody note. A chord is kept while it
 * still contains the melody note, to avoid changing harmony on every note;
 * chromatic melody notes keep the previous chord.
 */
export function inferChordRoots(notes: readonly Note[], key: Key): number[] {
  const roots: number[] = [];
  let prev = 0;
  for (const n of notes) {
    const deg = scaleDegree(n.midi, key);
    if (deg < 0) {
      roots.push(prev);
      continue;
    }
    const candidates = ROOT_PREFERENCE.filter((r) => triad(r).includes(deg));
    const chosen = candidates.includes(prev as (typeof ROOT_PREFERENCE)[number])
      ? prev
      : (candidates[0] ?? prev);
    roots.push(chosen);
    prev = chosen;
  }
  return roots;
}

/** Pitch class of a chord root given as a scale degree. */
export function rootPitchClass(root: number, key: Key): number {
  return (key.tonic + scaleSteps(key)[root]) % 12;
}
