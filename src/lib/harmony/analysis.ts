import type { Note } from "@/lib/types";
import { SCALES, parseKey, detectKey } from "./theory";
import { slotLength, type HarmonizeOutput } from "./engine";

const TOL = 0.2;
const pc = (m: number): number => ((m % 12) + 12) % 12;
const HARSH = new Set([1, 2, 6, 10, 11]);
const DISSONANT = new Set([1, 2, 6, 10, 11]);

export interface Metrics {
  outOfKey: number;
  strongBeats: number;
  strongNonChordTone: number;
  strongDissonant: number;
  outOfRange: number;
  /** Melody notes outside singer 1's range (reported through `lead` in the result, not a harmony error). */
  leadOutOfRange: number;
  /** Events where the voice right under the melody is an octave or more away. */
  wideGaps: number;
  crossing: number;
  unison: number;
  parallel5: number;
  parallel8: number;
  /** Hidden 5ths/8ves (upper voice leaps more than a tone) between the outer voices only. */
  hidden: number;
  /** 2nd, 7th or tritone between any two harmony parts (melody excluded), at every event including weak beats. */
  harshHarmonyPairs: number;
  leapsSixthOrMore: number;
  /** Allowed exceptions: 6th leaps by the voice under the melody that close a gap of an octave or more. */
  gapClosingLeaps: number;
  rhythmMismatch: number;
  details: string[];
}

