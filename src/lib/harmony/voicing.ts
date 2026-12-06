/**
 * Joint voice-leading search (Viterbi) for the harmony parts.
 * The melody is fixed; every harmony part picks one chord tone per melody note.
 */

export type Slot = "near-above" | "far-above" | "near-below" | "far-below" | "bass";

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
  /**
   * Strong beat: harmony parts must sing chord tones. On weak beats (strong === false) a part may also sing a
   * scale tone (`scale`, absolute pitch classes) when it forms a 3rd or 6th with the melody.
   */
  strong?: boolean;
  scale?: readonly number[];
}

export interface VoicingResult {
  /** pitches[part][event] */
  pitches: number[][];
  /** Number of notes that had to leave the requested range (no chord tone inside it). */
  rangeFallbacks: number;
  /** Event indices where the strict vertical ordering could not be kept. */
  relaxedEvents: number[];
  /** Event indices where some part is outside its range. */
  rangeEvents: number[];
  /** Leaps of a 6th (8-9 semitones) allowed because they close a gap of an octave or more under the melody. */
  leapRelaxations: number;
}

const HARD = 1000;
/** Contour costs: harmony should move with the melody like a second singer, not hold a pedal note. */
const STAY_COST = 3; // melody moves, part keeps its pitch (near parts pay more)
const STAY_COST_NEAR = 4.5;
const SAME_DIR_BONUS = 0.8;
const CONTRARY_COST = 0.8;
const PARALLEL_36_BONUS = 1.5; // near part stays a 3rd/6th from the melody while both move the same way
const NEAR_WEIGHT = 4; // weight of the 3rd/6th position preference for the voices beside the melody
const NON_CHORD_COST = 0.6; // weak-beat scale tone instead of a chord tone
/** 2nd, 7th and tritone between two parts (m2, M2, tritone, m7, M7). */
const isHarsh = (d: number): boolean => {
  const a = ((Math.abs(d) % 12) + 12) % 12;
  return a === 1 || a === 2 || a === 6 || a === 10 || a === 11;
};
const isThirdSixth = (d: number): boolean => {
  const a = ((Math.abs(d) % 12) + 12) % 12;
  return a === 3 || a === 4 || a === 8 || a === 9;
};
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
    case "far-above":
      if (d >= 7 && d <= 9) return 0;
      if (d === 10 || d === 11 || d === 5 || d === 6) return 1;
      return 1 + 0.5 * Math.min(Math.abs(d - 8), 14);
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
function pairCost(a0: number, b0: number, a1: number, b1: number, outer: boolean): number {
  const ic0 = Math.abs(a0 - b0) % 12;
  const ic1 = Math.abs(a1 - b1) % 12;
  const da = a1 - a0;
  const db = b1 - b0;
  if (da === 0 && db === 0) return 0;
  if (isPerfect(ic1)) {
    if (ic0 === ic1) return HARD; // parallel
    // Hidden 5ths/8ves are only forbidden between the outer voices.
    if (outer && da !== 0 && db !== 0 && Math.sign(da) === Math.sign(db)) {
      const upperLeap = Math.abs(a0 > b0 ? da : db);
      if (upperLeap > 2) return HARD; // hidden
    }
  }
  return 0;
}

interface State {
  p: number[]; // harmony part pitches (part order)
  cost: number;
  relaxed: boolean;
  /** Index of the harmony part nearest below the melody (-1 if none) and its distance below it. */
  nb: number;
  gap: number;
}

/** A gap of an octave or more between the melody and the voice right below it is penalised. */
const WIDE_GAP = 12;
const WIDE_GAP_COST = 6;
/**
 * Cost of a 6th leap by the voice nearest below the melody when staying put would leave an octave-wide gap
 * (otherwise leaps of 8+ semitones are forbidden).
 */
const GAP_CLOSING_LEAP_COST = 10;

