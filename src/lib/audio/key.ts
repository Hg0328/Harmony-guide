import type { Note } from "@/lib/types";

// Krumhansl-Kessler probe-tone profiles (Krumhansl 1990), index 0 = tonic.
const MAJOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const MINOR = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
const NAMES = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];

function correlate(a: number[], b: number[]): number {
  const n = a.length;
  const ma = a.reduce((s, v) => s + v, 0) / n;
  const mb = b.reduce((s, v) => s + v, 0) / n;
  let num = 0;
  let da = 0;
  let db = 0;
  for (let i = 0; i < n; i++) {
    num += (a[i] - ma) * (b[i] - mb);
    da += (a[i] - ma) ** 2;
    db += (b[i] - mb) ** 2;
  }
  return da === 0 || db === 0 ? 0 : num / Math.sqrt(da * db);
}

/**
 * Approximate key via Krumhansl-Schmuckler on a duration-weighted pitch-class histogram.
 * confidence = best Pearson r clamped to 0..1 (approximate, not calibrated).
 */
export function estimateKey(notes: Note[]): { key: string; confidence: number } | undefined {
  if (notes.length === 0) return undefined;
  const hist = new Array<number>(12).fill(0);
  for (const n of notes) hist[((n.midi % 12) + 12) % 12] += n.durationSec;

  let best = { key: "", r: -Infinity };
  for (let tonic = 0; tonic < 12; tonic++) {
    // Profile rotated so its tonic lands on pitch class `tonic`.
    const rotate = (profile: number[]) => hist.map((_, i) => profile[(i - tonic + 12) % 12]);
    const rMajor = correlate(hist, rotate(MAJOR));
    const rMinor = correlate(hist, rotate(MINOR));
    if (rMajor > best.r) best = { key: `${NAMES[tonic]} major`, r: rMajor };
    if (rMinor > best.r) best = { key: `${NAMES[tonic]} minor`, r: rMinor };
  }
  return { key: best.key, confidence: Math.min(1, Math.max(0, best.r)) };
}
