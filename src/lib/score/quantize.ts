import type { Note } from "@/lib/types";

/** Grid resolution: ticks per quarter-note beat (4 ticks = sixteenth-note grid). */
export const TICKS_PER_BEAT = 4;
/** Time signature of the score: 4/4 (default), 3/4 and compound meters such as 6/8. */
export interface ScoreMeter {
  numerator: number;
  denominator: number;
}
export const METER_4_4: ScoreMeter = { numerator: 4, denominator: 4 };
export const BEATS_PER_MEASURE = 4;
export const TICKS_PER_MEASURE = TICKS_PER_BEAT * BEATS_PER_MEASURE;

/** Length of a measure in sixteenth-note ticks (4/4 = 16, 3/4 = 12, 6/8 = 12). */
export function ticksPerMeasure(m: ScoreMeter): number {
  return (m.numerator * 4 * TICKS_PER_BEAT) / m.denominator;
}
/** Measure length in quarter-note beats (4/4 = 4, 3/4 = 3, 6/8 = 3). */
export function quartersPerMeasure(m: ScoreMeter): number {
  return (m.numerator * 4) / m.denominator;
}
/** Compound meters (6/8, 9/8, 12/8) group the eighths in threes: the beat is a dotted quarter (6 ticks). */
function beatTicks(m: ScoreMeter): number {
  return m.denominator === 8 && m.numerator % 3 === 0 ? 6 : TICKS_PER_BEAT;
}

export interface ScoreEvent {
  /** Duration in ticks (1 = sixteenth note). Always one of LEGAL_DURATIONS. */
  ticks: number;
  /** MIDI pitch, or null for a rest. */
  midi: number | null;
  /** True if this note is tied to the next event (same pitch continues). */
  tieNext: boolean;
}

export interface ScoreMeasure {
  events: ScoreEvent[];
}

/** Notated lengths in ticks: whole, dotted half, half, dotted quarter, quarter, dotted eighth, eighth, sixteenth. */
export const LEGAL_DURATIONS = [16, 12, 8, 6, 4, 3, 2, 1] as const;

/** A duration may start at `startTick` (within the measure) only on a boundary that keeps beats readable. */
function aligned(startTick: number, len: number, beat = TICKS_PER_BEAT): boolean {
  if (beat === 6) {
    // Compound meter: nothing shorter than a beat may cross a beat boundary; longer values start on a beat.
    if (len >= 6) return startTick % 6 === 0;
    return startTick % 6 + len <= 6 && (len < 2 || startTick % 2 === 0);
  }
  if (len >= 16) return startTick % 16 === 0;
  if (len >= 8) return startTick % 8 === 0;
  if (len >= 4) return startTick % 4 === 0;
  if (len >= 2) return startTick % 2 === 0;
  return true;
}

/** Split a span inside one measure into legal, beat-aligned durations (largest first). */
export function splitDuration(startTick: number, length: number, beat = TICKS_PER_BEAT): number[] {
  const out: number[] = [];
  let pos = startTick;
  let left = length;
  while (left > 0) {
    // Dotted values (12, 6, 3) only when they fill the rest exactly; otherwise prefer plain binary values.
    const pick =
      LEGAL_DURATIONS.find((d) => d <= left && aligned(pos, d, beat) && (![12, 6, 3].includes(d) || d === left)) ?? 1;
    out.push(pick);
    pos += pick;
    left -= pick;
  }
  return out;
}

/**
 * Turn a monophonic note list into measures (4/4 unless `meter` says otherwise) on a sixteenth grid.
 * The first note (or `originSec`, shared by all parts) starts on beat 1. Overlaps are cut at the next note's start; gaps become rests;
 * notes crossing a barline are split and tied. Pure and deterministic.
 */
export function quantizeToMeasures(notes: readonly Note[], bpm: number, originSec?: number, meter: ScoreMeter = METER_4_4): ScoreMeasure[] {
  if (notes.length === 0 || !(bpm > 0)) return [];
  const sorted = [...notes].sort((a, b) => a.startSec - b.startSec);
  const origin = originSec ?? sorted[0].startSec;
  const tickSec = 60 / bpm / TICKS_PER_BEAT;
  const measureTicks = ticksPerMeasure(meter);
  const beat = beatTicks(meter);

  const spans: Array<{ start: number; end: number; midi: number }> = [];
  for (const n of sorted) {
    const start = Math.round((n.startSec - origin) / tickSec);
    const end = Math.max(start + 1, Math.round((n.startSec + n.durationSec - origin) / tickSec));
    const prev = spans[spans.length - 1];
    if (prev && start < prev.end) {
      prev.end = Math.max(prev.start, start); // overlap: cut the previous note
      if (prev.end <= prev.start) spans.pop();
    }
    spans.push({ start, end, midi: n.midi });
  }

  // Flat list of (start, end, midi|null) with rests in the gaps.
  const flat: Array<{ start: number; end: number; midi: number | null }> = [];
  let cursor = 0;
  for (const s of spans) {
    if (s.start > cursor) flat.push({ start: cursor, end: s.start, midi: null });
    flat.push(s);
    cursor = s.end;
  }
  const totalMeasures = Math.ceil(cursor / measureTicks);
  if (cursor < totalMeasures * measureTicks) {
    flat.push({ start: cursor, end: totalMeasures * measureTicks, midi: null });
  }

  const measures: ScoreMeasure[] = Array.from({ length: totalMeasures }, () => ({ events: [] }));
  for (const seg of flat) {
    let pos = seg.start;
    while (pos < seg.end) {
      const m = Math.floor(pos / measureTicks);
      const inMeasure = pos - m * measureTicks;
      const chunkEnd = Math.min(seg.end, (m + 1) * measureTicks);
      const pieces = splitDuration(inMeasure, chunkEnd - pos, beat);
      const tieAfterChunk = seg.midi !== null && chunkEnd < seg.end;
      pieces.forEach((ticks, i) => {
        const last = i === pieces.length - 1;
        measures[m].events.push({
          ticks,
          midi: seg.midi,
          tieNext: seg.midi !== null && (!last || tieAfterChunk),
        });
      });
      pos = chunkEnd;
    }
  }
  return measures;
}
