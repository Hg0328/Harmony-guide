import type { Note } from "@/lib/types";

/**
 * Compact authoring format for library melodies: `[midi, beats, lyric?]`.
 * `midi: null` is a rest. Beats are quarter-note beats at the song's BPM.
 * A note without a lyric continues the previous syllable (melisma).
 */
export type BeatNote = readonly [midi: number | null, beats: number, lyric?: string];

/** Convert beat-based authoring data to the shared `Note[]` (seconds). */
export function fromBeats(bpm: number, seq: readonly BeatNote[]): Note[] {
  const secPerBeat = 60 / bpm;
  const notes: Note[] = [];
  let beat = 0;
  for (const [midi, beats, lyric] of seq) {
    if (midi !== null) {
      const note: Note = {
        startSec: round(beat * secPerBeat),
        durationSec: round(beats * secPerBeat),
        midi,
      };
      if (lyric) note.lyric = lyric;
      notes.push(note);
    }
    beat += beats;
  }
  return notes;
}

/** Round to microseconds so accumulated float error does not create overlaps. */
function round(sec: number): number {
  return Math.round(sec * 1e6) / 1e6;
}
