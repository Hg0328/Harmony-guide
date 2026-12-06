/**
 * Joint voice-leading search (Viterbi) for the harmony parts.
 * The melody is fixed; every harmony part picks one chord tone per melody note.
 */

export type Slot = "near-above" | "near-below" | "far-below" | "bass";

export interface VoicePart {
  slot: Slot;
  range: readonly [number, number];
}

export interface VoicingEvent {
  melody: number;
  /** Chord of this event: absolute pitch classes of root/third/fifth. */
  root: number;
  third: number;
  fifth: number;
}

export interface VoicingResult {
  /** pitches[part][event] */
  pitches: number[][];
  /** Number of notes that had to leave the requested range (no chord tone inside it). */
  rangeFallbacks: number;
}

const HARD = 1000;
const pcOf = (m: number): number => ((m % 12) + 12) % 12;

/** Cost of the interval (part - melody) for the part's preferred position. */
function positionCost(slot: Slot, d: number): number {
  switch (slot) {
    case "near-below":
      if (d === -3 || d === -4) return 0;
      if (d === -8 || d === -9) return 0.6;
      if (d === -5) return 1;
      if (d === -7) return 1.5;
      return 1.5 + 0.4 * Math.min(Math.abs(d + 3.5), 14);
    case "far-below":
      if (d <= -7 && d >= -9) return 0;
      if (d === -10 || d === -11 || d === -5 || d === -6) return 1;
      return 1 + 0.5 * Math.min(Math.abs(d + 8), 14);
    case "near-above":
      if (d === 3 || d === 4) return 0;
      if (d === 8 || d === 9) return 0.6;
      if (d === 5) return 1;
      if (d === 7) return 1.5;
      return 1.5 + 0.4 * Math.min(Math.abs(d - 3.5), 14);
    case "bass":
      return 0;
  }
}

function leapCost(d: number): number {
  const a = Math.abs(d);
  if (a >= 8) return HARD;
  if (a === 6) return 20;
  if (a >= 6) return 3;
  if (a === 5) return 1.5;
  if (a >= 3) return 0.8;
  return 0;
}

const isPerfect = (ic: number): boolean => ic === 0 || ic === 7;

/**
 * Pair penalty between two voices over one step (voice a above voice b assumed by caller for hidden check).
 * Parallel 5ths/8ves are heavily penalised; hidden ones (similar motion, upper voice leaps) less so.
 */
function pairCost(a0: number, b0: number, a1: number, b1: number): number {
  const ic0 = Math.abs(a0 - b0) % 12;
  const ic1 = Math.abs(a1 - b1) % 12;
  const da = a1 - a0;
  const db = b1 - b0;
  if (da === 0 && db === 0) return 0;
  if (isPerfect(ic1)) {
    if (ic0 === ic1) return HARD; // parallel
    if (da !== 0 && db !== 0 && Math.sign(da) === Math.sign(db)) {
      const upperLeap = Math.abs(a0 > b0 ? da : db);
      if (upperLeap > 2) return 60; // hidden
    }
  }
  return 0;
}

interface State {
  p: number[]; // harmony part pitches (part order)
  cost: number;
}

