import type { Melody } from "@/lib/types";

/** Owned by feat/audio. Stub until melody extraction lands. */
export async function extractMelody(file: File): Promise<Melody> {
  throw new Error(`extractMelody not implemented yet (${file.name})`);
}
