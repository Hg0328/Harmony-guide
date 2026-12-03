import type { Note } from "../types";

export type Mode = "major" | "minor";

export interface Key {
  /** Pitch class of the tonic, 0 = C … 11 = B. */
  tonic: number;
  mode: Mode;
  /** Display name, e.g. "G major". */
  name: string;
}

/**
 * Krumhansl–Kessler key profiles (Krumhansl & Kessler 1982, "Tracing the
 * dynamic changes in perceived tonal organization…", Psychological Review 89).
 * Index 0 = tonic.
 */
const MAJOR_PROFILE = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const MINOR_PROFILE = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

/** Conventional tonic spellings (fewest accidentals in the key signature). */
const MAJOR_TONIC_NAMES = ["C", "Db", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];
const MINOR_TONIC_NAMES = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "G#", "A", "Bb", "B"];

const LETTER_PC: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

export const DEFAULT_KEY: Key = { tonic: 0, mode: "major", name: "C major" };

export function pitchClass(midi: number): number {
  return ((Math.round(midi) % 12) + 12) % 12;
}

function makeKey(tonic: number, mode: Mode): Key {
  const names = mode === "major" ? MAJOR_TONIC_NAMES : MINOR_TONIC_NAMES;
  return { tonic, mode, name: `${names[tonic]} ${mode}` };
}

/**
 * Parse strings like "G major", "Bb minor", "F#m", "a min", "Eb".
 * Returns null when the string is not a recognisable key.
 */
export function parseKey(input: string | undefined): Key | null {
  if (!input) return null;
  const m = /^\s*([A-Ga-g])([#b♯♭]*)\s*(major|maj|minor|min|m)?\s*$/i.exec(input);
  if (!m) return null;
  const letter = m[1].toUpperCase();
  let pc = LETTER_PC[letter];
  for (const acc of m[2]) pc += acc === "#" || acc === "♯" ? 1 : -1;
  pc = ((pc % 12) + 12) % 12;
  const modeToken = (m[3] ?? "").toLowerCase();
  const mode: Mode = modeToken.startsWith("min") || modeToken === "m" ? "minor" : "major";
  // Keep the caller's tonic spelling (e.g. "A#" stays "A#").
  const tonicName = letter + m[2].replace(/♯/g, "#").replace(/♭/g, "b");
  return { tonic: pc, mode, name: `${tonicName} ${mode}` };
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

/**
 * Duration-weighted Krumhansl–Schmuckler key finding. Ties are broken by a
 * fixed iteration order (C major, C minor, C# major, …) so the result is
 * deterministic. Returns C major for an empty melody.
 */
export function detectKey(notes: readonly Note[]): Key {
  if (notes.length === 0) return DEFAULT_KEY;
  const hist = new Array<number>(12).fill(0);
  let total = 0;
  for (const n of notes) {
    const w = Math.max(0, n.durationSec);
    hist[pitchClass(n.midi)] += w;
    total += w;
  }
  if (total === 0) {
    // All zero-length notes: fall back to note counts.
    for (const n of notes) hist[pitchClass(n.midi)] += 1;
  }

  let best = DEFAULT_KEY;
  let bestScore = -Infinity;
  for (let tonic = 0; tonic < 12; tonic++) {
    for (const mode of ["major", "minor"] as const) {
      const profile = mode === "major" ? MAJOR_PROFILE : MINOR_PROFILE;
      const rotated = hist.map((_, pc) => profile[(pc - tonic + 12) % 12]);
      const score = pearson(hist, rotated);
      if (score > bestScore) {
        bestScore = score;
        best = makeKey(tonic, mode);
      }
    }
  }
  return best;
}

/** Use the melody's declared key when it parses, otherwise detect it. */
export function resolveKey(declared: string | undefined, notes: readonly Note[]): Key {
  return parseKey(declared) ?? detectKey(notes);
}
