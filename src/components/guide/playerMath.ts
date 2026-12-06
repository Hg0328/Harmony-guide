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

/** How the parts are combined when playing. "focus" keeps every part but lowers all except the user's. */
export type PlayMode = "all" | "melody" | "mine" | "melody+mine" | "focus";

export const PLAY_MODES: ReadonlyArray<{ id: PlayMode; label: string }> = [
  { id: "all", label: "전체" },
  { id: "melody", label: "멜로디만" },
  { id: "mine", label: "내 파트만" },
  { id: "melody+mine", label: "멜로디+내 파트" },
  { id: "focus", label: "내 파트 강조" },
];

/**
 * Mix for a play mode. A manual solo wins over the mode; manual mutes always apply.
 * `count` is the number of parts, `mine` the index of the user's part.
 */
export function mixForMode(
  mode: PlayMode,
  mine: number,
  count: number,
  manual: { muted: ReadonlySet<number>; solo: ReadonlySet<number> },
): MixState {
  if (manual.solo.size > 0) return { muted: manual.muted, solo: manual.solo, practice: false, mine };
  const audible = new Set<number>();
  for (let i = 0; i < count; i++) {
    if (mode === "melody" ? i === 0 : mode === "mine" ? i === mine : mode === "melody+mine" ? i === 0 || i === mine : true) {
      audible.add(i);
    }
  }
  const muted = new Set(manual.muted);
  for (let i = 0; i < count; i++) if (!audible.has(i)) muted.add(i);
  return { muted, solo: new Set(), practice: mode === "focus", mine };
}

/** Index of the note sounding at `sec` (start <= sec < end), or -1. */
export function activeNoteIndex(notes: ReadonlyArray<{ startSec: number; durationSec: number }>, sec: number): number {
  let lo = 0;
  let hi = notes.length - 1;
  let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (notes[mid].startSec <= sec) {
      found = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  if (found >= 0 && sec < notes[found].startSec + notes[found].durationSec) return found;
  return -1;
}

/** Stereo position per part so the voices can be told apart by ear (-1 left .. 1 right). */
export function panFor(index: number, count: number): number {
  if (count <= 1) return 0;
  if (count === 2) return index === 0 ? -0.35 : 0.35;
  if (count === 3) return [0, -0.6, 0.6][index] ?? 0;
  return [0, -0.7, 0.7, 0][index] ?? 0;
}

/**
 * Make-up gain (dB) per sound so that every sound setting plays at about the same loudness (measured on a full
 * three-singer playback; see playerMath.test.ts for the target). "mixed" uses each part's own sound.
 */
export const TIMBRE_MAKEUP_DB: Record<"choir" | "solfege" | "piano" | "guitar" | "voice" | "tone", number> = {
  choir: 14,
  solfege: 13.4,
  piano: -9,
  guitar: 0.1,
  voice: -0.3,
  tone: -4.5,
};

export function timbreMakeup(t: keyof typeof TIMBRE_MAKEUP_DB): number {
  return Math.pow(10, TIMBRE_MAKEUP_DB[t] / 20);
}

/**
 * Headroom in front of the master limiter: everything is lowered by this much going in and raised by the same
 * amount coming out, so the limiter only acts on peaks above (-10 + HEADROOM) dBFS at the output (-2 dBFS here).
 */
export const MASTER_HEADROOM_DB = 8;
/** Final ceiling limiter (dBFS) after the headroom is restored; keeps every mode at or under about -1 dBFS. */
export const MASTER_CEILING_DB = -2;

/** Hard output ceiling: samples never exceed this (-1 dBFS); linear up to KNEE, then a smooth tanh shoulder. */
export const OUTPUT_CEILING = Math.pow(10, -1 / 20);
const CLIP_KNEE = 0.7;

/** Transfer curve of the final soft clipper: identity below the knee, smooth approach to OUTPUT_CEILING above it. */
export function softClip(x: number): number {
  const a = Math.abs(x);
  if (a <= CLIP_KNEE) return x;
  const room = OUTPUT_CEILING - CLIP_KNEE;
  return Math.sign(x) * (CLIP_KNEE + room * Math.tanh((a - CLIP_KNEE) / room));
}

/** Lookup table for a WaveShaperNode (inputs -1..1; beyond that the end values hold). */
export function softClipCurve(size = 4097): Float32Array<ArrayBuffer> {
  const c = new Float32Array(size);
  for (let i = 0; i < size; i++) c[i] = softClip((i / (size - 1)) * 2 - 1);
  return c;
}

/** Accompaniment gain at the default 70% slider position (tuned so it sits 6-8 dB under three choir voices). */
export const ACCOMPANIMENT_GAIN_AT_70 = 4.34;
/** The slider moves the accompaniment by this many dB per percent (100% = +6 dB over 70%). */
export const ACCOMPANIMENT_DB_PER_PERCENT = 0.2;

/** Slider position (0-1) to accompaniment gain: 0 is silent, 70% is the reference, 100% is +6 dB. */
export function accompanimentGain(slider: number): number {
  if (slider <= 0) return 0;
  const db = (slider * 100 - 70) * ACCOMPANIMENT_DB_PER_PERCENT;
  return ACCOMPANIMENT_GAIN_AT_70 * Math.pow(10, db / 20);
}
