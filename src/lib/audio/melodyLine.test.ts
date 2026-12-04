import { describe, expect, it } from "vitest";
import { pickMelodyLine, type PolyNote } from "./melodyLine";

const n = (startSec: number, durationSec: number, midi: number, amplitude: number): PolyNote => ({
  startSec,
  durationSec,
  midi,
  amplitude,
});

describe("pickMelodyLine", () => {
  it("returns nothing for no notes", () => {
    expect(pickMelodyLine([])).toEqual([]);
  });

  it("keeps the louder note when two sound together", () => {
    const out = pickMelodyLine([n(0, 1, 64, 0.9), n(0, 1, 55, 0.3)]);
    expect(out.map((x) => x.midi)).toEqual([64]);
  });

  it("drops notes outside the melody range (bass, very high)", () => {
    const out = pickMelodyLine([n(0, 1, 40, 1), n(0, 1, 90, 1), n(0, 1, 62, 0.4)]);
    expect(out.map((x) => x.midi)).toEqual([62]);
  });

  it("follows a sequence of notes in order", () => {
    const out = pickMelodyLine([n(0, 0.5, 60, 0.8), n(0.5, 0.5, 62, 0.8), n(1, 0.5, 64, 0.8)]);
    expect(out.map((x) => x.midi)).toEqual([60, 62, 64]);
    expect(out[1].startSec).toBeCloseTo(0.5, 1);
  });

  it("does not hop to a louder note for a moment when the current note is sustained", () => {
    const out = pickMelodyLine([n(0, 2, 60, 0.7), n(0.9, 0.1, 67, 0.8)]);
    expect(out.map((x) => x.midi)).toEqual([60]);
  });

  it("is deterministic", () => {
    const input = [n(0, 1, 60, 0.5), n(0.5, 1, 64, 0.6)];
    expect(pickMelodyLine(input)).toEqual(pickMelodyLine(input));
  });
});
