export interface Timeline {
  /** Breakpoints (seconds -> pixels), strictly increasing in both. */
  secs: number[];
  xs: number[];
  width: number;
  /** Pixel start and width of every note. */
  noteX: number[];
  noteW: number[];
  at: (sec: number) => number;
}

/**
 * Maps song time to pixels. Every note gets at least `minW` pixels so labels stay readable;
 * longer notes and rests scale with `pxPerSec`. All parts share the melody's rhythm, so one timeline serves them all.
 */
export function buildTimeline(
  notes: ReadonlyArray<{ startSec: number; durationSec: number }>,
  pxPerSec: number,
  minW: number,
  pad = 8,
): Timeline {
  const secs: number[] = [];
  const xs: number[] = [];
  const noteX: number[] = [];
  const noteW: number[] = [];
  let x = pad;
  let t = notes.length ? Math.min(0, notes[0].startSec) : 0;
  secs.push(t);
  xs.push(x);
  for (const n of notes) {
    if (n.startSec > t + 1e-6) {
      x += (n.startSec - t) * pxPerSec;
      t = n.startSec;
      secs.push(t);
      xs.push(x);
    }
    const w = Math.max(minW, n.durationSec * pxPerSec);
    noteX.push(x);
    noteW.push(w);
    t = Math.max(t + 1e-6, n.startSec + n.durationSec);
    x += w;
    secs.push(t);
    xs.push(x);
  }
  const at = (sec: number): number => {
    if (sec <= secs[0]) return xs[0];
    if (sec >= secs[secs.length - 1]) return xs[xs.length - 1] + (sec - secs[secs.length - 1]) * pxPerSec;
    let lo = 0;
    let hi = secs.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (secs[mid] <= sec) lo = mid;
      else hi = mid;
    }
    const f = (sec - secs[lo]) / (secs[hi] - secs[lo]);
    return xs[lo] + f * (xs[hi] - xs[lo]);
  };
  return { secs, xs, width: x + pad, noteX, noteW, at };
}
