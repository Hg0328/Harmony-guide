import { describe, expect, it } from "vitest";
import type { HarmonyPart, Note } from "@/lib/types";
import { formatTime, layoutLanes, MIN_SPAN_SEMITONES, noteY } from "./layout";
import { computePartGains, firstActiveIndex, midiToFreq, noteAt, PRACTICE_BACKGROUND_GAIN, totalDuration } from "./mix";

const n = (startSec: number, durationSec: number, midi = 60, lyric?: string): Note => ({ startSec, durationSec, midi, lyric });
const base = { muted: [false, false, false], soloed: [false, false, false], practicePart: null, practiceMode: "emphasize" as const };

describe("computePartGains", () => {
  it("plays everything at unity by default", () => {
    expect(computePartGains(3, base)).toEqual([1, 1, 1]);
  });
  it("mutes", () => {
    expect(computePartGains(3, { ...base, muted: [false, true, false] })).toEqual([1, 0, 1]);
  });
  it("solo silences non-soloed parts, mute beats solo", () => {
    expect(computePartGains(3, { ...base, soloed: [true, false, true] })).toEqual([1, 0, 1]);
    expect(computePartGains(3, { ...base, soloed: [true, false, false], muted: [true, false, false] })).toEqual([0, 0, 0]);
  });
  it("practice: emphasize ducks other parts", () => {
    expect(computePartGains(3, { ...base, practicePart: 1 })).toEqual([PRACTICE_BACKGROUND_GAIN, 1, PRACTICE_BACKGROUND_GAIN]);
  });
  it("practice: sing-along mutes my part", () => {
    expect(computePartGains(3, { ...base, practicePart: 2, practiceMode: "sing-along" })).toEqual([1, 1, 0]);
  });
});

describe("timeline helpers", () => {
  const notes = [n(0, 1), n(1, 1), n(3, 0.5)];
  it("finds the first note sounding at or after t", () => {
    expect(firstActiveIndex(notes, 0)).toBe(0);
    expect(firstActiveIndex(notes, 1)).toBe(1);
    expect(firstActiveIndex(notes, 2.5)).toBe(2);
    expect(firstActiveIndex(notes, 10)).toBe(3);
  });
  it("noteAt returns only sounding notes", () => {
    expect(noteAt(notes, 1.5)).toBe(notes[1]);
    expect(noteAt(notes, 2.5)).toBeUndefined();
  });
  it("totalDuration spans all parts", () => {
    expect(totalDuration([notes, [n(0, 4)]])).toBe(4);
    expect(totalDuration([])).toBe(0);
  });
  it("midiToFreq uses A4 = 440 Hz", () => {
    expect(midiToFreq(69)).toBe(440);
    expect(midiToFreq(81)).toBeCloseTo(880);
  });
  it("formatTime", () => {
    expect(formatTime(0)).toBe("0:00");
    expect(formatTime(75.9)).toBe("1:15");
  });
});

describe("layoutLanes", () => {
  const part = (notes: Note[]): HarmonyPart => ({ role: "melody", label: "x", notes });
  it("stacks lanes and enforces a minimum pitch span", () => {
    const lanes = layoutLanes([part([n(0, 1, 60, "la")]), part([n(0, 1, 50), n(1, 1, 70)])]);
    expect(lanes[0].top).toBe(0);
    expect(lanes[1].top).toBe(lanes[0].height);
    expect(lanes[0].highMidi - lanes[0].lowMidi + 1).toBe(MIN_SPAN_SEMITONES);
    expect(lanes[0].lyricRow).toBeGreaterThan(0);
    expect(lanes[1].lyricRow).toBe(0);
    expect(noteY(lanes[1], 70)).toBeLessThan(noteY(lanes[1], 50));
  });
});