export function voiceParts(
  events: readonly VoicingEvent[],
  parts: readonly VoicePart[],
): VoicingResult {
  const nP = parts.length;
  const nE = events.length;
  if (nP === 0 || nE === 0) return { pitches: parts.map(() => []), rangeFallbacks: 0 };

  // Vertical order, top to bottom: parts above melody, melody (-1), then below parts in listed order.
  const above = parts.map((p, i) => (p.slot === "near-above" ? i : -1)).filter((i) => i >= 0);
  const below = parts.map((p, i) => (p.slot !== "near-above" ? i : -1)).filter((i) => i >= 0);
  const order = [...above, -1, ...below];

  let fallbacks = 0;
  const layers: State[][] = [];

  for (let e = 0; e < nE; e++) {
    const ev = events[e];
    const chordPcs = [ev.root, ev.third, ev.fifth];
    // Candidates per part: chord tones inside the range; otherwise nearest chord tones with a big cost.
    const cands: Array<Array<{ m: number; c: number }>> = parts.map((part) => {
      const [lo, hi] = part.range;
      const inside: Array<{ m: number; c: number }> = [];
      for (let m = lo; m <= hi; m++) if (chordPcs.includes(pcOf(m))) inside.push({ m, c: 0 });
      if (inside.length) return inside;
      const out: Array<{ m: number; c: number }> = [];
      for (let m = lo - 12; m <= hi + 12; m++) {
        if (!chordPcs.includes(pcOf(m))) continue;
        const dist = m < lo ? lo - m : m - hi;
        out.push({ m, c: HARD + dist });
      }
      out.sort((x, y) => x.c - y.c);
      return out.slice(0, 3);
    });

    const states: State[] = [];
    const cur: number[] = new Array<number>(nP).fill(0);
    const dfs = (pos: number, prevPitch: number, acc: number): void => {
      if (pos === order.length) {
        const pcs = [ev.melody, ...cur].map(pcOf);
        let cost = acc;
        if (!pcs.includes(ev.third)) cost += 6;
        if (!pcs.includes(ev.root)) cost += 3;
        const thirdCount = pcs.filter((x) => x === ev.third).length;
        if (thirdCount > 1) cost += 2 * (thirdCount - 1);
        // Spacing between neighbouring harmony voices.
        const pitchAt = (i: number): number => (i === -1 ? ev.melody : cur[i]);
        for (let k = 0; k + 1 < order.length; k++) {
          const gap = pitchAt(order[k]) - pitchAt(order[k + 1]);
          if (gap > 12) cost += 0.5 * (gap - 12);
        }
        // Bass prefers the chord root, then the third.
        for (let i = 0; i < nP; i++) {
          if (parts[i].slot === "bass") {
            const pc = pcOf(cur[i]);
            cost += pc === ev.root ? 0 : pc === ev.third ? 1.5 : 3.5;
          }
        }
        states.push({ p: cur.slice(), cost });
        return;
      }
      const v = order[pos];
      if (v === -1) {
        if (!(prevPitch > ev.melody)) return;
        dfs(pos + 1, ev.melody, acc);
        return;
      }
      for (const c of cands[v]) {
        if (!(c.m < prevPitch)) continue;
        cur[v] = c.m;
        dfs(pos + 1, c.m, acc + c.c + positionCost(parts[v].slot, c.m - ev.melody));
      }
    };
    dfs(0, Infinity, 0);
    if (states.length === 0) {
      // Ordering impossible with chord tones: relax ordering by taking the best per-part candidates.
      const p = cands.map((c) => c[0].m);
      states.push({ p, cost: HARD * 2 });
    }
    states.sort((a, b) => a.cost - b.cost);
    if (states.length > 500) states.length = 500;
    layers.push(states);
  }

  // Viterbi over the joint states.
  const best: number[][] = [layers[0].map((s) => s.cost)];
  const back: number[][] = [layers[0].map(() => -1)];
  for (let e = 1; e < nE; e++) {
    const prev = layers[e - 1];
    const cur = layers[e];
    const mPrev = events[e - 1].melody;
    const mCur = events[e].melody;
    const b: number[] = [];
    const bk: number[] = [];
    for (let j = 0; j < cur.length; j++) {
      let bestCost = Infinity;
      let bestI = 0;
      for (let i = 0; i < prev.length; i++) {
        let t = best[e - 1][i];
        if (t >= bestCost) continue;
        const sp = prev[i].p;
        const sc = cur[j].p;
        for (let k = 0; k < nP; k++) t += leapCost(sc[k] - sp[k]);
        if (t >= bestCost) continue;
        for (let k = 0; k < nP; k++) {
          t += pairCost(mPrev, sp[k], mCur, sc[k]);
          for (let l = k + 1; l < nP; l++) t += pairCost(sp[k], sp[l], sc[k], sc[l]);
          if (t >= bestCost) break;
        }
        if (t < bestCost) {
          bestCost = t;
          bestI = i;
        }
      }
      b.push(bestCost + cur[j].cost);
      bk.push(bestI);
    }
    best.push(b);
    back.push(bk);
  }

  let j = 0;
  const last = best[nE - 1];
  for (let i = 1; i < last.length; i++) if (last[i] < last[j]) j = i;
  const pitches: number[][] = parts.map(() => new Array<number>(nE).fill(0));
  for (let e = nE - 1; e >= 0; e--) {
    const st = layers[e][j];
    for (let k = 0; k < nP; k++) pitches[k][e] = st.p[k];
    j = back[e][j];
  }
  for (let k = 0; k < nP; k++) {
    for (let e = 0; e < nE; e++) {
      const [lo, hi] = parts[k].range;
      if (pitches[k][e] < lo || pitches[k][e] > hi) fallbacks++;
    }
  }
  return { pitches, rangeFallbacks: fallbacks };
}