/** Independent re-measurement of a harmonizer result (does not reuse the engine's own checks). */
export function measure(out: HarmonizeOutput, melodyNotes: readonly Note[], bpm: number, keyName: string): Metrics {
  const m: Metrics = {
    outOfKey: 0, strongBeats: 0, strongNonChordTone: 0, strongDissonant: 0, outOfRange: 0, leadOutOfRange: 0, wideGaps: 0,
    crossing: 0, unison: 0, parallel5: 0, parallel8: 0, hidden: 0, harshHarmonyPairs: 0, leapsSixthOrMore: 0, gapClosingLeaps: 0, rhythmMismatch: 0, details: [],
  };
  const key = parseKey(keyName) ?? detectKey(melodyNotes as Note[]);
  const scale = new Set((SCALES[key.mode] as readonly number[]).map((x) => (x + key.tonic) % 12));
  if (key.mode === "minor") scale.add((11 + key.tonic) % 12);
  const beatSec = 60 / bpm;
  const t0 = melodyNotes[0]?.startSec ?? 0;
  const slot = slotLength(out.meter);
  const parts = out.parts;
  const n = melodyNotes.length;

  const chordAt = (beat: number) => {
    let c = out.chords[0];
    for (const x of out.chords) if (x.startBeat <= beat + TOL) c = x;
    return c;
  };
  const beats = melodyNotes.map((x) => (x.startSec - t0) / beatSec);
  const strongStarts = new Set(out.chords.map((c) => c.startBeat));
  const isStrong = (b: number): boolean => {
    const r = b / slot;
    if (Math.abs(r - Math.round(r)) * slot < TOL) return true;
    for (const s of strongStarts) if (Math.abs(s - b) < TOL) return true;
    return false;
  };

  parts.forEach((p, pi) => {
    p.notes.forEach((x, i) => {
      if (!scale.has(pc(x.midi))) { m.outOfKey++; m.details.push(`outOfKey part${pi + 1}@${i}`); }
      const [lo, hi] = out.ranges[pi];
      if (x.midi < lo || x.midi > hi) {
        if (pi === 0) m.leadOutOfRange++;
        else { m.outOfRange++; m.details.push(`range part${pi + 1}@${i}:${x.midi}`); }
      }
      const src = melodyNotes[i];
      if (x.startSec !== src.startSec || x.durationSec !== src.durationSec || x.lyric !== src.lyric) m.rhythmMismatch++;
    });
  });

  for (let i = 0; i < n; i++) {
    if (isStrong(beats[i])) {
      m.strongBeats++;
      const c = chordAt(beats[i]);
      parts.forEach((p, pi) => {
        if (!c.pcs.includes(pc(p.notes[i].midi))) {
          m.strongNonChordTone++;
          m.details.push(`nonChord part${pi + 1}@${i}`);
        }
        if (pi > 0) {
          const d = Math.abs(p.notes[i].midi - parts[0].notes[i].midi) % 12;
          if (DISSONANT.has(d)) { m.strongDissonant++; m.details.push(`diss part${pi + 1}@${i}`); }
        }
      });
    }
    let nearestBelow = Infinity;
    for (let k = 1; k < parts.length; k++) {
      const g = parts[0].notes[i].midi - parts[k].notes[i].midi;
      if (g > 0 && g < nearestBelow) nearestBelow = g;
    }
    if (nearestBelow >= 12 && nearestBelow !== Infinity) m.wideGaps++;
    // vertical order: expected from roles (above parts first, melody, then the rest in listed order)
    const above = parts
      .map((p, k) => (p.role === "third-above" || p.role === "fifth-above" ? k : -1))
      .filter((k) => k >= 0)
      .sort((x, y) => Number(parts[y].role === "fifth-above") - Number(parts[x].role === "fifth-above"));
    const below = parts.map((p, k) => (p.role !== "third-above" && p.role !== "fifth-above" && k !== 0 ? k : -1)).filter((k) => k >= 0);
    const order = [...above, 0, ...below];
    for (let k = 0; k + 1 < order.length; k++) {
      const hi = parts[order[k]].notes[i].midi;
      const lo = parts[order[k + 1]].notes[i].midi;
      if (hi === lo) { m.unison++; m.details.push(`unison @${i}`); }
      else if (hi < lo) { m.crossing++; m.details.push(`crossing @${i}`); }
    }
    for (let a = 1; a < parts.length; a++) {
      for (let b = a + 1; b < parts.length; b++) {
        if (HARSH.has(Math.abs(parts[a].notes[i].midi - parts[b].notes[i].midi) % 12)) { m.harshHarmonyPairs++; m.details.push(`harsh ${a + 1}/${b + 1}@${i}`); }
      }
    }
    for (let a = 0; a < parts.length; a++) {
      for (let b = a + 1; b < parts.length; b++) {
        if (i === 0) continue;
        const a0 = parts[a].notes[i - 1].midi, b0 = parts[b].notes[i - 1].midi;
        const a1 = parts[a].notes[i].midi, b1 = parts[b].notes[i].midi;
        if (a0 === a1 && b0 === b1) continue;
        const ic0 = Math.abs(a0 - b0) % 12;
        const ic1 = Math.abs(a1 - b1) % 12;
        if (ic0 === ic1 && ic1 === 7) { m.parallel5++; m.details.push(`P5 ${a + 1}/${b + 1}@${i}`); }
        else if (ic0 === ic1 && ic1 === 0) { m.parallel8++; m.details.push(`P8 ${a + 1}/${b + 1}@${i}`); }
        else if (
          (ic1 === 0 || ic1 === 7) &&
          Math.sign(a1 - a0) === Math.sign(b1 - b0) &&
          a1 !== a0 &&
          b1 !== b0 &&
          ((a === order[0] && b === order[order.length - 1]) || (b === order[0] && a === order[order.length - 1])) &&
          Math.abs(a0 > b0 ? a1 - a0 : b1 - b0) > 2
        ) { m.hidden++; m.details.push(`hidden ${a + 1}/${b + 1}@${i}`); }
      }
    }
  }
  parts.slice(1).forEach((p, k) => {
    for (let i = 1; i < n; i++) {
      const leap = Math.abs(p.notes[i].midi - p.notes[i - 1].midi);
      if (leap < 8) continue;
      // exception: a 6th by the voice nearest below the melody when staying put would leave an octave-wide gap
      const mCur = parts[0].notes[i].midi;
      const stayGap = mCur - p.notes[i - 1].midi;
      const newGap = mCur - p.notes[i].midi;
      const nearest = parts.slice(1).every((q) => {
        const g = mCur - q.notes[i].midi;
        return g <= 0 || g >= newGap;
      });
      const closes = stayGap >= 12 && newGap > 0 && newGap < 12;
      if (leap <= 9 && nearest && closes) m.gapClosingLeaps++;
      else {
        m.leapsSixthOrMore++;
        m.details.push(`leap part${k + 2}@${i}`);
      }
    }
  });
  return m;
}

const LETTERS = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
export const noteName = (midi: number): string => `${LETTERS[pc(midi)]}${Math.floor(midi / 12) - 1}`;

