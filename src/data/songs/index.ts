import type { Melody } from "@/lib/types";
import { amazingGrace } from "./amazing-grace";
import { auldLangSyne } from "./auld-lang-syne";
import { frereJacques } from "./frere-jacques";
import { odeToJoy } from "./ode-to-joy";
import { twinkleTwinkle } from "./twinkle-twinkle";

/**
 * Built-in library. Public-domain melodies only (see docs/ARCHITECTURE.md):
 * never add a song whose melody or words are still under copyright.
 */
export const songLibrary: readonly Melody[] = [
  twinkleTwinkle,
  frereJacques,
  odeToJoy,
  amazingGrace,
  auldLangSyne,
];

export function findSong(id: string): Melody | undefined {
  return songLibrary.find((s) => s.id === id);
}
