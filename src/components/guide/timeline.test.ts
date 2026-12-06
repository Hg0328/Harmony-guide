import { describe, expect, it } from "vitest";
import { buildTimeline } from "./timeline";

const notes = [
  { startSec: 0, durationSec: 0.2 }, // short: gets the minimum width
  { startSec: 0.2, durationSec: 1 },
  { startSec: 2, durationSec: 0.5 }, // after a 0.8 s rest
];

describe("buildTimeline", () => {
  const t = buildTimeline(notes, 100, 50, 0);
  it("gives short notes the minimum width and long notes their duration", () => {
    expect(t.noteW).toEqual([50, 100, 50]);
    expect(t.noteX[1]).toBe(50);
  });
  it("is monotonic and maps note starts to note columns", () => {
    expect(t.at(0)).toBe(0);
    expect(t.at(0.2)).toBe(t.noteX[1]);
    expect(t.at(0.7)).toBeCloseTo(t.noteX[1] + 50);
    expect(t.at(2)).toBe(t.noteX[2]);
    for (let s = 0; s < 3; s += 0.05) expect(t.at(s + 0.05)).toBeGreaterThanOrEqual(t.at(s));
  });
  it("keeps rests proportional to their length", () => {
    expect(t.at(2) - t.at(1.2)).toBeCloseTo(80);
  });
});
