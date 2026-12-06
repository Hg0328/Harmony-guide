export interface Loop {
  start: number;
  end: number;
}

export interface PlayheadInput {
  /** Current audio-context time (seconds). */
  ctxTime: number;
  /** Audio-context time at which song position `from` sounds (after any count-in). */
  startAt: number;
  from: number;
  /** Playback speed (1 = normal). */
  speed: number;
  duration: number;
  loop: Loop | null;
  countInBeats: number;
  /** Length of one beat in song seconds. */
  beatSongSec: number;
}

export type Phase = "count-in" | "playing" | "ended";

export interface Playhead {
  phase: Phase;
  /** Song position in seconds (folded back into the loop range once it passes the loop end). */
  position: number;
  /** 1-based count-in beat while counting in, otherwise 0. */
  countInBeat: number;
}

export function activeLoop(loop: Loop | null, from: number): Loop | null {
  return loop && loop.end > loop.start && from < loop.end ? loop : null;
}

/** Pure playback state: where the playhead is, and whether it is counting in, playing, looping or finished. */
export function computePlayhead(i: PlayheadInput): Playhead {
  if (i.ctxTime < i.startAt) {
    const beatReal = i.beatSongSec / i.speed;
    const first = i.startAt - i.countInBeats * beatReal;
    const beat = Math.min(i.countInBeats, Math.max(1, Math.floor((i.ctxTime - first) / beatReal) + 1));
    return { phase: "count-in", position: i.from, countInBeat: i.countInBeats > 0 ? beat : 0 };
  }
  const pos = i.from + (i.ctxTime - i.startAt) * i.speed;
  const loop = activeLoop(i.loop, i.from);
  if (loop && pos >= loop.end) {
    // Audio for the next iteration is already scheduled, so the playhead just folds back into the loop.
    const len = loop.end - loop.start;
    return { phase: "playing", position: loop.start + ((pos - loop.end) % len), countInBeat: 0 };
  }
  if (pos >= i.duration) return { phase: "ended", position: i.duration, countInBeat: 0 };
  return { phase: "playing", position: pos, countInBeat: 0 };
}

/** Real-time seconds of count-in before playback starts. */
export function countInSeconds(beats: number, beatSongSec: number, speed: number): number {
  return (beats * beatSongSec) / speed;
}

/** One contiguous stretch of song audio scheduled at a fixed audio-context time. */
export interface Segment {
  index: number;
  /** Song seconds covered: [songStart, songEnd). */
  songStart: number;
  songEnd: number;
  /** Audio-context time at which songStart sounds. */
  at: number;
}

export interface SegmentPlan {
  from: number;
  loop: Loop | null;
  duration: number;
  speed: number;
  /** Audio-context time at which `from` sounds. */
  t0: number;
}

/**
 * Segment `index` of a playback: 0 runs from `from` to the loop end (or the song end); every later one is a full
 * loop iteration beginning exactly where the previous one ends, so there is no gap or restart at the boundary.
 * Returns null past the last segment.
 */
export function segmentAt(plan: SegmentPlan, index: number): Segment | null {
  const loop = activeLoop(plan.loop, plan.from);
  if (index === 0) return { index, songStart: plan.from, songEnd: loop ? loop.end : plan.duration, at: plan.t0 };
  if (!loop) return null;
  const len = loop.end - loop.start;
  const at = plan.t0 + (loop.end - plan.from) / plan.speed + ((index - 1) * len) / plan.speed;
  return { index, songStart: loop.start, songEnd: loop.end, at };
}

/** End time (audio-context) of a segment. */
export function segmentEnd(seg: Segment, speed: number): number {
  return seg.at + (seg.songEnd - seg.songStart) / speed;
}

/**
 * Lookahead scheduler: each pump schedules every segment that starts within `lookaheadSec` of `now`, so the next
 * loop iteration is already queued in the audio graph before the current one finishes.
 */
export function createSegmentScheduler(plan: SegmentPlan, lookaheadSec: number, schedule: (seg: Segment) => void) {
  let next = 0;
  return {
    pump(now: number) {
      for (;;) {
        const seg = segmentAt(plan, next);
        if (!seg || seg.at - now > lookaheadSec) return;
        schedule(seg);
        next++;
      }
    },
    get scheduled() {
      return next;
    },
  };
}
