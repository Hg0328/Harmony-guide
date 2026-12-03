import { extractMelody } from "@/lib/audio";
import type { Melody } from "@/lib/types";

/**
 * Locally-typed view of `extractMelody` that accepts a progress callback.
 * The current stub is `(file: File) => Promise<Melody>`; feat/audio widens it
 * to `(file: File | Blob, onProgress?: (p: number) => void)`. Both signatures
 * are assignable to this type, so this compiles before and after that merge.
 */
export type ExtractWithProgress = (file: File, onProgress?: (p: number) => void) => Promise<Melody>;

export const extractWithProgress: ExtractWithProgress = extractMelody;
