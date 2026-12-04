import type { Note } from "@/lib/types";

/** Polyphonic note event as produced by a pitch transcriber (times in seconds). */
export interface PolyNote {
  startSec: number;
  durationSec: number;
  midi: number;
  amplitude: number;
}

/** Vocal-ish range used to pick the melody out of the transcription. MIDI numbers; 구현 선택이며 튜닝되지 않음. */
export const MELODY_RANGE: readonly [number, number] = [48, 84];

const STEP_SEC = 0.01;
/** Bonus for staying on the same note event instead of jumping to another candidate. */
const STAY_BONUS = 0.3;
/** Penalty per semitone of jump from the previous frame's pitch (capped at one octave). */
const JUMP_PENALTY = 0.02;
const MIN_NOTE_SEC = 0.08;
/** Same-pitch runs closer than this are one note. */
const MAX_JOIN_GAP_SEC = 0.03;

/**
 * Reduce overlapping transcribed notes to one monophonic line. Per 10 ms step it picks, among the
 * notes sounding in MELODY_RANGE, the one with the best score: amplitude (normalised to the loudest
 * note), a bonus for continuing the previous note, minus a small penalty for large pitch jumps.
 * Pure and deterministic.
 */
export function pickMelodyLine(
  poly: readonly PolyNote[],
  range: readonly [number, number] = MELODY_RANGE,
): Note[] {
  const cands = poly
    .map((n, id) => ({ ...n, id }))
    .filter((n) => n.midi >= range[0] && n.midi <= range[1] && n.durationSec > 0);
  if (cands.length === 0) return [];
  const maxAmp = Math.max(...cands.map((n) => n.amplitude), 1e-9);
  const end = Math.max(...cands.map((n) => n.startSec + n.durationSec));

  const sorted = [...cands].sort((a, b) => a.startSec - b.startSec);
  let active: typeof cands = [];
  let next = 0;
  let prev: (typeof cands)[number] | null = null;
  const runs: Array<{ id: number; midi: number; start: number; end: number }> = [];

  for (let t = sorted[0].startSec; t < end; t += STEP_SEC) {
    while (next < sorted.length && sorted[next].startSec <= t) active.push(sorted[next++]);
    active = active.filter((n) => n.startSec + n.durationSec > t);
    let best: (typeof cands)[number] | null = null;
    let bestScore = -Infinity;
    for (const n of active) {
      let score = n.amplitude / maxAmp;
      if (prev && n.id === prev.id) score += STAY_BONUS;
      if (prev) score -= JUMP_PENALTY * Math.min(12, Math.abs(n.midi - prev.midi));
      if (score > bestScore) {
        bestScore = score;
        best = n;
      }
    }
    prev = best;
    if (!best) continue;
    const last = runs[runs.length - 1];
    if (last && last.id === best.id && Math.abs(last.end - t) < STEP_SEC * 1.5) last.end = t + STEP_SEC;
    else runs.push({ id: best.id, midi: best.midi, start: t, end: t + STEP_SEC });
  }

  // Join same-pitch runs split by the transcriber (e.g. vibrato) when the gap is tiny.
  const joined: typeof runs = [];
  for (const r of runs) {
    const last = joined[joined.length - 1];
    if (last && last.midi === r.midi && r.start - last.end <= MAX_JOIN_GAP_SEC) last.end = r.end;
    else joined.push({ ...r });
  }

  return joined
    .filter((r) => r.end - r.start >= MIN_NOTE_SEC)
    .map((r) => ({ startSec: r.start, durationSec: r.end - r.start, midi: r.midi }));
}