export function voiceParts(
  events: readonly VoicingEvent[],
  parts: readonly VoicePart[],
): VoicingResult {
  const nP = parts.length;
  const nE = events.length;
  if (nP === 0 || nE === 0) {
    return { pitches: parts.map(() => []), rangeFallbacks: 0, relaxedEvents: [], rangeEvents: [], leapRelaxations: 0 };
  }

  // Vertical order, top to bottom: parts above melody, melody (-1), then below parts in listed order.
  const isAbove = (slot: Slot): boolean => slot === "near-above" || slot === "far-above";
  const aboveFar = parts.map((p, i) => (p.slot === "far-above" ? i : -1)).filter((i) => i >= 0);
  const aboveNear = parts.map((p, i) => (p.slot === "near-above" ? i : -1)).filter((i) => i >= 0);
  const below = parts.map((p, i) => (!isAbove(p.slot) ? i : -1)).filter((i) => i >= 0);
  const order = [...aboveFar, ...aboveNear, -1, ...below];

  const top = order[0];
  const bottom = order[order.length - 1];
  const isOuter = (a: number, b: number): boolean => (a === top && b === bottom) || (a === bottom && b === top);

  let fallbacks = 0;
  const layers: State[][] = [];

  for (let e = 0; e < nE; e++) {
    const ev = events[e];
    const chordPcs = [ev.root, ev.third, ev.fifth];
    // Candidates per part: chord tones inside the range; otherwise nearest chord tones with a big cost.
    const weak = ev.strong === false && ev.scale !== undefined;
    const cands: Array<Array<{ m: number; c: number }>> = parts.map((part) => {
      const [lo, hi] = part.range;
      const inside: Array<{ m: number; c: number }> = [];
      for (let m = lo; m <= hi; m++) {
        if (chordPcs.includes(pcOf(m))) inside.push({ m, c: 0 });
        else if (weak && part.slot !== "bass" && (ev.scale as readonly number[]).includes(pcOf(m)) && isThirdSixth(m - ev.melody))
          inside.push({ m, c: NON_CHORD_COST });
      }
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
    const nonChord: boolean[] = new Array<boolean>(nP).fill(false);
    const placed: number[] = [];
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
        let nb = -1;
        let gap = Infinity;
        for (let i = 0; i < nP; i++) {
          const g = ev.melody - cur[i];
          if (g > 0 && g < gap) {
            gap = g;
            nb = i;
          }
        }
        if (nb >= 0 && gap >= WIDE_GAP) cost += WIDE_GAP_COST + 0.5 * (gap - WIDE_GAP);
        states.push({ p: cur.slice(), cost, relaxed: false, nb, gap });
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
        // A non-chord tone may not form a 2nd, 7th or tritone with any other harmony part (checked both ways).
        const isNc = c.c === NON_CHORD_COST;
        if (placed.some((u) => (isNc || nonChord[u]) && isHarsh(c.m - cur[u]))) continue;
        cur[v] = c.m;
        nonChord[v] = isNc;
        const slot = parts[v].slot;
        const w = slot === "near-below" || slot === "near-above" ? NEAR_WEIGHT : 1;
        placed.push(v);
        dfs(pos + 1, c.m, acc + c.c + w * positionCost(slot, c.m - ev.melody));
        placed.pop();
      }
    };
    dfs(0, Infinity, 0);
    if (states.length === 0) {
      // Ordering impossible with chord tones: relax ordering by taking the best per-part candidates.
      const p = cands.map((c) => c[0].m);
      states.push({ p, cost: HARD * 2, relaxed: true, nb: -1, gap: Infinity });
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
        for (let k = 0; k < nP; k++) {
          const d = sc[k] - sp[k];
          const a = Math.abs(d);
          if (a >= 8 && a <= 9 && cur[j].nb === k && mCur - sp[k] >= WIDE_GAP && mCur - sc[k] > 0 && mCur - sc[k] < WIDE_GAP) {
            t += GAP_CLOSING_LEAP_COST;
          } else t += leapCost(d);
        }
        // Contour: follow the melody's direction instead of sitting on one note.
        const dm = mCur - mPrev;
        if (dm !== 0) {
          for (let k = 0; k < nP; k++) {
            if (parts[k].slot === "bass") continue;
            const near = parts[k].slot === "near-below" || parts[k].slot === "near-above";
            const dp = sc[k] - sp[k];
            if (dp === 0) t += near ? STAY_COST_NEAR : STAY_COST;
            else if (Math.sign(dp) === Math.sign(dm)) {
              t -= SAME_DIR_BONUS;
              if (near && isThirdSixth(sp[k] - mPrev) && isThirdSixth(sc[k] - mCur)) t -= PARALLEL_36_BONUS;
            } else t += CONTRARY_COST;
          }
        }
        if (t >= bestCost) continue;
        for (let k = 0; k < nP; k++) {
          t += pairCost(mPrev, sp[k], mCur, sc[k], isOuter(-1, k));
          for (let l = k + 1; l < nP; l++) t += pairCost(sp[k], sp[l], sc[k], sc[l], isOuter(k, l));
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
  const relaxedEvents: number[] = [];
  for (let e = nE - 1; e >= 0; e--) {
    const st = layers[e][j];
    for (let k = 0; k < nP; k++) pitches[k][e] = st.p[k];
    if (st.relaxed) relaxedEvents.push(e);
    j = back[e][j];
  }
  relaxedEvents.reverse();
  const rangeEvents: number[] = [];
  let leapRelaxations = 0;
  for (let e = 0; e < nE; e++) {
    let bad = false;
    for (let k = 0; k < nP; k++) {
      const [lo, hi] = parts[k].range;
      if (pitches[k][e] < lo || pitches[k][e] > hi) {
        fallbacks++;
        bad = true;
      }
      if (e > 0 && Math.abs(pitches[k][e] - pitches[k][e - 1]) >= 8) leapRelaxations++;
    }
    if (bad) rangeEvents.push(e);
  }
  return { pitches, rangeFallbacks: fallbacks, relaxedEvents, rangeEvents, leapRelaxations };
}
