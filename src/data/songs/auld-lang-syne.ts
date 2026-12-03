import type { Melody } from "@/lib/types";
import { fromBeats, type BeatNote } from "./encode";

// Words: Robert Burns (1788); traditional Scottish tune. Public domain.
// F major, 4/4, one-beat pickup. Notes without a lyric are slurred.
const C4 = 60, D4 = 62, F4 = 65, G4 = 67, A4 = 69, C5 = 72, D5 = 74;

const bpm = 92;

const seq: BeatNote[] = [
  // Should auld acquaintance be forgot, and never brought to mind?
  [C4, 1, "Should"],
  [F4, 1.5, "auld"], [F4, 0.5, "ac"], [F4, 1, "quain"], [A4, 1, "tance"],
  [G4, 1.5, "be"], [F4, 0.5, "for"], [G4, 1, "got,"], [A4, 1, "and"],
  [F4, 1.5, "ne"], [F4, 0.5, "ver"], [A4, 1, "brought"], [C5, 1, "to"],
  [D5, 3, "mind?"],
  // Should auld acquaintance be forgot, and auld lang syne!
  [D5, 1, "Should"],
  [C5, 1.5, "auld"], [A4, 0.5, "ac"], [A4, 1, "quain"], [F4, 1, "tance"],
  [G4, 1.5, "be"], [F4, 0.5, "for"], [G4, 1, "got,"], [A4, 1, "and"],
  [F4, 1.5, "auld"], [D4, 0.5], [D4, 1, "lang"], [C4, 1],
  [F4, 3, "syne!"],
];

export const auldLangSyne: Melody = {
  id: "auld-lang-syne",
  title: "Auld Lang Syne",
  source: "library",
  key: "F major",
  bpm,
  notes: fromBeats(bpm, seq),
};
