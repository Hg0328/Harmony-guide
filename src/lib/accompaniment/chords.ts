import type { Note } from "@/lib/types";
import { spellMidi, vexKeySignature } from "@/lib/score/spelling";

export interface ChordWindow {
  startSec: number;
  endSec: number;
  /** Chord symbol in the key's spelling, e.g. "G", "Em", "F#m". */
  name: string;
  /** Root pitch class 0..11. */
  rootPc: number;
  /** Triad MIDI notes in closed position, root first. */
  midis: [number, number, number];
  /** Bass note (root, octave 2). */
  bass: number;
}

interface Candidate {
  /** Degree label for the prior only. */
  prior: number;
  /** Semitones above the tonic for root, third, fifth. */
  intervals: [number, number, number];
  minor: boolean;
}

/** Diatonic triads used for accompaniment. Priors favour I/IV/V (구현 선택, 튜닝되지 않음). */
function candidates(minorKey: boolean): Candidate[] {
  if (!minorKey) {
    return [
      { prior: 0.3, intervals: [0, 4, 7], minor: false }, // I
      { prior: 0.2, intervals: [5, 9, 0], minor: false }, // IV
      { prior: 0.2, intervals: [7, 11, 2], minor: false }, // V
      { prior: 0.05, intervals: [9, 0, 4], minor: true }, // vi
      { prior: 0, intervals: [2, 5, 9], minor: true }, // ii
    ];
  }
  return [
    { prior: 0.3, intervals: [0, 3, 7], minor: true }, // i
    { prior: 0.2, intervals: [5, 8, 0], minor: true }, // iv
    { prior: 0.2, intervals: [7, 11, 2], minor: false }, // V (raised leading tone)
    { prior: 0.05, intervals: [8, 0, 3], minor: false }, // VI
    { prior: 0, intervals: [10, 2, 5], minor: false }, // VII
    { prior: 0, intervals: [3, 7, 10], minor: false }, // III
  ];
}

/** Cost of melody time outside the chord and of changing chords; 구현 선택, 튜닝되지 않음. */
const NON_CHORD_TONE_PENALTY = 0.6;
const CHANGE_PENALTY = 0.05;

const TONIC_PC: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

function tonicPc(keyName: string | undefined): { pc: number; minor: boolean } {
  const sig = vexKeySignature(keyName);
  const minor = sig.endsWith("m");
  const t = minor ? sig.slice(0, -1) : sig;
  let pc = TONIC_PC[t[0]] ?? 0;
  for (const ch of t.slice(1)) pc += ch === "#" ? 1 : ch === "b" ? -1 : 0;
  return { pc: ((pc % 12) + 12) % 12, minor };
}

function overlap(aStart: number, aEnd: number, bStart: number, bEnd: number): number {
  return Math.max(0, Math.min(aEnd, bEnd) - Math.max(aStart, bStart));
}

/**
 * Choose one diatonic triad per window of `beatsPerWindow` beats from the melody notes.
 * Score = time-weighted melody overlap with chord tones (the first beat counts 1.5x) + prior, minus a
 * small penalty for changing chord; the first window leans to the tonic chord and the last one
 * strongly. Pure and deterministic. `originSec` (default: first note) is where bar 1 starts.
 */
export function chooseChords(
  notes: readonly Note[],
  keyName: string | undefined,
  bpm: number,
  { beatsPerWindow = 2, originSec }: { beatsPerWindow?: number; originSec?: number } = {},
): ChordWindow[] {
  if (notes.length === 0 || !(bpm > 0)) return [];
  const origin = originSec ?? Math.min(...notes.map((n) => n.startSec));
  const end = Math.max(...notes.map((n) => n.startSec + n.durationSec));
  const winSec = (60 / bpm) * beatsPerWindow;
  const count = Math.max(1, Math.ceil((end - origin) / winSec - 1e-9));
  const { pc: tonic, minor } = tonicPc(keyName);
  const cands = candidates(minor);
  const sig = vexKeySignature(keyName);

  const out: ChordWindow[] = [];
  let prev = -1;
  for (let w = 0; w < count; w++) {
    const s = origin + w * winSec;
    const e = s + winSec;
    const firstBeatEnd = s + 60 / bpm;
    let best = 0;
    let bestScore = -Infinity;
    cands.forEach((c, ci) => {
      const tones = new Set(c.intervals.map((i) => (tonic + i) % 12));
      let score = c.prior;
      for (const n of notes) {
        const pc = ((n.midi % 12) + 12) % 12;
        const inWin = overlap(n.startSec, n.startSec + n.durationSec, s, e) / winSec;
        const onBeat1 = (0.5 * overlap(n.startSec, n.startSec + n.durationSec, s, firstBeatEnd)) / winSec;
        if (tones.has(pc)) score += inWin + onBeat1;
        else score -= NON_CHORD_TONE_PENALTY * (inWin + onBeat1);
      }
      if (prev >= 0 && ci !== prev) score -= CHANGE_PENALTY;
      if (ci === 0) score += w === 0 ? 0.5 : w === count - 1 ? 2 : 0;
      if (score > bestScore) {
        bestScore = score;
        best = ci;
      }
    });
    prev = best;
    const c = cands[best];
    const rootPc = (tonic + c.intervals[0]) % 12;
    const root = 48 + ((rootPc - 48 + 1200) % 12);
    const third = root + ((c.intervals[1] - c.intervals[0] + 12) % 12);
    const fifth = root + ((c.intervals[2] - c.intervals[0] + 12) % 12);
    const letter = spellMidi(root, sig).key.split("/")[0];
    const name = letter[0].toUpperCase() + letter.slice(1) + (c.minor ? "m" : "");
    out.push({ startSec: s, endSec: Math.min(e, Math.max(end, s + 0.01)), name, rootPc, midis: [root, third, fifth], bass: root - 12 });
  }
  return out;
}

/** Comping pattern as notes: bass note per window, chord on every beat; guitar strums slightly staggered. */
export function accompanimentNotes(
  chords: readonly ChordWindow[],
  bpm: number,
  style: "piano" | "guitar",
): Note[] {
  const beat = 60 / bpm;
  const stagger = style === "guitar" ? 0.02 : 0;
  const out: Note[] = [];
  for (const c of chords) {
    out.push({ startSec: c.startSec, durationSec: Math.max(0.1, c.endSec - c.startSec), midi: c.bass });
    for (let t = c.startSec; t < c.endSec - 1e-6; t += beat) {
      const dur = Math.max(0.1, Math.min(beat, c.endSec - t));
      c.midis.forEach((m, i) => out.push({ startSec: t + i * stagger, durationSec: dur, midi: m }));
    }
  }
  return out;
}
