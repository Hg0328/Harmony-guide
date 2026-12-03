import { buildMelody } from "./build";

// Public domain (traditional, 6/8; beats here are quarter-note units, eighth = 0.5).
// bpm 96 is an arbitrary choice for this app, not from a score.
const C4 = 60, D4 = 62, E4 = 64, F4 = 65, G4 = 67, C5 = 72;

export const rowYourBoat = buildMelody({
  id: "row-your-boat",
  title: "Row, Row, Row Your Boat",
  key: "C major",
  bpm: 96,
  notes: [
    [C4, 1.5, "Row"], [C4, 1.5, "row"],
    [C4, 1, "row"], [D4, 0.5, "your"], [E4, 1.5, "boat"],
    [E4, 1, "Gent"], [D4, 0.5, "ly"], [E4, 1, "down"], [F4, 0.5, "the"],
    [G4, 3, "stream"],
    [C5, 0.5, "Mer"], [C5, 0.5, "ri"], [C5, 0.5, "ly"],
    [G4, 0.5, "mer"], [G4, 0.5, "ri"], [G4, 0.5, "ly"],
    [E4, 0.5, "mer"], [E4, 0.5, "ri"], [E4, 0.5, "ly"],
    [C4, 0.5, "mer"], [C4, 0.5, "ri"], [C4, 0.5, "ly"],
    [G4, 1, "life"], [F4, 0.5, "is"], [E4, 1, "but"], [D4, 0.5, "a"],
    [C4, 3, "dream"],
  ],
});
