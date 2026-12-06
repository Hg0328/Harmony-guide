import type { Mode } from "@/lib/harmony/theory";

const NAMES = ["도", "도#", "레", "레#", "미", "파", "파#", "솔", "솔#", "라", "라#", "시"];

/**
 * Movable-do syllable of a MIDI note: 도 is the tonic in a major key and the relative major's tonic in a minor key
 * (so 라 is the tonic of a minor key).
 */
export function solfege(midi: number, tonicPc: number, mode: Mode): string {
  const doPc = mode === "major" ? tonicPc : (tonicPc + 3) % 12;
  const pc = ((Math.round(midi) % 12) + 12) % 12;
  return NAMES[(pc - doPc + 12) % 12];
}
