import { describe, expect, it } from "vitest";
import type { Note } from "../../types";
import { detectKey, keyName } from "../analysis/key";
import { estimateBpm } from "../analysis/tempo";

/** Build back-to-back notes; a tonic-heavy tune makes the expected key unambiguous. */
function seq(midis: number[], dur = 0.5): Note[] {
  return midis.map((midi, i) => ({ startSec: i * dur, durationSec: dur, midi }));
}

describe("detectKey (Krumhansl–Schmuckler)", () => {
  it("C major scale with tonic/dominant emphasis → C major", () => {
    expect(detectKey(seq([60, 62, 64, 65, 67, 69, 71, 72, 67, 64, 60, 60]))?.key).toBe("C major");
  });

  it("G major tune (with F#) → G major", () => {
    expect(detectKey(seq([67, 71, 74, 71, 67, 69, 71, 72, 74, 66, 67, 67]))?.key).toBe("G major");
  });

  it("A harmonic-minor tune (with G#) → A minor", () => {
    expect(detectKey(seq([69, 71, 72, 74, 76, 72, 68, 69, 64, 69, 72, 69]))?.key).toBe("A minor");
  });

  it("uses flat spelling where it gives the shorter signature", () => {
    expect(keyName(10, "major")).toBe("Bb major");
    expect(keyName(3, "major")).toBe("Eb major");
    expect(keyName(6, "minor")).toBe("F# minor");
    expect(keyName(9, "minor")).toBe("A minor");
  });

  it("no notes → undefined", () => {
    expect(detectKey([])).toBeUndefined();
  });
});

describe("estimateBpm (IOI histogram)", () => {
  it("onsets every 0.5 s → 120 BPM", () => {
    expect(estimateBpm(seq([60, 62, 64, 65, 67, 65, 64, 62], 0.5))).toBe(120);
  });

  it("onsets every 0.6 s → 100 BPM", () => {
    expect(estimateBpm(seq([60, 62, 64, 65, 67, 65, 64, 62], 0.6))).toBe(100);
  });

  it("mixed quarter/half notes at 90 BPM → 90", () => {
    const beat = 60 / 90;
    const beats = [0, 1, 2, 4, 5, 6, 8, 9, 10, 11, 12, 14];
    const notes = beats.map((b) => ({ startSec: b * beat, durationSec: beat, midi: 60 }));
    expect(estimateBpm(notes)).toBe(90);
  });

  it("too few onsets → undefined", () => {
    expect(estimateBpm(seq([60, 62, 64]))).toBeUndefined();
  });
});
