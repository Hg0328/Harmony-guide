import type { Mode } from "./theory";

/** Triad definition relative to the tonic (semitones). */
export interface ChordDef {
  roman: string;
  /** Root, third and fifth as semitone offsets from the tonic (0..11). */
  root: number;
  third: number;
  fifth: number;
  isTonic: boolean;
  isDominant: boolean;
}

const def = (roman: string, root: number, third: number, fifth: number, flags: Partial<ChordDef> = {}): ChordDef => ({
  roman,
  root,
  third,
  fifth,
  isTonic: false,
  isDominant: false,
  ...flags,
});

/** Diatonic chord vocabulary: I, ii, IV, V, vi (major); i, III, iv, V, VI (minor, V uses the raised 7th). */
export const CHORD_SETS: Record<Mode, readonly ChordDef[]> = {
  major: [
    def("I", 0, 4, 7, { isTonic: true }),
    def("ii", 2, 5, 9),
    def("IV", 5, 9, 0),
    def("V", 7, 11, 2, { isDominant: true }),
    def("vi", 9, 0, 4),
  ],
  minor: [
    def("i", 0, 3, 7, { isTonic: true }),
    def("III", 3, 7, 10),
    def("iv", 5, 8, 0),
    def("V", 7, 11, 2, { isDominant: true }),
    def("VI", 8, 0, 3),
  ],
};

export const chordPcs = (c: ChordDef, tonic: number): number[] =>
  [c.root, c.third, c.fifth].map((x) => (x + tonic) % 12);

/** Cost of moving between chord roots (interval from previous root up to next root, mod 12). */
const ROOT_MOTION_COST: Record<number, number> = {
  5: 0, // down a fifth / up a fourth: V->I, ii->V, I->IV, vi->ii
  7: 0.5, // up a fifth / down a fourth: I->V, IV->I
  2: 0.8, // up a step: IV->V, I->ii, V->vi
  8: 0.8, // down a major third: vi->IV
  9: 1, // down a minor third: I->vi
  3: 1.5,
  4: 1.5,
  1: 4,
  6: 4,
  10: 3, // down a step: V->IV, ii->I, vi->V (retrogression)
  11: 4,
};

export function transitionCost(prev: ChordDef, next: ChordDef): number {
  if (prev === next) return 0;
  if (prev.isDominant && !next.isTonic && next.root !== (prev.root + 2) % 12) return 3; // V->IV, V->ii
  return ROOT_MOTION_COST[(next.root - prev.root + 12) % 12] ?? 3;
}

export interface SegmentInfo {
  /** Pitch classes (absolute) sounding at the segment start: the chord must contain them. */
  required: number[];
  /** Other melody notes inside the segment: [pitch class, beats]. Non-members are penalised by duration. */
  others: Array<[number, number]>;
}

export interface ProgressionOptions {
  tonic: number;
  mode: Mode;
  /** Force the last segment to the tonic chord and the one before it to the dominant. */
  cadence: boolean;
}

const MAX_RUN = 4;
const VIOLATION = 40;
const STAY_COST = 0.7;

/**
 * Viterbi search over chord choices per segment.
 * Cost = melody-fit violations + root-motion cost + a growing penalty for holding one chord + cadence constraints.
 */
export function chooseProgression(segments: readonly SegmentInfo[], opts: ProgressionOptions): ChordDef[] {
  const chords = CHORD_SETS[opts.mode];
  const n = segments.length;
  if (n === 0) return [];
  const pcs = chords.map((c) => chordPcs(c, opts.tonic));

  const nodeCost = (s: number, k: number): number => {
    const seg = segments[s];
    let cost = 0;
    for (const pc of seg.required) if (!pcs[k].includes(pc)) cost += VIOLATION;
    for (const [pc, beats] of seg.others) if (!pcs[k].includes(pc)) cost += 1.5 * beats;
    if (s === 0 && !chords[k].isTonic) cost += 2;
    if (opts.cadence) {
      if (s === n - 1 && !chords[k].isTonic) cost += 1000;
      if (s === n - 2 && n >= 2 && !chords[k].isDominant) cost += 1000;
    }
    return cost;
  };

  // state index = chord * MAX_RUN + (run - 1)
  const S = chords.length * MAX_RUN;
  const best: number[][] = [];
  const back: number[][] = [];
  best.push(new Array<number>(S).fill(Infinity));
  back.push(new Array<number>(S).fill(-1));
  for (let k = 0; k < chords.length; k++) best[0][k * MAX_RUN] = nodeCost(0, k);

  for (let s = 1; s < n; s++) {
    const cur = new Array<number>(S).fill(Infinity);
    const bk = new Array<number>(S).fill(-1);
    for (let pk = 0; pk < chords.length; pk++) {
      for (let r = 1; r <= MAX_RUN; r++) {
        const from = best[s - 1][pk * MAX_RUN + r - 1];
        if (from === Infinity) continue;
        for (let k = 0; k < chords.length; k++) {
          const stay = k === pk;
          const run = stay ? Math.min(r + 1, MAX_RUN) : 1;
          const t = stay ? STAY_COST * r : transitionCost(chords[pk], chords[k]);
          const total = from + t + nodeCost(s, k);
          const idx = k * MAX_RUN + run - 1;
          if (total < cur[idx] - 1e-12) {
            cur[idx] = total;
            bk[idx] = pk * MAX_RUN + r - 1;
          }
        }
      }
    }
    best.push(cur);
    back.push(bk);
  }

  let state = 0;
  for (let i = 1; i < S; i++) if (best[n - 1][i] < best[n - 1][state] - 1e-12) state = i;
  const out: ChordDef[] = new Array<ChordDef>(n);
  for (let s = n - 1; s >= 0; s--) {
    out[s] = chords[Math.floor(state / MAX_RUN)];
    state = back[s][state];
  }
  return out;
}
