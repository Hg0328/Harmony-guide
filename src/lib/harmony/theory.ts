import type { Note } from "@/lib/types";

export type Mode = "major" | "minor";

export interface ParsedKey {
  tonic: number; // pitch class 0..11
  mode: Mode;
}

/** Scale intervals in semitones from the tonic (natural minor for "minor"). */
export const SCALES: Record<Mode, readonly number[]> = {
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
};

const MAJOR_NAMES = ["C", "Db", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];
const MINOR_NAMES = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "G#", "A", "Bb", "B"];

const LETTER_PC: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

export function formatKey(k: ParsedKey): string {
  const names = k.mode === "major" ? MAJOR_NAMES : MINOR_NAMES;
  return `${names[k.tonic]} ${k.mode}`;
}

/** Parses strings such as "G major", "F# minor", "Bb major". Returns null if unparseable. */
export function parseKey(key: string | undefined): ParsedKey | null {
  if (!key) return null;
  const m = /^\s*([A-Ga-g])([#b♯♭]?)\s*(major|minor|maj|min|m)?\s*$/.exec(key);
  if (!m) return null;
  let pc = LETTER_PC[m[1].toUpperCase()];
  if (m[2] === "#" || m[2] === "♯") pc += 1;
  if (m[2] === "b" || m[2] === "♭") pc -= 1;
  const modeWord = (m[3] ?? "major").toLowerCase();
  const mode: Mode = modeWord === "major" || modeWord === "maj" ? "major" : "minor";
  return { tonic: ((pc % 12) + 12) % 12, mode };
}

// Krumhansl–Kessler key profiles (Krumhansl & Kessler, 1982), as used by Krumhansl–Schmuckler.
const KS_PROFILE: Record<Mode, readonly number[]> = {
  major: [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88],
  minor: [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17],
};

function pc(midi: number): number {
  return ((Math.round(midi) % 12) + 12) % 12;
}

function correlation(a: readonly number[], b: readonly number[]): number {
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
 * Duration-weighted Krumhansl–Schmuckler key detection.
 * Ties resolve to the first candidate in order (major before minor, tonic 0..11).
 * Empty input yields C major.
 */
export function detectKey(notes: readonly Note[]): ParsedKey {
  const hist = new Array<number>(12).fill(0);
  for (const n of notes) {
    const w = Number.isFinite(n.durationSec) && n.durationSec > 0 ? n.durationSec : 0;
    hist[pc(n.midi)] += w;
  }
  if (hist.every((v) => v === 0)) {
    for (const n of notes) hist[pc(n.midi)] += 1;
  }
  let best: ParsedKey = { tonic: 0, mode: "major" };
  let bestScore = -Infinity;
  for (const mode of ["major", "minor"] as const) {
    for (let tonic = 0; tonic < 12; tonic++) {
      const rotated = KS_PROFILE[mode].map((_, i) => KS_PROFILE[mode][(i - tonic + 12) % 12]);
      const score = correlation(hist, rotated);
      if (score > bestScore + 1e-12) {
        bestScore = score;
        best = { tonic, mode };
      }
    }
  }
  return best;
}

/** Absolute diatonic step index (7 per octave, step 0 = tonic nearest C4) -> MIDI pitch. */
export function stepToMidi(key: ParsedKey, step: number): number {
  const oct = Math.floor(step / 7);
  const deg = step - oct * 7;
  return 60 + key.tonic + 12 * oct + SCALES[key.mode][deg];
}

/**
 * MIDI pitch -> diatonic step index. Scale tones map exactly. Chromatic tones map to the
 * nearest scale tone; on a tie, the one nearer the previous step (else the lower).
 */
export function midiToStep(key: ParsedKey, midi: number, prevStep?: number): number {
  const rel = Math.round(midi) - 60 - key.tonic;
  const oct = Math.floor(rel / 12);
  const r = rel - 12 * oct;
  const scale = SCALES[key.mode];
  let deg = 0;
  for (let i = 0; i < 7; i++) if (scale[i] <= r) deg = i;
  const lower = oct * 7 + deg;
  if (scale[deg] === r) return lower;
  const upper = lower + 1;
  const dLow = r - scale[deg];
  const dUp = stepToMidi(key, upper) - 60 - key.tonic - rel;
  if (dLow < dUp) return lower;
  if (dUp < dLow) return upper;
  if (prevStep !== undefined && Math.abs(prevStep - upper) < Math.abs(prevStep - lower)) return upper;
  return lower;
}

/** Triads (scale degrees 0..6) for I, IV, V, vi, in priority order. */
export const CHORDS: ReadonlyArray<{ root: number; tones: readonly number[] }> = [
  { root: 0, tones: [0, 2, 4] },
  { root: 3, tones: [3, 5, 0] },
  { root: 4, tones: [4, 6, 1] },
  { root: 5, tones: [5, 0, 2] },
];
