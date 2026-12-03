import type { HarmonyPart, HarmonyRequest, HarmonyResult, Note, VoiceRole } from "../types";
import { inferChordRoots, rootPitchClass } from "./chords";
import { resolveKey, type Key } from "./key";
import { diatonicInterval } from "./scale";
import { fitPart, fitScore, normaliseRange, type Range, type Side } from "./voicing";

export { detectKey, parseKey, resolveKey } from "./key";
export type { Key, Mode } from "./key";

/** Most parts generated; singers beyond this are not given a part. */
export const MAX_PARTS = 4;

const ROLE_LABEL: Record<VoiceRole, string> = {
  melody: "Melody",
  "third-above": "3rd above",
  "third-below": "3rd below",
  "sixth-below": "6th below",
  "fifth-below": "5th below",
  bass: "Bass",
};

/** Diatonic step offset and side relative to the melody for each parallel role. */
const PARALLEL: Record<Exclude<VoiceRole, "melody" | "bass">, { steps: number; side: Side }> = {
  "third-above": { steps: 2, side: "above" },
  "third-below": { steps: -2, side: "below" },
  "sixth-below": { steps: -5, side: "below" },
  "fifth-below": { steps: -4, side: "below" },
};
type ParallelRole = keyof typeof PARALLEL;

/**
 * Default bass placement when no range is given for the bass singer: the
 * chord root nearest to an octave plus a 5th below the melody's median.
 * Heuristic, not a vocal-range measurement.
 */
const DEFAULT_BASS_OFFSET_BELOW_MEDIAN = 19;

function label(singer: number, role: VoiceRole): string {
  return `Singer ${singer} – ${ROLE_LABEL[role]}`;
}

function rangeFor(req: HarmonyRequest, singerIndex: number): Range | undefined {
  return normaliseRange(req.ranges?.[singerIndex]);
}

function parallelPitches(melody: readonly number[], role: ParallelRole, key: Key): number[] {
  return melody.map((m) => diatonicInterval(m, PARALLEL[role].steps, key));
}

/** Total in-range, non-crossing notes for a set of roles assigned to singers 2, 3, … */
function voicingScore(melody: readonly number[], roles: ParallelRole[], key: Key, req: HarmonyRequest) {
  return roles.reduce((sum, role, i) => {
    const pitches = parallelPitches(melody, role, key);
    return sum + fitScore(pitches, melody, PARALLEL[role].side, rangeFor(req, i + 1)).score;
  }, 0);
}

/**
 * Pick the parallel roles for singers 2 and 3. The primary voicing is used
 * unless it does not fully fit the singers' ranges and the fallback fits
 * strictly more notes.
 */
function chooseParallelRoles(melody: readonly number[], key: Key, req: HarmonyRequest, count: number): ParallelRole[] {
  if (count <= 0) return [];
  const primary: ParallelRole[] = count === 1 ? ["third-above"] : ["third-above", "sixth-below"];
  const fallback: ParallelRole[] = count === 1 ? ["third-below"] : ["third-below", "fifth-below"];
  const full = melody.length * count;
  const p = voicingScore(melody, primary, key, req);
  if (p >= full) return primary;
  const f = voicingScore(melody, fallback, key, req);
  return f > p ? fallback : primary;
}

function median(values: readonly number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

function nearestWithPitchClass(pc: number, target: number): number {
  const base = Math.round(target) - (((Math.round(target) - pc) % 12) + 12) % 12;
  // `base` is the pitch with class pc at or below target; compare with the one above.
  return target - base <= base + 12 - target ? base : base + 12;
}

function bassPitches(notes: readonly Note[], melody: readonly number[], key: Key, range: Range | undefined): number[] {
  const roots = inferChordRoots(notes, key);
  const center = range ? (range[0] + range[1]) / 2 : median(melody) - DEFAULT_BASS_OFFSET_BELOW_MEDIAN;
  return roots.map((r) => nearestWithPitchClass(rootPitchClass(r, key), center));
}

function withPitches(notes: readonly Note[], pitches: readonly number[]): Note[] {
  return notes.map((n, i) => ({ startSec: n.startSec, durationSec: n.durationSec, midi: pitches[i] }));
}

/** Merge consecutive, touching bass notes on the same pitch into one sustained note. */
function mergeRepeated(notes: Note[]): Note[] {
  const EPS = 1e-6;
  const out: Note[] = [];
  for (const n of notes) {
    const last = out[out.length - 1];
    if (last && last.midi === n.midi && Math.abs(last.startSec + last.durationSec - n.startSec) <= EPS) {
      last.durationSec = n.startSec + n.durationSec - last.startSec;
    } else {
      out.push({ ...n });
    }
  }
  return out;
}

/**
 * Generate one part per singer (up to MAX_PARTS). Pure and deterministic:
 * the same request always yields the same result and the input is not
 * mutated.
 *
 * - Singer 1: the melody, unchanged (lyrics kept).
 * - Singer 2: diatonic 3rd above (3rd below if that fits the range better).
 * - Singer 3: 6th below (with 3rd above), or 5th below (with 3rd below).
 * - Singer 4: bass on inferred I / IV / V / vi roots.
 *
 * `ranges[i]` is singer i+1's range; parts are octave-shifted into it.
 */
export function harmonize(req: HarmonyRequest): HarmonyResult {
  const notes = [...req.melody.notes].sort((a, b) => a.startSec - b.startSec || a.midi - b.midi);
  const key = resolveKey(req.melody.key, notes);
  const melody = notes.map((n) => Math.round(n.midi));
  const singers = Math.max(1, Math.min(MAX_PARTS, Math.floor(req.singers) || 1));

  const parts: HarmonyPart[] = [
    { role: "melody", label: label(1, "melody"), notes: notes.map((n) => ({ ...n })) },
  ];

  const parallelCount = Math.min(singers - 1, 2);
  const roles = chooseParallelRoles(melody, key, req, parallelCount);
  roles.forEach((role, i) => {
    const singer = i + 2;
    const pitches = fitPart(parallelPitches(melody, role, key), melody, PARALLEL[role].side, rangeFor(req, i + 1));
    parts.push({ role, label: label(singer, role), notes: withPitches(notes, pitches) });
  });

  if (singers >= 4) {
    const range = rangeFor(req, 3);
    const pitches = fitPart(bassPitches(notes, melody, key, range), melody, "below", range);
    parts.push({ role: "bass", label: label(4, "bass"), notes: mergeRepeated(withPitches(notes, pitches)) });
  }

  return { key: key.name, parts };
}
