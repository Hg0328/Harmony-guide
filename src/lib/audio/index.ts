import type { Melody } from "@/lib/types";

/** Owned by feat/audio. Stub until melody extraction lands. */
export async function extractMelody(
  file: File | Blob,
  onProgress?: (progress: number) => void,
): Promise<Melody> {
  void file;
  void onProgress;
  throw new Error("not implemented");
}
