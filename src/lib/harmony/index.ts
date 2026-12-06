import type { HarmonyRequest, HarmonyResult } from "@/lib/types";
import { generateHarmony, type HarmonizeOutput, type Meter, type VoiceType } from "./engine";

export { generateHarmony, DEFAULT_RANGES, VOICE_TYPE_RANGES, inferMeter, slotLength, barLength, beatLength } from "./engine";
export type {
  ChordSegment,
  Flag,
  HarmonizeInput,
  HarmonizeOutput,
  Layout,
  Meter,
  RangeSource,
  TransposeSuggestion,
  VoiceType,
} from "./engine";

/**
 * Chord-based harmonizer behind the shared contract. Returns the extra chord progression
 * (structurally compatible with HarmonyResult) so accompaniment can reuse it.
 * Throws RangeError unless singers is an integer in 2..4.
 */
export function harmonizeWithChords(
  req: HarmonyRequest,
  opts: { meter?: Meter; voiceTypes?: ReadonlyArray<VoiceType | null | undefined>; transpose?: number } = {},
): HarmonizeOutput {
  return generateHarmony({
    notes: req.melody.notes,
    key: req.melody.key,
    bpm: req.melody.bpm,
    meter: opts.meter,
    voiceTypes: opts.voiceTypes,
    transpose: opts.transpose,
    singers: req.singers,
    ranges: req.ranges,
    preset: req.threeVoicePreset,
  });
}

export function harmonize(req: HarmonyRequest): HarmonyResult {
  const { key, parts } = harmonizeWithChords(req);
  return { key, parts };
}