/** Markdown table: one row per melody note — measure | chord | melody | harmony parts. */
export function formatTable(out: HarmonizeOutput, melodyNotes: readonly Note[], bpm: number): string {
  const t0 = melodyNotes[0]?.startSec ?? 0;
  const beatSec = 60 / bpm;
  const header = ["마디", "코드", "멜로디", ...out.parts.slice(1).map((_, i) => `파트${i + 1}`)];
  const rows: string[][] = [];
  melodyNotes.forEach((n, i) => {
    const beat = (n.startSec - t0) / beatSec;
    let c = out.chords[0];
    for (const x of out.chords) if (x.startBeat <= beat + 0.2) c = x;
    const first = Math.abs(c.startBeat - beat) < 0.2;
    rows.push([
      String(Math.floor((beat + 0.2) / ((out.meter.numerator * 4) / out.meter.denominator)) + 1),
      first ? `${c.symbol} (${c.roman})` : "",
      noteName(n.midi) + (n.lyric ? ` ${n.lyric}` : ""),
      ...out.parts.slice(1).map((p) => noteName(p.notes[i].midi)),
    ]);
  });
  const line = (cells: string[]): string => `| ${cells.join(" | ")} |`;
  return [line(header), line(header.map(() => "---")), ...rows.map(line)].join("\n");
}

export interface Contour {
  /** Transitions where the melody changes pitch. */
  melodyMoves: number;
  /** Per harmony part (part 2..): share of melody moves where this part keeps the same pitch. */
  stay: number[];
  /** Per harmony part: share of melody moves that are similar / oblique (part stays) / contrary motion. */
  same: number[];
  oblique: number[];
  contrary: number[];
  /** Per harmony part: share of events where the interval to the melody is a 3rd or 6th (compound included). */
  thirdSixth: number[];
  /** Same, for the harmony part nearest the melody at each event. */
  adjacentThirdSixth: number;
  /** Averages over harmony parts. */
  avgStay: number;
  avgSame: number;
}

const isThirdSixth = (d: number): boolean => [3, 4, 8, 9].includes(Math.abs(d) % 12);

/** How closely the harmony parts follow the melody contour. */
export function contour(out: HarmonizeOutput): Contour {
  const mel = out.parts[0].notes.map((n) => n.midi);
  const hp = out.parts.slice(1).map((p) => p.notes.map((n) => n.midi));
  const moves: number[] = [];
  for (let i = 1; i < mel.length; i++) if (mel[i] !== mel[i - 1]) moves.push(i);
  const share = (f: (k: number, i: number) => boolean): number[] => hp.map((_, k) => (moves.length ? moves.filter((i) => f(k, i)).length / moves.length : 0));
  const stay = share((k, i) => hp[k][i] === hp[k][i - 1]);
  const same = share((k, i) => hp[k][i] !== hp[k][i - 1] && Math.sign(hp[k][i] - hp[k][i - 1]) === Math.sign(mel[i] - mel[i - 1]));
  const contrary = share((k, i) => hp[k][i] !== hp[k][i - 1] && Math.sign(hp[k][i] - hp[k][i - 1]) !== Math.sign(mel[i] - mel[i - 1]));
  const thirdSixth = hp.map((line) => line.filter((m, i) => isThirdSixth(m - mel[i])).length / Math.max(1, mel.length));
  let adj = 0;
  for (let i = 0; i < mel.length; i++) {
    let bestK = 0;
    for (let k = 1; k < hp.length; k++) if (Math.abs(hp[k][i] - mel[i]) < Math.abs(hp[bestK][i] - mel[i])) bestK = k;
    if (isThirdSixth(hp[bestK][i] - mel[i])) adj++;
  }
  const avg = (a: number[]): number => a.reduce((s, x) => s + x, 0) / Math.max(1, a.length);
  return {
    melodyMoves: moves.length,
    stay,
    same,
    oblique: stay,
    contrary,
    thirdSixth,
    adjacentThirdSixth: adj / Math.max(1, mel.length),
    avgStay: avg(stay),
    avgSame: avg(same),
  };
}

/** One-line summary for Before/After tables. */
export function formatContour(c: Contour): string {
  const pct = (x: number): string => `${Math.round(x * 100)}%`;
  return `stay ${pct(c.avgStay)} | same ${pct(c.avgSame)} / oblique ${pct(c.avgStay)} / contrary ${pct(c.contrary.reduce((s, x) => s + x, 0) / Math.max(1, c.contrary.length))} | adj3/6 ${pct(c.adjacentThirdSixth)}`;
}
