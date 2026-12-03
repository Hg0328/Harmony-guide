import type { Melody } from "@/lib/types";
import { fromBeats, type BeatNote } from "./encode";

// Beethoven, Symphony No. 9, 4th movt. (1824); words: Friedrich Schiller,
// "An die Freude" (1785/1803). Public domain. Main theme in D major, 4/4.
// Notes without a lyric are slurred to the previous syllable.
const A3 = 57, D4 = 62, E4 = 64, Fs4 = 66, G4 = 67, A4 = 69;

const bpm = 112;

const seq: BeatNote[] = [
  // Freude, schöner Götterfunken, Tochter aus Elysium,
  [Fs4, 1, "Freu"], [Fs4, 1, "de,"], [G4, 1, "schö"], [A4, 1, "ner"],
  [A4, 1, "Göt"], [G4, 1, "ter"], [Fs4, 1, "fun"], [E4, 1, "ken,"],
  [D4, 1, "Toch"], [D4, 1, "ter"], [E4, 1, "aus"], [Fs4, 1, "E"],
  [Fs4, 1.5, "ly"], [E4, 0.5, "si"], [E4, 2, "um,"],
  // wir betreten feuertrunken, Himmlische, dein Heiligtum!
  [Fs4, 1, "wir"], [Fs4, 1, "be"], [G4, 1, "tre"], [A4, 1, "ten"],
  [A4, 1, "feu"], [G4, 1, "er"], [Fs4, 1, "trun"], [E4, 1, "ken,"],
  [D4, 1, "Himm"], [D4, 1, "li"], [E4, 1, "sche,"], [Fs4, 1, "dein"],
  [E4, 1.5, "Hei"], [D4, 0.5, "lig"], [D4, 2, "tum!"],
  // Deine Zauber binden wieder, was die Mode streng geteilt;
  [E4, 1, "Dei"], [E4, 1, "ne"], [Fs4, 1, "Zau"], [D4, 1, "ber"],
  [E4, 1, "bin"], [Fs4, 0.5, "den"], [G4, 0.5], [Fs4, 1, "wie"], [D4, 1, "der,"],
  [E4, 1, "was"], [Fs4, 0.5, "die"], [G4, 0.5], [Fs4, 1, "Mo"], [E4, 1, "de"],
  [D4, 1, "streng"], [E4, 1, "ge"], [A3, 2, "teilt;"],
  // alle Menschen werden Brüder, wo dein sanfter Flügel weilt.
  [Fs4, 1, "al"], [Fs4, 1, "le"], [G4, 1, "Men"], [A4, 1, "schen"],
  [A4, 1, "wer"], [G4, 1, "den"], [Fs4, 1, "Brü"], [E4, 1, "der,"],
  [D4, 1, "wo"], [D4, 1, "dein"], [E4, 1, "sanf"], [Fs4, 1, "ter"],
  [E4, 1.5, "Flü"], [D4, 0.5, "gel"], [D4, 2, "weilt."],
];

export const odeToJoy: Melody = {
  id: "ode-to-joy",
  title: "Ode to Joy (Freude, schöner Götterfunken)",
  source: "library",
  key: "D major",
  bpm,
  notes: fromBeats(bpm, seq),
};
