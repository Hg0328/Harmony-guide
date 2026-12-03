import type { HarmonyPart } from "@/lib/types";

export const SEMITONE_PX = 7;
export const LANE_PAD_PX = 6;
export const LYRIC_ROW_PX = 20;
export const MIN_SPAN_SEMITONES = 12;

export interface LaneLayout {
  top: number;
  /** Height of the note area (excludes the lyric row). */
  noteHeight: number;
  lyricRow: number;
  height: number;
  lowMidi: number;
  highMidi: number;
}

/** Vertical layout of one lane per part, each scaled to its own pitch range. */
export function layoutLanes(parts: readonly HarmonyPart[]): LaneLayout[] {
  let top = 0;
  return parts.map((part) => {
    const midis = part.notes.map((n) => n.midi);
    let low = midis.length ? Math.min(...midis) : 60;
    let high = midis.length ? Math.max(...midis) : 72;
    const span = high - low + 1;
    if (span < MIN_SPAN_SEMITONES) {
      const extra = MIN_SPAN_SEMITONES - span;
      low -= Math.floor(extra / 2);
      high += Math.ceil(extra / 2);
    }
    const noteHeight = (high - low + 1) * SEMITONE_PX + LANE_PAD_PX * 2;
    const lyricRow = part.notes.some((n) => n.lyric) ? LYRIC_ROW_PX : 0;
    const lane: LaneLayout = {
      top,
      noteHeight,
      lyricRow,
      height: noteHeight + lyricRow,
      lowMidi: low,
      highMidi: high,
    };
    top += lane.height;
    return lane;
  });
}

/** Y coordinate (top edge) of a note inside its lane. */
export function noteY(lane: LaneLayout, midi: number): number {
  return lane.top + LANE_PAD_PX + (lane.highMidi - midi) * SEMITONE_PX;
}

export function formatTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
