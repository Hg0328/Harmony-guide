import type { Melody, Note } from "@/lib/types";

/** [midi, beats, lyric?]. A midi of null is a rest. Beats are quarter-note units. */
export type BeatNote = readonly [midi: number | null, beats: number, lyric?: string];

/**
 * Converts beat-based notation into the seconds-based `Melody` contract.
 * `bpm` is an arbitrary choice made for this library, not a value taken from any source score.
 */
export function buildMelody(args: {
  id: string;
  title: string;
  key: string;
  bpm: number;
  notes: readonly BeatNote[];
}): Melody {
  const secPerBeat = 60 / args.bpm;
  const notes: Note[] = [];
  let beat = 0;
  for (const [midi, beats, lyric] of args.notes) {
    if (midi !== null) {
      const note: Note = {
        startSec: beat * secPerBeat,
        durationSec: beats * secPerBeat,
        midi,
      };
      if (lyric !== undefined) note.lyric = lyric;
      notes.push(note);
    }
    beat += beats;
  }
  return {
    id: args.id,
    title: args.title,
    source: "library",
    key: args.key,
    bpm: args.bpm,
    notes,
  };
}
