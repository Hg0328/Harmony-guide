import type { HarmonyPart, VoiceRole } from "@/lib/types";

const ROLE_KO: Record<VoiceRole, string> = {
  melody: "멜로디",
  "third-above": "3도 위",
  "fifth-above": "5도 위",
  "third-below": "3도 아래",
  "fifth-below": "5도 아래",
  "sixth-below": "6도 아래",
  bass: "베이스",
};

/** "가수 2 · 3도 아래" */
export function partLabel(part: Pick<HarmonyPart, "role">, index: number): string {
  return `가수 ${index + 1} · ${ROLE_KO[part.role]}`;
}

/** Fixed colour per singer (CSS variables defined in globals.css, with dark-mode variants). */
export const partColor = (index: number): string => `var(--part-${index % 4})`;
