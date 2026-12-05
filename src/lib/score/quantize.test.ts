import { describe, expect, it } from "vitest";
import type { Note } from "@/lib/types";
import { quantizeToMeasures, splitDuration, TICKS_PER_MEASURE } from "./quantize";

const BPM = 120; // one beat = 0.5 s
const q = (beat: number, beats: number, midi: number): Note => ({
  startSec: beat * 0.5,
  durationSec: beats * 0.5,
  midi,
});
const total = (m: { events: { ticks: number }[] }) => m.events.reduce((a, e) => a + e.ticks, 0);

describe("splitDuration", () => {
  it("uses single legal values when aligned", () => {
    expect(splitDuration(0, 16)).toEqual([16]);
    expect(splitDuration(0, 4)).toEqual([4]);
    expect(splitDuration(0, 6)).toEqual([6]);
  });
  it("breaks a half note that would start off the half-bar into tied quarters", () => {
    expect(splitDuration(4, 8)).toEqual([4, 4]);
  });
});

describe("quantizeToMeasures", () => {
  it("returns nothing for empty input or bad bpm", () => {
    expect(quantizeToMeasures([], 120)).toEqual([]);
    expect(quantizeToMeasures([q(0, 1, 60)], 0)).toEqual([]);
  });

  it("lays four quarter notes into one full measure", () => {
    const ms = quantizeToMeasures([q(0, 1, 60), q(1, 1, 62), q(2, 1, 64), q(3, 1, 65)], BPM);
    expect(ms).toHaveLength(1);
    expect(ms[0].events.map((e) => e.midi)).toEqual([60, 62, 64, 65]);
    expect(ms[0].events.every((e) => e.ticks === 4)).toBe(true);
  });

  it("fills gaps with rests and pads the last measure", () => {
    const ms = quantizeToMeasures([q(0, 1, 60), q(2, 1, 62)], BPM);
    expect(ms.every((m) => total(m) === TICKS_PER_MEASURE)).toBe(true);
    expect(ms[0].events.map((e) => e.midi)).toEqual([60, null, 62, null]);
  });

  it("ties a note across the barline", () => {
    const ms = quantizeToMeasures([q(3, 2, 67)], BPM); // first note defines the origin -> beat 1
    expect(ms).toHaveLength(1);
    const ms2 = quantizeToMeasures([q(0, 1, 60), q(1, 1, 62), q(2, 1, 64), q(3, 2, 67)], BPM);
    expect(ms2).toHaveLength(2);
    expect(ms2[0].events.at(-1)).toMatchObject({ midi: 67, tieNext: true });
    expect(ms2[1].events[0]).toMatchObject({ midi: 67, tieNext: false });
  });

  it("anchors the first note on beat 1 even if it starts late", () => {
    const ms = quantizeToMeasures([{ startSec: 3.2, durationSec: 0.5, midi: 60 }], BPM);
    expect(ms[0].events[0].midi).toBe(60);
  });

  it("cuts overlapping notes at the next start and is deterministic", () => {
    const notes = [q(0, 3, 60), q(1, 1, 62)];
    const a = quantizeToMeasures(notes, BPM);
    expect(a[0].events.map((e) => e.midi).slice(0, 2)).toEqual([60, 62]);
    expect(quantizeToMeasures(notes, BPM)).toEqual(a);
  });
});
