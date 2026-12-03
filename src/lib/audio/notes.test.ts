import { describe, expect, it } from "vitest";
import { segmentNotes } from "./notes";

const FRAME = 128 / 11025; // hop duration used by the analysis

function track(parts: Array<[number, number]>): Float64Array {
  // [midi or NaN, frameCount]
  const out: number[] = [];
  for (const [m, n] of parts) for (let i = 0; i < n; i++) out.push(m);
  return Float64Array.from(out);
}

describe("segmentNotes same-pitch merging", () => {
  it("splits repeated notes separated by a 0.04 s unvoiced gap (4 frames)", () => {
    const notes = segmentNotes(track([[60, 30], [NaN, 4], [60, 30]]), FRAME);
    expect(notes.map((n) => n.midi)).toEqual([60, 60]);
  });

  it("bridges a 1-frame unvoiced dropout inside one note", () => {
    const notes = segmentNotes(track([[60, 30], [NaN, 1], [60, 30]]), FRAME);
    expect(notes).toHaveLength(1);
  });

  it("merges across a short voiced wobble to another pitch", () => {
    const notes = segmentNotes(track([[60, 30], [61, 3], [60, 30]]), FRAME);
    expect(notes.map((n) => n.midi)).toEqual([60]);
  });

  it("splits same-pitch notes at an energy dip even when pitch frames stay voiced", () => {
    const pitch = track([[60, 60]]);
    const energy = Float64Array.from({ length: 60 }, (_, i) => (i >= 28 && i < 32 ? 0.01 : 0.3));
    expect(segmentNotes(pitch, FRAME, 0, energy)).toHaveLength(2);
    expect(segmentNotes(pitch, FRAME, 0)).toHaveLength(1);
  });

  it("keeps a steady note intact when energy is flat", () => {
    const energy = new Float64Array(60).fill(0.3);
    expect(segmentNotes(track([[60, 60]]), FRAME, 0, energy)).toHaveLength(1);
  });
});
