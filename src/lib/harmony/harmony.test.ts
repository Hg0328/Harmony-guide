import { describe, expect, it } from "vitest";
import { songLibrary } from "@/data/songs";
import type { Melody, Note } from "@/lib/types";
import { harmonize, harmonizeWithChords, inferMeter } from "@/lib/harmony";
import { measure, type Metrics } from "./analysis";

const CASES: Array<{ label: string; singers: number; preset?: "below" | "around" }> = [
  { label: "2 singers", singers: 2 },
  { label: "3 singers (below)", singers: 3, preset: "below" },
  { label: "3 singers (around)", singers: 3, preset: "around" },
  { label: "4 singers", singers: 4 },
];

const ZERO: Array<keyof Metrics> = [
  "outOfKey",
  "strongNonChordTone",
  "strongDissonant",
  "outOfRange",
  "crossing",
  "unison",
  "parallel5",
  "parallel8",
  "leapsSixthOrMore",
  "rhythmMismatch",
];

describe("chord-based harmonizer: 5 songs x 2/3/4 singers", () => {
  for (const song of songLibrary) {
    for (const c of CASES) {
      it(`${song.title} | ${c.label}`, () => {
        const out = harmonizeWithChords({ melody: song, singers: c.singers, threeVoicePreset: c.preset });
        const m = measure(out, song.notes, song.bpm ?? 60, song.key ?? "C major");
        for (const k of ZERO) expect({ metric: k, value: m[k], details: m.details.slice(0, 6) }).toEqual({ metric: k, value: 0, details: m.details.slice(0, 6) });
        expect(m.strongBeats).toBeGreaterThan(8);
        expect(out.parts).toHaveLength(c.singers);
        expect(out.authenticCadence).toBe(true);
        const last = out.chords.length - 1;
        expect(out.chords[last].roman).toBe("I");
        expect(out.chords[last - 1].roman).toBe("V");
        expect(out.rangeFallbacks).toBe(0);
      });
    }
  }
});

describe("meter inference", () => {
  it("finds 6/8 for Row Row Row and 4/4 for the others", () => {
    const meters = songLibrary.map((s) => {
      const spb = 60 / (s.bpm ?? 60);
      const m = inferMeter(s.notes.map((n) => n.startSec / spb), s.notes.map((n) => (n.startSec + n.durationSec) / spb));
      return `${s.id}:${m.numerator}/${m.denominator}`;
    });
    expect(meters).toEqual([
      "twinkle-twinkle:4/4",
      "ode-to-joy:4/4",
      "frere-jacques:4/4",
      "row-your-boat:6/8",
      "mary-had-a-little-lamb:4/4",
    ]);
  });
});

const mk = (midis: number[]): Note[] => midis.map((midi, i) => ({ startSec: i * 0.5, durationSec: 0.5, midi }));
const melody = (midis: number[], key?: string): Melody => ({ id: "t", title: "t", source: "library", key, bpm: 120, notes: mk(midis) });

describe("harmonize contract", () => {
  it("returns roles per layout", () => {
    const m = melody([60, 62, 64, 62, 60], "C major");
    expect(harmonize({ melody: m, singers: 2 }).parts.map((p) => p.role)).toEqual(["melody", "third-below"]);
    expect(harmonize({ melody: m, singers: 3 }).parts.map((p) => p.role)).toEqual(["melody", "third-below", "fifth-below"]);
    expect(harmonize({ melody: m, singers: 3, threeVoicePreset: "around" }).parts.map((p) => p.role)).toEqual([
      "melody",
      "third-above",
      "third-below",
    ]);
    expect(harmonize({ melody: m, singers: 4 }).parts.map((p) => p.role)).toEqual(["melody", "third-below", "fifth-below", "bass"]);
  });

  it("detects G major when no key is given", () => {
    const g = [67, 69, 71, 72, 74, 72, 71, 69, 67, 66, 67, 69, 67];
    expect(harmonize({ melody: melody(g), singers: 2 }).key).toBe("G major");
  });

  it("honours user ranges and shifts the melody into singer 1's range", () => {
    const m = melody([72, 74, 76, 74, 72], "C major");
    const r = harmonizeWithChords({ melody: m, singers: 3, ranges: [[57, 72], [50, 66], [43, 60]] });
    expect(r.parts[0].notes.map((n) => n.midi)).toEqual([60, 62, 64, 62, 60]); // shifted down one octave to fit 57..72
    r.parts[1].notes.forEach((n) => expect(n.midi >= 50 && n.midi <= 66).toBe(true));
    r.parts[2].notes.forEach((n) => expect(n.midi >= 43 && n.midi <= 60).toBe(true));
  });

  it("handles an empty melody and rejects an invalid singer count", () => {
    expect(harmonize({ melody: melody([]), singers: 4 }).parts.map((p) => p.notes.length)).toEqual([0, 0, 0, 0]);
    expect(() => harmonize({ melody: melody([60]), singers: 5 })).toThrow(RangeError);
  });

  it("is deterministic and does not mutate input", () => {
    const req = { melody: melody([60, 61, 64, 79, 55]), singers: 4 };
    const snapshot = JSON.stringify(req);
    expect(harmonize(req)).toEqual(harmonize(req));
    expect(JSON.stringify(req)).toBe(snapshot);
  });
});
