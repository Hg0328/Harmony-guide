import { describe, expect, it } from "vitest";
import { CHOIR, envelopePoints, formantsFor, isMalePart, planChains, vibratoDepthAt, type ChoirItem } from "./choir";

const item = (midi: number, on: number, off: number, lyric?: string): ChoirItem => ({ midi, on, off, lyric });

describe("choir voice", () => {
  it("uses /a/ formants near 700, 1200 and 2600 Hz, lowered for male-range parts", () => {
    expect(formantsFor(false)).toEqual([700, 1200, 2600]);
    const male = formantsFor(true);
    male.forEach((f, k) => expect(f).toBeLessThan(CHOIR.formants[k]));
  });

  it("treats a part with a low median pitch as male range", () => {
    expect(isMalePart([48, 50, 52, 55])).toBe(true);
    expect(isMalePart([62, 64, 67, 69])).toBe(false);
    expect(isMalePart([])).toBe(false);
  });

  it("starts vibrato 0.3 s after the note and ramps it in gradually", () => {
    expect(vibratoDepthAt(0)).toBe(0);
    expect(vibratoDepthAt(0.3)).toBe(0);
    expect(vibratoDepthAt(0.55)).toBeCloseTo(CHOIR.vibratoCents / 2);
    expect(vibratoDepthAt(2)).toBe(CHOIR.vibratoCents);
    expect(CHOIR.vibratoHz).toBe(5);
  });

  it("has a ~60 ms attack and ~120 ms release", () => {
    const pts = envelopePoints([item(60, 1, 2)], 0.3);
    expect(pts[1][0] - pts[0][0]).toBeCloseTo(0.06);
    expect(pts[3][0] - pts[2][0]).toBeCloseTo(0.12);
    expect(pts[0][1]).toBe(0);
    expect(pts[3][1]).toBe(0);
  });

  it("joins touching notes of one syllable into a legato chain, and breaks on a new syllable or same pitch", () => {
    const chains = planChains([
      item(60, 0, 1, "la"),
      item(62, 1, 2), // melisma: same syllable, joined
      item(64, 2, 3, "do"), // new syllable
      item(64, 3, 4), // same pitch: re-articulated
      item(65, 4.5, 5), // gap
    ]);
    expect(chains.map((c) => c.length)).toEqual([2, 1, 1, 1]);
  });

  it("chains every connected note when there are no lyrics (different pitches only)", () => {
    expect(planChains([item(60, 0, 1), item(62, 1, 2), item(64, 2, 3)]).map((c) => c.length)).toEqual([3]);
  });
});
