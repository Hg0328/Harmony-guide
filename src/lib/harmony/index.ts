import type { HarmonyRequest, HarmonyResult } from "@/lib/types";

/** Owned by feat/harmony-engine. Stub returns melody only. */
export function harmonize(req: HarmonyRequest): HarmonyResult {
  return {
    key: req.melody.key ?? "C major",
    parts: [{ role: "melody", label: "Singer 1 – Melody", notes: req.melody.notes }],
  };
}
