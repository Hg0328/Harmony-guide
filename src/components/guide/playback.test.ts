import { describe, expect, it } from "vitest";
import {
  computePlayhead,
  countInSeconds,
  createSegmentScheduler,
  segmentAt,
  segmentEnd,
  type PlayheadInput,
  type Segment,
} from "./playback";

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

  it("folds the playhead back into the loop and ignores a loop that already ended before the start", () => {
    const loop = { start: 2, end: 4 };
    expect(computePlayhead({ ...base, from: 2, startAt: 0, ctxTime: 1.9, loop })).toEqual({ phase: "playing", position: 3.9, countInBeat: 0 });
    expect(computePlayhead({ ...base, from: 2, startAt: 0, ctxTime: 2, loop })).toEqual({ phase: "playing", position: 2, countInBeat: 0 });
    expect(computePlayhead({ ...base, from: 2, startAt: 0, ctxTime: 5.5, loop }).position).toBeCloseTo(3.5);
    expect(computePlayhead({ ...base, from: 6, startAt: 0, ctxTime: 1, loop }).phase).toBe("playing");
  });

  it("has no count-in beats when disabled", () => {
    expect(computePlayhead({ ...base, countInBeats: 0, startAt: 1, ctxTime: 0.5 })).toEqual({ phase: "count-in", position: 0, countInBeat: 0 });
  });
});

describe("loop lookahead scheduling", () => {
  const loop = { start: 2, end: 6 };
  const plan = { from: 3, loop, duration: 20, speed: 1, t0: 10 };

  it("plans the first segment to the loop end and later ones as whole iterations", () => {
    expect(segmentAt(plan, 0)).toEqual({ index: 0, songStart: 3, songEnd: 6, at: 10 });
    expect(segmentAt(plan, 1)).toEqual({ index: 1, songStart: 2, songEnd: 6, at: 13 });
    expect(segmentAt(plan, 2)).toEqual({ index: 2, songStart: 2, songEnd: 6, at: 17 });
    expect(segmentAt({ ...plan, loop: null }, 1)).toBeNull();
  });

  /** Simulates a real-time clock driving the scheduler, as the player's timer does. */
  function run(speed: number, tickSec: number, loops: number) {
    const p = { ...plan, from: loop.start, speed, t0: 1 };
    const scheduled: Segment[] = [];
    const sch = createSegmentScheduler(p, 1.5, (s) => scheduled.push(s));
    const horizon = 1 + (loops * (loop.end - loop.start)) / speed;
    for (let now = 0; now < horizon; now += tickSec) sch.pump(now);
    return { p, scheduled };
  }

  it("plays 10 consecutive loops with every boundary within 10 ms, scheduled ahead of time", () => {
    for (const speed of [1, 0.5, 1.2]) {
      const { p, scheduled } = run(speed, 0.05, 10);
      expect(scheduled.length).toBeGreaterThanOrEqual(10);
      const first10 = scheduled.slice(0, 10);
      for (let k = 1; k < first10.length; k++) {
        const gap = first10[k].at - segmentEnd(first10[k - 1], p.speed);
        expect(Math.abs(gap)).toBeLessThanOrEqual(0.01);
      }
      // each iteration is queued before the previous one ends
      for (let k = 1; k < first10.length; k++) expect(first10[k].at).toBeGreaterThan(first10[k - 1].at);
    }
  });

  it("queues a segment before the previous one has finished, even with a coarse timer", () => {
    const seen: { seg: Segment; now: number }[] = [];
    let now = 0;
    const sch = createSegmentScheduler({ ...plan, from: 2, t0: 0 }, 1.5, (seg) => seen.push({ seg, now }));
    for (now = 0; now < 40; now += 1) sch.pump(now);
    for (const { seg, now: n } of seen.filter((e) => e.seg.index > 0)) expect(seg.at - n).toBeGreaterThan(0);
  });
});

describe("scheduler with a count-in longer than the lookahead", () => {
  it("does not schedule the first segment at start, only on a later pump (so the pump must keep running)", () => {
    const seen: number[] = [];
    // Count-in of 2.4 s: segment 0 starts at t0 = now + 2.4, beyond the 1.5 s lookahead.
    const s = createSegmentScheduler({ from: 0, loop: null, duration: 10, speed: 1, t0: 2.4 }, 1.5, (seg) => seen.push(seg.index));
    s.pump(0);
    expect(seen).toEqual([]);
    s.pump(0.8);
    expect(seen).toEqual([]);
    s.pump(1.0);
    expect(seen).toEqual([0]);
  });
});
