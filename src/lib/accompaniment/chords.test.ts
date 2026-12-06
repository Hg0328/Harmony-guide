import { describe, expect, it } from "vitest";
import { songLibrary } from "@/data/songs";
import { harmonizeWithChords } from "@/lib/harmony";
import { accompanimentNotes, chordWindowsFromProgression, type ProgressionChord } from "./chords";

const prog = (symbol: string, pcs: [number, number, number], startSec: number, endSec: number): ProgressionChord => ({ symbol, pcs, startSec, endSec });

describe("chordWindowsFromProgression", () => {
  it("builds closed-position triads from octave 3 with a bass an octave lower", () => {
    const [c, g] = chordWindowsFromProgression([prog("C", [0, 4, 7], 0, 1), prog("G", [7, 11, 2], 1, 2)]);
    expect(c.midis).toEqual([48, 52, 55]);
    expect(c.bass).toBe(36);
    expect(g.midis).toEqual([55, 59, 62]);
    expect(g.name).toBe("G");
    expect([c.startSec, c.endSec]).toEqual([0, 1]);
  });

  it("is exactly the progression the harmony parts were voiced on", () => {
    for (const song of songLibrary) {
      const out = harmonizeWithChords({ melody: song, singers: 3 });
      const windows = chordWindowsFromProgression(out.chords);
      expect(windows.map((w) => w.name)).toEqual(out.chords.map((c) => c.symbol));
      expect(windows.map((w) => w.rootPc)).toEqual(out.chords.map((c) => c.rootPc));
      expect(windows.map((w) => w.startSec)).toEqual(out.chords.map((c) => c.startSec));
    }
  });

  it("spells chord names in the key (A major shows C#m, not Dbm)", () => {
    const twinkle = songLibrary[0];
    const out = harmonizeWithChords({ melody: twinkle, singers: 2 }, { transpose: -3 }); // C -> A major
    expect(out.key).toBe("A major");
    const names = new Set(out.chords.map((c) => c.symbol));
    for (const n of names) expect(n).not.toMatch(/^(Db|Eb|Gb|Ab|Bb)/);
    expect(names.has("A")).toBe(true);
  });
});

describe("accompanimentNotes", () => {
  const chords = chordWindowsFromProgression([prog("C", [0, 4, 7], 0, 2)]);
  it("plays a bass note per chord and the chord on every pulse", () => {
    const notes = accompanimentNotes(chords, 1, "piano"); // two 1-s pulses
    expect(notes).toHaveLength(1 + 2 * 3);
    expect(notes.filter((x) => x.midi === 36)).toHaveLength(1);
  });
  it("uses the meter's pulse (a dotted quarter in 6/8)", () => {
    const six = chordWindowsFromProgression([prog("C", [0, 4, 7], 0, 1.875)]); // 1.5 quarters at 96 bpm = 0.9375 s
    expect(accompanimentNotes(six, 0.9375, "piano")).toHaveLength(1 + 2 * 3);
  });
  it("staggers guitar strums", () => {
    const starts = accompanimentNotes(chords, 1, "guitar")
      .filter((x) => x.midi >= 48)
      .slice(0, 3)
      .map((x) => x.startSec);
    expect(starts[1]).toBeGreaterThan(starts[0]);
  });
});
