import type { HarmonyRequest } from "@/lib/types";

export const MIN_SINGERS = 2;
export const MAX_SINGERS = 4;
export const DEFAULT_SINGERS = 2;

/** Lowest/highest MIDI the UI offers (C2–C7), matching the library's validated pitch bounds. */
export const RANGE_FLOOR = 36;
export const RANGE_CEIL = 96;

/** Per-singer range as entered in the UI; `null` = not specified. */
export type SingerRange = [number, number] | null;

export function isValidRange(r: SingerRange): boolean {
  return r === null || (Number.isInteger(r[0]) && Number.isInteger(r[1]) && r[0] < r[1]);
}

/**
 * Build `HarmonyRequest.ranges` from UI state. The shared contract has no way
 * to mark one singer as unspecified, so if any singer sets a range, the others
 * get the full [RANGE_FLOOR, RANGE_CEIL] span (= unconstrained). If nobody
 * sets one, `ranges` is omitted.
 */
export function toRequestRanges(ranges: readonly SingerRange[], singers: number): HarmonyRequest["ranges"] {
  const used = ranges.slice(0, singers);
  if (!used.some((r) => r !== null)) return undefined;
  return Array.from({ length: singers }, (_, i) => used[i] ?? [RANGE_FLOOR, RANGE_CEIL]);
}
