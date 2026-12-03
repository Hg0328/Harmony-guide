export type Side = "above" | "below";
export type Range = readonly [number, number];

/** Octave shifts tried, in tie-break order (stay put first, then prefer down). */
const OCTAVE_SHIFTS = [0, -1, 1, -2, 2, -3, 3] as const;

/*
 * Relative costs for per-note octave choice. These are tuning weights, not
 * musical measurements: range violations dominate, then voice crossing, then
 * large leaps, then drifting away from the part's overall octave.
 */
const COST_OUT_OF_RANGE_PER_SEMITONE = 1000;
const COST_CROSSING = 100;
const COST_LEAP_PER_SEMITONE = 10;
const COST_OCTAVE_DEVIATION = 5;
const OCTAVE = 12;

export function normaliseRange(range: Range | undefined): Range | undefined {
  if (!range) return undefined;
  const [a, b] = range;
  if (!Number.isFinite(a) || !Number.isFinite(b)) return undefined;
  return a <= b ? [a, b] : [b, a];
}

function outOfRange(p: number, range: Range | undefined): number {
  if (!range) return 0;
  if (p < range[0]) return range[0] - p;
  if (p > range[1]) return p - range[1];
  return 0;
}

function crosses(p: number, melody: number, side: Side): boolean {
  return side === "above" ? p <= melody : p >= melody;
}

/**
 * How many notes of `pitches` (shifted by the best whole-part octave) sit in
 * `range` without crossing the melody. Used to choose between voicings.
 */
export function fitScore(
  pitches: readonly number[],
  melody: readonly number[],
  side: Side,
  range: Range | undefined,
): { shift: number; score: number } {
  let best = { shift: 0, score: -1 };
  for (const k of OCTAVE_SHIFTS) {
    let score = 0;
    for (let i = 0; i < pitches.length; i++) {
      const p = pitches[i] + k * OCTAVE;
      if (outOfRange(p, range) === 0 && !crosses(p, melody[i], side)) score++;
    }
    if (score > best.score) best = { shift: k, score };
  }
  return best;
}

/**
 * Place a harmony line (one pitch per melody note) into a singer's range.
 *
 * 1. Shift the whole part by the octave that fits the most notes (keeps the
 *    line parallel to the melody when possible).
 * 2. Per note, greedily pick an octave that minimises: distance outside the
 *    range, crossing the melody, a leap larger than an octave (beyond what
 *    the melody itself leaps), and deviation from the part's octave.
 */
export function fitPart(
  pitches: readonly number[],
  melody: readonly number[],
  side: Side,
  range: Range | undefined,
): number[] {
  const { shift } = fitScore(pitches, melody, side, range);
  const out: number[] = [];
  for (let i = 0; i < pitches.length; i++) {
    const base = pitches[i] + shift * OCTAVE;
    const prev = i > 0 ? out[i - 1] : undefined;
    const melodyLeap = i > 0 ? Math.abs(melody[i] - melody[i - 1]) : 0;
    const leapAllowance = Math.max(OCTAVE, melodyLeap);

    let bestPitch = base;
    let bestCost = Infinity;
    for (const k of OCTAVE_SHIFTS) {
      const p = base + k * OCTAVE;
      let cost = outOfRange(p, range) * COST_OUT_OF_RANGE_PER_SEMITONE;
      if (crosses(p, melody[i], side)) cost += COST_CROSSING;
      if (prev !== undefined) {
        cost += Math.max(0, Math.abs(p - prev) - leapAllowance) * COST_LEAP_PER_SEMITONE;
      }
      cost += Math.abs(k) * COST_OCTAVE_DEVIATION;
      if (cost < bestCost) {
        bestCost = cost;
        bestPitch = p;
      }
    }
    out.push(bestPitch);
  }
  return out;
}
