import type { Melody } from "@/lib/types";
import { fromBeats, type BeatNote } from "./encode";

// Words: John Newton (1779); tune: "New Britain" (1829). Public domain.
// G major, 3/4, one-beat pickup. Notes without a lyric are slurred.
const D4 = 62, E4 = 64, G4 = 67, A4 = 69, B4 = 71, D5 = 74;

const bpm = 84;

const seq: BeatNote[] = [
  // A-mazing grace! how sweet the sound
  [D4, 1, "A"],
  [G4, 2, "ma"], [B4, 0.5, "zing"], [G4, 0.5],
  [B4, 2, "grace!"], [A4, 1, "how"],
  [G4, 2, "sweet"], [E4, 1, "the"],
  [D4, 2, "sound"],
  // That saved a wretch like me!
  [D4, 1, "That"],
  [G4, 2, "saved"], [B4, 0.5, "a"], [G4, 0.5],
  [B4, 2, "wretch"], [A4, 1, "like"],
  [D5, 5, "me!"],
  // I once was lost, but now am found,
  [B4, 1, "I"],
  [D5, 2, "once"], [B4, 0.5, "was"], [G4, 0.5],
  [B4, 2, "lost,"], [A4, 1, "but"],
  [G4, 2, "now"], [E4, 1, "am"],
  [D4, 2, "found,"],
  // Was blind, but now I see.
  [D4, 1, "Was"],
  [G4, 2, "blind,"], [B4, 0.5, "but"], [G4, 0.5],
  [B4, 2, "now"], [A4, 1, "I"],
  [G4, 3, "see."],
];

export const amazingGrace: Melody = {
  id: "amazing-grace",
  title: "Amazing Grace",
  source: "library",
  key: "G major",
  bpm,
  notes: fromBeats(bpm, seq),
};
