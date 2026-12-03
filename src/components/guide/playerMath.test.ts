import { describe, expect, it } from "vitest";
import { midiToFreq, midiToName, partGain, pitchRange, totalDuration, PRACTICE_BACKING_GAIN } from "./playerMath";

const none = new Set<number>();

describe("playerMath", () => {
  it("names pitches", () => {
    expect(midiToName(60)).toBe("C4");
    expect(midiToName(69)).toBe("A4");
    expect(midiToName(61)).toBe("C#4");
  });

  it("converts A4 to 440 Hz", () => {
    expect(midiToFreq(69)).toBeCloseTo(440, 6);
    expect(midiToFreq(81)).toBeCloseTo(880, 6);
  });

  it("mutes, solos and practices", () => {
    const base = { muted: none, solo: none, practice: false, mine: 0 };
    expect(partGain(0, base)).toBe(1);
    expect(partGain(1, { ...base, muted: new Set([1]) })).toBe(0);
    expect(partGain(0, { ...base, solo: new Set([1]) })).toBe(0);
    expect(partGain(1, { ...base, solo: new Set([1]), muted: new Set([1]) })).toBe(1);
    expect(partGain(0, { ...base, practice: true, mine: 1 })).toBe(PRACTICE_BACKING_GAIN);
    expect(partGain(1, { ...base, practice: true, mine: 1 })).toBe(1);
  });

  it("computes duration and pitch range", () => {
    const parts = [
      {
        role: "melody" as const,
        label: "m",
        notes: [
          { startSec: 0, durationSec: 1, midi: 60 },
          { startSec: 1, durationSec: 2, midi: 67 },
        ],
      },
    ];
    expect(totalDuration(parts)).toBe(3);
    expect(pitchRange(parts, 0)).toEqual([60, 67]);
    expect(pitchRange([], 2)).toEqual([60, 72]);
  });
});
