import { buildMelody } from "./build";

// Public domain (traditional; text by Sarah Josepha Hale, 1830). bpm 110 is an arbitrary choice for this app, not from a score.
const C4 = 60, D4 = 62, E4 = 64, G4 = 67;

export const maryHadALittleLamb = buildMelody({
  id: "mary-had-a-little-lamb",
  title: "Mary Had a Little Lamb",
  key: "C major",
  bpm: 110,
  notes: [
    [E4, 1, "Ma"], [D4, 1, "ry"], [C4, 1, "had"], [D4, 1, "a"],
    [E4, 1, "lit"], [E4, 1, "tle"], [E4, 2, "lamb"],
    [D4, 1, "lit"], [D4, 1, "tle"], [D4, 2, "lamb"],
    [E4, 1, "lit"], [G4, 1, "tle"], [G4, 2, "lamb"],
    [E4, 1, "Ma"], [D4, 1, "ry"], [C4, 1, "had"], [D4, 1, "a"],
    [E4, 1, "lit"], [E4, 1, "tle"], [E4, 1, "lamb"], [E4, 1, "its"],
    [D4, 1, "fleece"], [D4, 1, "was"], [E4, 1, "white"], [D4, 1, "as"],
    [C4, 4, "snow"],
  ],
});
