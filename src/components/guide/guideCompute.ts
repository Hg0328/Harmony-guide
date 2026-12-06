import { harmonizeWithChords, type HarmonizeOutput, type VoiceType } from "@/lib/harmony";
import type { HarmonyPart, Melody, ThreeVoicePreset } from "@/lib/types";

export interface GuideSettings {
  melody: Melody;
  singers: number;
  preset: ThreeVoicePreset;
  ranges: ReadonlyArray<[number, number] | null>;
  voiceTypes: ReadonlyArray<VoiceType | null>;
  /** Semitones chosen from the lead suggestions (0 = none). */
  transpose: number;
  /** Key the user picked instead of the estimated one, e.g. "G major"; null = automatic. */
  keyOverride: string | null;
}

export type Computed =
  | { kind: "ok"; out: HarmonizeOutput }
  | { kind: "error"; message: string; parts: HarmonyPart[] };

/** Runs the harmonizer for the current settings. Pure; the result is what the guide screen shows and plays. */
export function computeGuide(s: GuideSettings): Computed {
  try {
    const melody = s.keyOverride ? { ...s.melody, key: s.keyOverride } : s.melody;
    const out = harmonizeWithChords(
      {
        melody,
        singers: s.singers,
        ranges: s.ranges.some((r) => r !== null) ? s.ranges.map((r) => r) : undefined,
        threeVoicePreset: s.preset,
      },
      { voiceTypes: s.voiceTypes.map((v) => v ?? undefined), transpose: s.transpose },
    );
    return { kind: "ok", out };
  } catch (e) {
    return {
      kind: "error",
      message: e instanceof Error ? e.message : String(e),
      parts: [{ role: "melody", label: "Singer 1 – Melody", notes: s.melody.notes }],
    };
  }
}

/** 12 tonics x 2 modes for the key picker. */
export const KEY_CHOICES: string[] = (() => {
  const names = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];
  return [...names.map((n) => `${n} major`), ...names.map((n) => `${n} minor`)];
})();
