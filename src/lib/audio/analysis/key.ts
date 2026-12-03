/**
 * Approximate key estimation: Krumhansl–Schmuckler algorithm with the
 * Krumhansl–Kessler (1982) probe-tone profiles, as published in
 * C. L. Krumhansl, "Cognitive Foundations of Musical Pitch" (1990).
 * Input is a duration-weighted pitch-class histogram of the extracted notes.
 */
import { Key, Midi } from "tonal";
import type { Note } from "../../types";

const MAJOR_PROFILE = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const MINOR_PROFILE = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

export interface KeyEstimate {
  /** Tonic + mode, e.g. "G major" / "F# minor" (tonal spelling). */
  key: string;
  tonicPitchClass: number;
  mode: "major" | "minor";
  /** Pearson correlation of the winning profile, -1..1. Approximate confidence only. */
  correlation: number;
}

export function pitchClassHistogram(notes: Note[]): number[] {
  const h = new Array<number>(12).fill(0);
  for (const n of notes) h[((n.midi % 12) + 12) % 12] += n.durationSec;
  return h;
}

/** Returns undefined when there are no notes or the histogram is flat. */
export function detectKey(notes: Note[]): KeyEstimate | undefined {
  const hist = pitchClassHistogram(notes);
  if (hist.every((v) => v === hist[0])) return undefined;

  let best: KeyEstimate | undefined;
  for (const mode of ["major", "minor"] as const) {
    const profile = mode === "major" ? MAJOR_PROFILE : MINOR_PROFILE;
    for (let tonic = 0; tonic < 12; tonic++) {
      const rotated = profile.map((_, i) => profile[(i - tonic + 12) % 12]);
      const r = pearson(hist, rotated);
      if (!best || r > best.correlation) {
        best = { key: keyName(tonic, mode), tonicPitchClass: tonic, mode, correlation: r };
      }
    }
  }
  return best;
}

/** Spell the tonic with whichever enharmonic gives the shorter key signature. */
export function keyName(tonicPitchClass: number, mode: "major" | "minor"): string {
  const midi = 60 + tonicPitchClass;
  const candidates = [
    Midi.midiToNoteName(midi, { pitchClass: true, sharps: true }),
    Midi.midiToNoteName(midi, { pitchClass: true, sharps: false }),
  ];
  const sigLen = (tonic: string) =>
    (mode === "major" ? Key.majorKey(tonic).keySignature : Key.minorKey(tonic).keySignature).length;
  const [sharp, flat] = candidates;
  const tonic = sigLen(flat) < sigLen(sharp) ? flat : sharp;
  return `${tonic} ${mode}`;
}

function pearson(a: number[], b: number[]): number {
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
  const den = Math.sqrt(da * db);
  return den === 0 ? 0 : num / den;
}
