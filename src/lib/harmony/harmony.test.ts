import { describe, expect, it } from "vitest";
import type { Melody, Note } from "@/lib/types";
import { harmonize } from "@/lib/harmony";
import { detectKey, formatKey } from "@/lib/harmony/theory";

const mk = (midis: number[]): Note[] =>
  midis.map((midi, i) => ({ startSec: i * 0.5, durationSec: 0.5, midi }));

const melody = (midis: number[], key?: string): Melody => ({
  id: "t",
  title: "t",
  source: "library",
  key,
  notes: mk(midis),
});

const C_MAJOR = [60, 62, 64, 65, 67, 69, 71, 72];

describe("harmonize", () => {
  it("builds a diatonic 3rd above a C major scale", () => {
    const r = harmonize({ melody: melody(C_MAJOR, "C major"), singers: 2 });
    expect(r.parts[1].role).toBe("third-above");
    expect(r.parts[1].notes.map((n) => n.midi)).toEqual([64, 65, 67, 69, 71, 72, 74, 76]);
  });

  it("detects G major from a G major tune", () => {
    const g = [67, 69, 71, 72, 74, 72, 71, 69, 67, 66, 67, 69, 67];
    const r = harmonize({ melody: melody(g), singers: 2 });
    expect(r.key).toBe("G major");
    expect(formatKey(detectKey(mk(g)))).toBe("G major");
  });

  it("returns 2/3/4 parts with the expected roles and labels", () => {
    const m = melody(C_MAJOR, "C major");
    expect(harmonize({ melody: m, singers: 2 }).parts.map((p) => p.role)).toEqual(["melody", "third-above"]);
    expect(harmonize({ melody: m, singers: 3 }).parts.map((p) => p.role)).toEqual([
      "melody",
      "third-below",
      "fifth-below",
    ]);
    const four = harmonize({ melody: m, singers: 4 });
    expect(four.parts.map((p) => p.role)).toEqual(["melody", "third-below", "fifth-below", "bass"]);
    expect(four.parts[1].label).toBe("Singer 2 – 3rd below");
    expect(four.parts[0].notes.map((n) => n.midi)).toEqual(C_MAJOR);
  });

  it("uses no overlapping pitch classes in either 3-voice preset", () => {
    const m = melody([...C_MAJOR, 66, 61, 63], "C major");
    for (const threeVoicePreset of ["below", "around"] as const) {
      const r = harmonize({ melody: m, singers: 3, threeVoicePreset });
      for (let i = 0; i < m.notes.length; i++) {
        const pcs = r.parts.map((p) => p.notes[i].midi % 12);
        expect(new Set(pcs).size).toBe(3);
      }
    }
  });

  it("keeps bass below the other voices on I/IV/V/vi roots", () => {
    const r = harmonize({ melody: melody(C_MAJOR, "C major"), singers: 4 });
    const bass = r.parts[3].notes;
    r.parts.slice(0, 3).forEach((p) => p.notes.forEach((n, i) => expect(bass[i].midi).toBeLessThan(n.midi)));
    bass.forEach((n) => expect([0, 5, 7, 9]).toContain(n.midi % 12));
  });

  it("clamps parts into the given ranges and never crosses the melody", () => {
    const r = harmonize({
      melody: melody(C_MAJOR.map((m) => m + 12), "C major"),
      singers: 3,
      threeVoicePreset: "around",
      ranges: [[57, 72], [60, 79], null],
    });
    r.parts[0].notes.forEach((n) => {
      expect(n.midi).toBeGreaterThanOrEqual(57);
      expect(n.midi).toBeLessThanOrEqual(72);
    });
    r.parts[1].notes.forEach((n, i) => {
      expect(n.midi).toBeGreaterThanOrEqual(60);
      expect(n.midi).toBeLessThanOrEqual(79);
      expect(n.midi).toBeGreaterThan(r.parts[0].notes[i].midi); // third-above stays above
    });
    r.parts[2].notes.forEach((n, i) => expect(n.midi).toBeLessThan(r.parts[0].notes[i].midi));
  });

  it("falls back to a 3rd below when 3rd above leaves the range", () => {
    const r = harmonize({ melody: melody(C_MAJOR, "C major"), singers: 2, ranges: [null, [50, 70]] });
    expect(r.parts[1].role).toBe("third-below");
    r.parts[1].notes.forEach((n) => {
      expect(n.midi).toBeGreaterThanOrEqual(50);
      expect(n.midi).toBeLessThanOrEqual(70);
    });
  });

  it("handles an empty melody", () => {
    const r = harmonize({ melody: melody([]), singers: 4 });
    expect(r.parts).toHaveLength(4);
    r.parts.forEach((p) => expect(p.notes).toEqual([]));
  });

  it("rejects an invalid singer count", () => {
    expect(() => harmonize({ melody: melody(C_MAJOR), singers: 5 })).toThrow(RangeError);
  });

  it("is deterministic and does not mutate input", () => {
    const req = { melody: melody([60, 61, 64, 79, 55], undefined), singers: 4 };
    const snapshot = JSON.stringify(req);
    expect(harmonize(req)).toEqual(harmonize(req));
    expect(JSON.stringify(req)).toBe(snapshot);
  });
});
