import { describe, expect, it } from "vitest";
import { midiToFreq, midiToName, partGain, pitchRange, totalDuration, PRACTICE_BACKING_GAIN, TIMBRE_MAKEUP_DB, timbreMakeup } from "./playerMath";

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

import { activeNoteIndex, mixForMode, panFor, partGain as gain2 } from "./playerMath";

describe("play modes", () => {
  const manual = { muted: new Set<number>(), solo: new Set<number>() };
  const gains = (m: ReturnType<typeof mixForMode>, n: number) => Array.from({ length: n }, (_, i) => gain2(i, m));
  it("all / melody / mine / melody+mine / focus", () => {
    expect(gains(mixForMode("all", 2, 4, manual), 4)).toEqual([1, 1, 1, 1]);
    expect(gains(mixForMode("melody", 2, 4, manual), 4)).toEqual([1, 0, 0, 0]);
    expect(gains(mixForMode("mine", 2, 4, manual), 4)).toEqual([0, 0, 1, 0]);
    expect(gains(mixForMode("melody+mine", 2, 4, manual), 4)).toEqual([1, 0, 1, 0]);
    expect(gains(mixForMode("focus", 2, 4, manual), 4)).toEqual([0.25, 0.25, 1, 0.25]);
  });
  it("manual mute applies on top of a mode, manual solo wins over it", () => {
    expect(gains(mixForMode("all", 0, 3, { muted: new Set([1]), solo: new Set() }), 3)).toEqual([1, 0, 1]);
    expect(gains(mixForMode("melody", 0, 3, { muted: new Set(), solo: new Set([2]) }), 3)).toEqual([0, 0, 1]);
  });
  it("finds the sounding note and pans voices apart", () => {
    const notes = [
      { startSec: 0, durationSec: 1 },
      { startSec: 1, durationSec: 0.5 },
    ];
    expect([activeNoteIndex(notes, 0), activeNoteIndex(notes, 0.99), activeNoteIndex(notes, 1), activeNoteIndex(notes, 1.5), activeNoteIndex(notes, -1)]).toEqual([0, 0, 1, -1, -1]);
    const pans = [0, 1, 2].map((i) => panFor(i, 3));
    expect(new Set(pans).size).toBe(3);
  });
});

describe("timbreMakeup", () => {
  it("lifts the synthesized voices and trims the instruments toward a common level", () => {
    expect(timbreMakeup("choir")).toBeGreaterThan(1);
    expect(timbreMakeup("solfege")).toBeGreaterThan(1);
    expect(timbreMakeup("piano")).toBeLessThan(1);
    expect(timbreMakeup("tone")).toBeLessThan(1);
    expect(20 * Math.log10(timbreMakeup("choir"))).toBeCloseTo(TIMBRE_MAKEUP_DB.choir);
  });
});

describe("accompanimentGain", () => {
  it("is silent at 0, the reference at 70% and +6 dB at 100%", async () => {
    const { accompanimentGain, ACCOMPANIMENT_GAIN_AT_70 } = await import("./playerMath");
    expect(accompanimentGain(0)).toBe(0);
    expect(accompanimentGain(0.7)).toBeCloseTo(ACCOMPANIMENT_GAIN_AT_70, 9);
    expect(20 * Math.log10(accompanimentGain(1) / accompanimentGain(0.7))).toBeCloseTo(6, 9);
    expect(20 * Math.log10(accompanimentGain(0.5) / accompanimentGain(0.7))).toBeCloseTo(-4, 9);
  });
});

describe("softClip", () => {
  it("is transparent below the knee and never exceeds -1 dBFS", async () => {
    const { softClip, OUTPUT_CEILING } = await import("./playerMath");
    expect(softClip(0.5)).toBe(0.5);
    expect(softClip(-0.69)).toBe(-0.69);
    for (const x of [0.71, 0.9, 1, 3, 100]) expect(softClip(x)).toBeLessThanOrEqual(OUTPUT_CEILING + 1e-12);
    expect(softClip(-100)).toBeCloseTo(-OUTPUT_CEILING, 6);
  });
});

describe("original-track normalization", () => {
  const sine = (amp: number, n: number) => Float32Array.from({ length: n }, (_, i) => amp * Math.sin(i * 0.3));
  it("measures gated RMS and ignores silence", async () => {
    const { gatedRmsDb } = await import("./playerMath");
    const sr = 1000;
    const loud = sine(0.5, 4000); // RMS 0.354 -> -9.0 dBFS
    const withSilence = new Float32Array(8000);
    withSilence.set(loud, 2000);
    expect(gatedRmsDb([loud], sr)).toBeCloseTo(-9.03, 1);
    expect(gatedRmsDb([withSilence], sr)).toBeCloseTo(-9.03, 1);
    expect(gatedRmsDb([new Float32Array(4000)], sr)).toBeNull();
  });
  it("brings any level to the target and clamps extreme ones", async () => {
    const { backingNormalizeGain, BACKING_TARGET_RMS_DB } = await import("./playerMath");
    expect(20 * Math.log10(backingNormalizeGain(-8.5)) + -8.5).toBeCloseTo(BACKING_TARGET_RMS_DB, 6);
    expect(backingNormalizeGain(null)).toBe(1);
    expect(backingNormalizeGain(-80)).toBeCloseTo(8, 6);
    expect(backingNormalizeGain(10)).toBeCloseTo(0.03, 6);
  });
  it("slider: silent at 0, reference at 50%, +6 dB at 100%", async () => {
    const { backingSliderGain } = await import("./playerMath");
    expect(backingSliderGain(0)).toBe(0);
    expect(backingSliderGain(0.5)).toBeCloseTo(1, 9);
    expect(20 * Math.log10(backingSliderGain(1))).toBeCloseTo(6, 9);
  });
});
