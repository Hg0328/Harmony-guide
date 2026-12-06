import type { Note } from "@/lib/types";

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

/** One chord of the harmonizer's progression (a subset of its ChordSegment). */
export interface ProgressionChord {
  startSec: number;
  endSec: number;
  symbol: string;
  /** Absolute pitch classes of root, third and fifth. */
  pcs: readonly [number, number, number];
}

/**
 * Accompaniment chords taken from the progression the harmony parts were built on, so the backing and the sheet music
 * always agree with the voiced parts. Closed-position triad from octave 3, bass an octave below the root.
 */
export function chordWindowsFromProgression(progression: readonly ProgressionChord[]): ChordWindow[] {
  return progression.map((c) => {
    const rootPc = c.pcs[0];
    const root = 48 + ((rootPc - 48 + 1200) % 12);
    const third = root + ((c.pcs[1] - rootPc + 12) % 12);
    const fifth = root + ((c.pcs[2] - rootPc + 12) % 12);
    return { startSec: c.startSec, endSec: c.endSec, name: c.symbol, rootPc, midis: [root, third, fifth], bass: root - 12 };
  });
}

/**
 * Comping pattern as notes: a bass note per chord, and the chord on every pulse (`pulseSec` = one beat of the meter:
 * a quarter in 4/4 and 3/4, a dotted quarter in 6/8). Guitar strums are slightly staggered.
 */
export function accompanimentNotes(chords: readonly ChordWindow[], pulseSec: number, style: "piano" | "guitar"): Note[] {
  const stagger = style === "guitar" ? 0.02 : 0;
  const out: Note[] = [];
  for (const c of chords) {
    out.push({ startSec: c.startSec, durationSec: Math.max(0.1, c.endSec - c.startSec), midi: c.bass });
    for (let t = c.startSec; t < c.endSec - 1e-6; t += pulseSec) {
      const dur = Math.max(0.1, Math.min(pulseSec, c.endSec - t));
      c.midis.forEach((m, i) => out.push({ startSec: t + i * stagger, durationSec: dur, midi: m }));
    }
  }
  return out;
}
