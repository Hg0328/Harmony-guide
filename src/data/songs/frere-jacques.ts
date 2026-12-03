import type { Melody } from "@/lib/types";
import { fromBeats, type BeatNote } from "./encode";

// Traditional French round (18th c.). Public domain. C major, 4/4.
const G3 = 55, C4 = 60, D4 = 62, E4 = 64, F4 = 65, G4 = 67, A4 = 69;

const bpm = 108;

const twice = (line: BeatNote[]): BeatNote[] => [...line, ...line];

const seq: BeatNote[] = [
  ...twice([[C4, 1, "Frè"], [D4, 1, "re"], [E4, 1, "Jac"], [C4, 1, "ques,"]]),
  ...twice([[E4, 1, "dor"], [F4, 1, "mez"], [G4, 2, "vous?"]]),
  ...twice([
    [G4, 0.5, "Son"], [A4, 0.5, "nez"], [G4, 0.5, "les"], [F4, 0.5, "ma"],
    [E4, 1, "ti"], [C4, 1, "nes,"],
  ]),
  ...twice([[C4, 1, "ding,"], [G3, 1, "dang,"], [C4, 2, "dong."]]),
];

export const frereJacques: Melody = {
  id: "frere-jacques",
  title: "Frère Jacques",
  source: "library",
  key: "C major",
  bpm,
  notes: fromBeats(bpm, seq),
};
