import type { Note } from "@/lib/types";

/** How the "practice my part" selection affects the mix. */
export type PracticeMode =
  /** Selected part loud, other parts quiet: learn the line by ear. */
  | "emphasize"
  /** Selected part silent, others at full level: sing it yourself. */
  | "sing-along";

export interface MixState {
  muted: readonly boolean[];
  soloed: readonly boolean[];
  /** Index of the practiced part, or null when practice is off. */
  practicePart: number | null;
  practiceMode: PracticeMode;
}

/** Linear gain for background parts in "emphasize" practice mode. */
export const PRACTICE_BACKGROUND_GAIN = 0.25;

/**
 * Per-part linear gain (0..1). Mute and solo behave like a mixing desk:
 * if any part is soloed only soloed parts sound, and mute always wins.
 * Practice mode is applied on top.
 */
export function computePartGains(partCount: number, mix: MixState): number[] {
  const anySolo = mix.soloed.slice(0, partCount).some(Boolean);
  return Array.from({ length: partCount }, (_, i) => {
    if (mix.muted[i]) return 0;
    if (anySolo && !mix.soloed[i]) return 0;
    if (mix.practicePart === null || mix.practicePart >= partCount) return 1;
    const mine = i === mix.practicePart;
    if (mix.practiceMode === "sing-along") return mine ? 0 : 1;
    return mine ? 1 : PRACTICE_BACKGROUND_GAIN;
  });
}

/** Index of the first note still sounding (or upcoming) at song time `t`. */
export function firstActiveIndex(notes: readonly Note[], t: number): number {
  let lo = 0;
  let hi = notes.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    const n = notes[mid];
    if (n.startSec + n.durationSec <= t) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** End time of the last note across all parts. */
export function totalDuration(parts: readonly (readonly Note[])[]): number {
  let end = 0;
  for (const notes of parts) {
    for (const n of notes) end = Math.max(end, n.startSec + n.durationSec);
  }
  return end;
}

export function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/** Note sounding at time `t` in a part, if any. */
export function noteAt(notes: readonly Note[], t: number): Note | undefined {
  const i = firstActiveIndex(notes, t);
  const n = notes[i];
  return n && n.startSec <= t ? n : undefined;
}
