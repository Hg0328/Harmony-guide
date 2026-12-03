import type { HarmonyPart } from "@/lib/types";

const NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];

/** MIDI number to scientific pitch name (60 -> "C4"). */
export function midiToName(midi: number): string {
  return `${NAMES[((midi % 12) + 12) % 12]}${Math.floor(midi / 12) - 1}`;
}

export function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/** Gain applied to non-selected parts in "practice my part" mode. */
export const PRACTICE_BACKING_GAIN = 0.25;

export interface MixState {
  muted: ReadonlySet<number>;
  solo: ReadonlySet<number>;
  practice: boolean;
  /** Index of the part the user sings, used only when practice is true. */
  mine: number;
}

/** Effective gain (0..1) for the part at `index`. Solo wins over mute; practice attenuates other parts. */
export function partGain(index: number, mix: MixState): number {
  let base: number;
  if (mix.solo.size > 0) base = mix.solo.has(index) ? 1 : 0;
  else base = mix.muted.has(index) ? 0 : 1;
  if (mix.practice && index !== mix.mine) base *= PRACTICE_BACKING_GAIN;
  return base;
}

export function totalDuration(parts: readonly HarmonyPart[]): number {
  let end = 0;
  for (const p of parts) for (const n of p.notes) end = Math.max(end, n.startSec + n.durationSec);
  return end;
}

/** Inclusive MIDI range across parts, padded by `pad` semitones. Falls back to C4..C5 when empty. */
export function pitchRange(parts: readonly HarmonyPart[], pad = 2): [number, number] {
  let lo = Infinity;
  let hi = -Infinity;
  for (const p of parts)
    for (const n of p.notes) {
      lo = Math.min(lo, n.midi);
      hi = Math.max(hi, n.midi);
    }
  if (!Number.isFinite(lo)) return [60, 72];
  return [lo - pad, hi + pad];
}
