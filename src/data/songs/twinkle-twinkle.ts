import { buildMelody } from "./build";

// Public domain (traditional melody). bpm 100 is an arbitrary choice for this app, not from a score.
const C4 = 60, D4 = 62, E4 = 64, F4 = 65, G4 = 67, A4 = 69;

export const twinkleTwinkle = buildMelody({
  id: "twinkle-twinkle",
  title: "Twinkle, Twinkle, Little Star",
  key: "C major",
  bpm: 100,
  notes: [
    [C4, 1, "Twin"], [C4, 1, "kle"], [G4, 1, "twin"], [G4, 1, "kle"],
    [A4, 1, "lit"], [A4, 1, "tle"], [G4, 2, "star"],
    [F4, 1, "how"], [F4, 1, "I"], [E4, 1, "won"], [E4, 1, "der"],
    [D4, 1, "what"], [D4, 1, "you"], [C4, 2, "are"],
    [G4, 1, "up"], [G4, 1, "a"], [F4, 1, "bove"], [F4, 1, "the"],
    [E4, 1, "world"], [E4, 1, "so"], [D4, 2, "high"],
    [G4, 1, "like"], [G4, 1, "a"], [F4, 1, "dia"], [F4, 1, "mond"],
    [E4, 1, "in"], [E4, 1, "the"], [D4, 2, "sky"],
    [C4, 1, "twin"], [C4, 1, "kle"], [G4, 1, "twin"], [G4, 1, "kle"],
    [A4, 1, "lit"], [A4, 1, "tle"], [G4, 2, "star"],
    [F4, 1, "how"], [F4, 1, "I"], [E4, 1, "won"], [E4, 1, "der"],
    [D4, 1, "what"], [D4, 1, "you"], [C4, 2, "are"],
  ],
});
