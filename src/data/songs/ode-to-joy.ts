import { buildMelody } from "./build";

// Public domain. Melody: Beethoven (1824). Lyrics: Henry van Dyke (1907).
// bpm 108 is an arbitrary choice for this app, not from a score. Two phrases only.
const C4 = 60, D4 = 62, E4 = 64, F4 = 65, G4 = 67;

export const odeToJoy = buildMelody({
  id: "ode-to-joy",
  title: "Ode to Joy",
  key: "C major",
  bpm: 108,
  notes: [
    [E4, 1, "Joy"], [E4, 1, "ful"], [F4, 1, "joy"], [G4, 1, "ful"],
    [G4, 1, "we"], [F4, 1, "a"], [E4, 1, "dore"], [D4, 1, "thee"],
    [C4, 1, "God"], [C4, 1, "of"], [D4, 1, "glo"], [E4, 1, "ry"],
    [E4, 1.5, "Lord"], [D4, 0.5, "of"], [D4, 2, "love"],
    [E4, 1, "Hearts"], [E4, 1, "un"], [F4, 1, "fold"], [G4, 1, "like"],
    [G4, 1, "flow'rs"], [F4, 1, "be"], [E4, 1, "fore"], [D4, 1, "thee"],
    [C4, 1, "Op'"], [C4, 1, "ning"], [D4, 1, "to"], [E4, 1, "the"],
    [D4, 1.5, "sun"], [C4, 0.5, "a"], [C4, 2, "bove"],
  ],
});
