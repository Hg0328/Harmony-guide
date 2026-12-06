import { describe, expect, it } from "vitest";
import { computePlayhead, countInSeconds, type PlayheadInput } from "./playback";

const base: PlayheadInput = {
  ctxTime: 0,
  startAt: 2, // 4 count-in beats of 0.5 s start at 0
  from: 0,
  speed: 1,
  duration: 10,
  loop: null,
  countInBeats: 4,
  beatSongSec: 0.5,
};

describe("computePlayhead", () => {
  it("counts in, then plays, then ends", () => {
    expect(computePlayhead({ ...base, ctxTime: 0.1 })).toEqual({ phase: "count-in", position: 0, countInBeat: 1 });
    expect(computePlayhead({ ...base, ctxTime: 1.6 })).toEqual({ phase: "count-in", position: 0, countInBeat: 4 });
    expect(computePlayhead({ ...base, ctxTime: 3 })).toEqual({ phase: "playing", position: 1, countInBeat: 0 });
    expect(computePlayhead({ ...base, ctxTime: 20 }).phase).toBe("ended");
  });

  it("scales position with tempo and count-in length with speed", () => {
    expect(computePlayhead({ ...base, startAt: 0, ctxTime: 2, speed: 0.5 }).position).toBeCloseTo(1);
    expect(countInSeconds(4, 0.5, 0.5)).toBe(4);
    expect(countInSeconds(4, 0.5, 1)).toBe(2);
  });

  it("wraps at the loop end and ignores a loop that already ended before the start", () => {
    const loop = { start: 2, end: 4 };
    expect(computePlayhead({ ...base, from: 2, startAt: 0, ctxTime: 1.9, loop })).toEqual({ phase: "playing", position: 3.9, countInBeat: 0 });
    expect(computePlayhead({ ...base, from: 2, startAt: 0, ctxTime: 2, loop })).toEqual({ phase: "wrap", position: 2, countInBeat: 0 });
    expect(computePlayhead({ ...base, from: 6, startAt: 0, ctxTime: 1, loop }).phase).toBe("playing");
  });

  it("has no count-in beats when disabled", () => {
    expect(computePlayhead({ ...base, countInBeats: 0, startAt: 1, ctxTime: 0.5 })).toEqual({ phase: "count-in", position: 0, countInBeat: 0 });
  });
});
