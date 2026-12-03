import { pitchClass, type Key } from "./key";

/** Semitone offsets of the seven scale degrees from the tonic. */
const MAJOR_STEPS = [0, 2, 4, 5, 7, 9, 11];
/** Natural minor; the raised 6th/7th are handled as chromatic notes. */
const MINOR_STEPS = [0, 2, 3, 5, 7, 8, 10];

export function scaleSteps(key: Key): readonly number[] {
  return key.mode === "major" ? MAJOR_STEPS : MINOR_STEPS;
}

/** Scale degree (0–6) of a MIDI pitch, or -1 if the pitch is chromatic in `key`. */
export function scaleDegree(midi: number, key: Key): number {
  const rel = (pitchClass(midi) - key.tonic + 12) % 12;
  return scaleSteps(key).indexOf(rel);
}

/**
 * Diatonic index: 7 per octave, counted from the tonic. Only valid for
 * diatonic pitches.
 */
function toDiatonicIndex(midi: number, key: Key): number {
  const deg = scaleDegree(midi, key);
  const octave = Math.floor((Math.round(midi) - key.tonic) / 12);
  return octave * 7 + deg;
}

function fromDiatonicIndex(index: number, key: Key): number {
  const steps = scaleSteps(key);
  const octave = Math.floor(index / 7);
  const deg = ((index % 7) + 7) % 7;
  return key.tonic + octave * 12 + steps[deg];
}

/** Move a diatonic pitch by `steps` scale steps (e.g. +2 = a 3rd above). */
function shiftDiatonic(midi: number, steps: number, key: Key): number {
  return fromDiatonicIndex(toDiatonicIndex(midi, key) + steps, key);
}

/** Nearest diatonic pitches strictly below and above a chromatic pitch. */
function diatonicNeighbours(midi: number, key: Key): [number, number] {
  let lo = Math.round(midi) - 1;
  while (scaleDegree(lo, key) < 0) lo--;
  let hi = Math.round(midi) + 1;
  while (scaleDegree(hi, key) < 0) hi++;
  return [lo, hi];
}

/** Acceptable interval sizes (in semitones, absolute) for each diatonic step count. */
const CONSONANT: Record<number, readonly number[]> = {
  2: [3, 4], // 3rd
  4: [7], // 5th (perfect only; avoids tritones on chromatic notes)
  5: [8, 9], // 6th
};

/**
 * Harmony pitch `steps` scale steps away from `midi` in `key`.
 *
 * Diatonic notes move by scale steps, so interval quality follows the key
 * (C→E major 3rd, D→F minor 3rd in C major).
 *
 * Chromatic notes (e.g. F# in C major, or the raised 7th in minor): the
 * harmony is taken from the lower or upper diatonic neighbour, whichever
 * yields a consonant interval against the actual sung pitch (preferring the
 * lower neighbour). If neither does, the lower neighbour's harmony is moved
 * by the same chromatic offset so the interval stays parallel.
 */
export function diatonicInterval(midi: number, steps: number, key: Key): number {
  const m = Math.round(midi);
  if (scaleDegree(m, key) >= 0) return shiftDiatonic(m, steps, key);

  const allowed = CONSONANT[Math.abs(steps) % 7];
  const [lo, hi] = diatonicNeighbours(m, key);
  const fromLo = shiftDiatonic(lo, steps, key);
  const fromHi = shiftDiatonic(hi, steps, key);
  if (allowed) {
    for (const cand of [fromLo, fromHi]) {
      const ok = steps > 0 ? cand > m : cand < m;
      if (ok && allowed.includes(Math.abs(cand - m))) return cand;
    }
  }
  return fromLo + (m - lo);
}
