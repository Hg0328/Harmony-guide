import { buildMelody } from "./build";

// Public domain (traditional French round). bpm 112 is an arbitrary choice for this app, not from a score.
const G3 = 55, C4 = 60, D4 = 62, E4 = 64, F4 = 65, G4 = 67, A4 = 69;

export const frereJacques = buildMelody({
  id: "frere-jacques",
  title: "Frère Jacques",
  key: "C major",
  bpm: 112,
  notes: [
    [C4, 1, "Frè"], [D4, 1, "re"], [E4, 1, "Jac"], [C4, 1, "ques"],
    [C4, 1, "Frè"], [D4, 1, "re"], [E4, 1, "Jac"], [C4, 1, "ques"],
    [E4, 1, "dor"], [F4, 1, "mez"], [G4, 2, "vous"],
    [E4, 1, "dor"], [F4, 1, "mez"], [G4, 2, "vous"],
    [G4, 0.5, "Son"], [A4, 0.5, "nez"], [G4, 0.5, "les"], [F4, 0.5, "ma"], [E4, 1, "ti"], [C4, 1, "nes"],
    [G4, 0.5, "son"], [A4, 0.5, "nez"], [G4, 0.5, "les"], [F4, 0.5, "ma"], [E4, 1, "ti"], [C4, 1, "nes"],
    [C4, 1, "din"], [G3, 1, "din"], [C4, 2, "don"],
    [C4, 1, "din"], [G3, 1, "din"], [C4, 2, "don"],
  ],
});
