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

export type Phase = "count-in" | "playing" | "wrap" | "ended";

export interface Playhead {
  phase: Phase;
  /** Song position in seconds (the loop start after a wrap). */
  position: number;
  /** 1-based count-in beat while counting in, otherwise 0. */
  countInBeat: number;
}

export function activeLoop(loop: Loop | null, from: number): Loop | null {
  return loop && loop.end > loop.start && from < loop.end ? loop : null;
}

/** Pure playback state: where the playhead is, and whether it is counting in, playing, wrapping a loop or finished. */
export function computePlayhead(i: PlayheadInput): Playhead {
  if (i.ctxTime < i.startAt) {
    const beatReal = i.beatSongSec / i.speed;
    const first = i.startAt - i.countInBeats * beatReal;
    const beat = Math.min(i.countInBeats, Math.max(1, Math.floor((i.ctxTime - first) / beatReal) + 1));
    return { phase: "count-in", position: i.from, countInBeat: i.countInBeats > 0 ? beat : 0 };
  }
  const pos = i.from + (i.ctxTime - i.startAt) * i.speed;
  const loop = activeLoop(i.loop, i.from);
  if (loop && pos >= loop.end) return { phase: "wrap", position: loop.start, countInBeat: 0 };
  if (pos >= i.duration) return { phase: "ended", position: i.duration, countInBeat: 0 };
  return { phase: "playing", position: pos, countInBeat: 0 };
}

/** Real-time seconds of count-in before playback starts. */
export function countInSeconds(beats: number, beatSongSec: number, speed: number): number {
  return (beats * beatSongSec) / speed;
}
