import type { HarmonyPart, Note, ThreeVoicePreset, VoiceRole } from "@/lib/types";
import { CHORD_SETS, chooseProgression, chordPcs, type ChordDef, type SegmentInfo } from "./chords";
import { detectKey, formatKey, parseKey, type ParsedKey } from "./theory";
import { voiceParts, type VoicePart } from "./voicing";

export interface Meter {
  numerator: number;
  denominator: number;
}

export type Range = readonly [number, number];

/** Default ranges by vertical position, top to bottom: soprano, alto, tenor, bass. */
export const DEFAULT_RANGES: readonly Range[] = [
  [60, 81], // soprano C4–A5
  [55, 74], // alto G3–D5
  [48, 67], // tenor C3–G4
  [40, 60], // bass E2–C4
];

export interface HarmonizeInput {
  /** Melody notes in time order. */
  notes: readonly Note[];
  /** e.g. "C major"; estimated from the note distribution when missing or unparseable. */
  key?: string;
  /** Quarter-note beats per minute; estimated from note spacing when missing. */
  bpm?: number;
  /** Time signature; inferred from onset/duration alignment when missing. */
  meter?: Meter;
  /** Number of singers, 2..4. Singer 1 sings the melody. */
  singers: number;
  /** Per singer [low, high] MIDI range, index 0 = melody singer; null/missing = default by position. */
  ranges?: ReadonlyArray<Range | null>;
  /** Layout preference (used for 3 or 4 singers; "around" puts singer 2 above the melody). */
  preset?: ThreeVoicePreset;
}

export interface ChordSegment {
  startBeat: number;
  endBeat: number;
  startSec: number;
  endSec: number;
  /** 1-based measure number and 1-based beat within it at the segment start. */
  measure: number;
  beatInMeasure: number;
  roman: string;
  symbol: string;
  rootPc: number;
  /** Absolute pitch classes: root, third, fifth. */
  pcs: [number, number, number];
}

export interface HarmonizeOutput {
  key: string;
  parts: HarmonyPart[];
  chords: ChordSegment[];
  meter: Meter;
  /** True when the piece ends V -> I as required. False when the melody makes that impossible. */
  authenticCadence: boolean;
  /** Notes that had to leave a requested range because no chord tone fit inside it. */
  rangeFallbacks: number;
  /** Range used per singer (index 0 = melody singer): the user's range or the default by position. */
  ranges: Range[];
}

const TOL = 0.2;
const NAMES = ["C", "Db", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];
const pcOf = (m: number): number => ((Math.round(m) % 12) + 12) % 12;

export function beatLength(m: Meter): number {
  return m.denominator === 8 && m.numerator % 3 === 0 ? 1.5 : 4 / m.denominator;
}
export const barLength = (m: Meter): number => (m.numerator * 4) / m.denominator;
/** Length of one chord slot (half a bar in 4/4, one dotted quarter in 6/8, a bar in 3/4). */
export function slotLength(m: Meter): number {
  const bar = barLength(m);
  if (m.denominator === 8 && m.numerator % 3 === 0) return 1.5;
  return m.numerator === 3 ? bar : bar / 2;
}

const METER_CANDIDATES: Meter[] = [
  { numerator: 4, denominator: 4 },
  { numerator: 3, denominator: 4 },
  { numerator: 6, denominator: 8 },
  { numerator: 2, denominator: 4 },
];

/** Picks the meter whose beat grid fits note onsets best while penalising notes held across bar lines. */
export function inferMeter(onsets: readonly number[], ends: readonly number[]): Meter {
  let best = METER_CANDIDATES[0];
  let bestScore = -Infinity;
  for (const m of METER_CANDIDATES) {
    const beat = beatLength(m);
    const bar = barLength(m);
    let score = 0;
    for (let i = 0; i < onsets.length; i++) {
      const dur = ends[i] - onsets[i];
      const r = onsets[i] / beat;
      if (Math.abs(r - Math.round(r)) * beat < TOL) score += dur;
      const b0 = Math.floor((onsets[i] + TOL) / bar);
      if (ends[i] > (b0 + 1) * bar + TOL) score -= 2 * dur;
    }
    if (score > bestScore + 1e-9) {
      bestScore = score;
      best = m;
    }
  }
  return best;
}

function estimateBeatSec(notes: readonly Note[]): number {
  const iois: number[] = [];
  for (let i = 1; i < notes.length; i++) {
    const d = notes[i].startSec - notes[i - 1].startSec;
    if (d > 0.05) iois.push(d);
  }
  if (!iois.length) return 0.5;
  iois.sort((a, b) => a - b);
  return Math.min(1, Math.max(0.25, iois[Math.floor(iois.length / 2)]));
}

interface Ev {
  start: number;
  end: number;
  midi: number;
}

function chooseKey(input: HarmonizeInput): { parsed: ParsedKey; name: string } {
  const declared = parseKey(input.key);
  if (declared) return { parsed: declared, name: input.key as string };
  const parsed = detectKey(input.notes as Note[]);
  return { parsed, name: formatKey(parsed) };
}

/** Octave shift of the whole melody that puts the most notes inside the given range. */
function fitMelody(midis: readonly number[], range: Range): number {
  let bestK = 0;
  let bestKey: [number, number] | null = null;
  for (let k = -4; k <= 4; k++) {
    let out = 0;
    for (const m of midis) {
      const x = m + 12 * k;
      if (x < range[0] || x > range[1]) out++;
    }
    const key: [number, number] = [out, Math.abs(k)];
    if (bestKey === null || key[0] < bestKey[0] || (key[0] === bestKey[0] && key[1] < bestKey[1])) {
      bestKey = key;
      bestK = k;
    }
  }
  return bestK;
}

const ROLE_TEXT: Record<VoiceRole, string> = {
  melody: "Melody",
  "third-above": "3rd above",
  "third-below": "3rd below",
  "fifth-below": "5th below",
  "sixth-below": "6th below",
  bass: "Bass",
};

/**
 * Chord-based harmonizer. Pure and deterministic.
 * 1. Segment the melody into chord slots and pick I/ii/IV/V/vi per slot with a Viterbi search (cadence V->I).
 * 2. Pick every harmony part's chord tones with a joint Viterbi search over voice-leading costs.
 */
export function generateHarmony(input: HarmonizeInput): HarmonizeOutput {
  const { singers } = input;
  if (!Number.isInteger(singers) || singers < 2 || singers > 4) {
    throw new RangeError(`singers must be an integer in 2..4, got ${singers}`);
  }
  const { parsed, name: keyName } = chooseKey(input);
  const notes = input.notes;
  const preset: ThreeVoicePreset = input.preset ?? "below";
  const above = preset === "around";

  // Layout: roles per singer, vertical slots for harmony parts.
  const roles: VoiceRole[] = ["melody"];
  const slots: VoicePart["slot"][] = [];
  if (singers === 2) {
    roles.push(above ? "third-above" : "third-below");
    slots.push(above ? "near-above" : "near-below");
  } else if (above) {
    roles.push("third-above", "third-below");
    slots.push("near-above", "near-below");
  } else {
    roles.push("third-below", "fifth-below");
    slots.push("near-below", "far-below");
  }
  if (singers === 4) {
    roles.push("bass");
    slots.push("bass");
  }
  const labelOf = (i: number): string => `Singer ${i + 1} – ${ROLE_TEXT[roles[i]]}`;

  // Default ranges by vertical position (top to bottom).
  const aboveCount = slots.filter((s) => s === "near-above").length;
  const verticalIndex = [aboveCount, ...slots.map((s, i) => (s === "near-above" ? i : aboveCount + 1 + (i - slots.filter((x, j) => j < i && x === "near-above").length)))];
  const rangeFor = (singer: number): Range => input.ranges?.[singer] ?? DEFAULT_RANGES[Math.min(verticalIndex[singer], 3)];

  if (notes.length === 0) {
    const meter = input.meter ?? METER_CANDIDATES[0];
    return {
      key: keyName,
      parts: roles.map((role, i) => ({ role, label: labelOf(i), notes: [] })),
      chords: [],
      meter,
      authenticCadence: false,
      rangeFallbacks: 0,
      ranges: roles.map((_, i) => rangeFor(i)),
    };
  }

  // Melody placement: whole-melody octave shift that best fits singer 1's range (user's or the default).
  const shift = 12 * fitMelody(notes.map((n) => n.midi), rangeFor(0));
  const melodyMidi = notes.map((n) => n.midi + shift);

  // Beats relative to the first onset.
  const beatSec = input.bpm && input.bpm > 0 ? 60 / input.bpm : estimateBeatSec(notes);
  const t0 = notes[0].startSec;
  const evs: Ev[] = notes.map((n, i) => ({
    start: (n.startSec - t0) / beatSec,
    end: (n.startSec + n.durationSec - t0) / beatSec,
    midi: melodyMidi[i],
  }));
  const meter = input.meter ?? inferMeter(evs.map((e) => e.start), evs.map((e) => e.end));
  const slot = slotLength(meter);
  const beatLen = beatLength(meter);
  const bar = barLength(meter);

  // ---- Chord segmentation ----
  const finalOnset = evs[evs.length - 1].start;
  const soundingAt = (t: number): Ev[] => evs.filter((e) => e.start <= t + TOL && e.end > t + TOL);
  const boundaries = new Set<number>([0]);
  for (let k = 1; k * slot < finalOnset - TOL; k++) {
    const b = k * slot;
    const insideHeldNote = evs.some((e) => e.start < b - TOL && e.end > b + TOL);
    if (!insideHeldNote) boundaries.add(b);
  }
  // Cadence: the dominant segment starts at the latest onset in the last two beats whose note fits V.
  const chordSet = CHORD_SETS[parsed.mode];
  const dominant = chordSet.find((c) => c.isDominant) as ChordDef;
  const domPcs = chordPcs(dominant, parsed.tonic);
  let cadenceStart: number | null = null;
  if (evs.length >= 2) {
    for (const e of evs) {
      if (e.start >= finalOnset - TOL || e.start < finalOnset - 2 * beatLen - TOL || e.start <= 0) continue;
      if (soundingAt(e.start).every((s) => domPcs.includes(pcOf(s.midi)))) cadenceStart = e.start;
    }
  }
  if (cadenceStart !== null) {
    for (const b of [...boundaries]) if (b > cadenceStart - TOL && b > 0) boundaries.delete(b);
    boundaries.add(cadenceStart);
  } else {
    for (const b of [...boundaries]) if (b > 0 && b >= finalOnset - TOL) boundaries.delete(b);
  }
  if (finalOnset > TOL) boundaries.add(finalOnset);
  const starts = [...boundaries].sort((a, b) => a - b);
  const lastEnd = Math.max(...evs.map((e) => e.end));
  const segs = starts.map((s, i) => ({ start: s, end: i + 1 < starts.length ? starts[i + 1] : Math.max(lastEnd, s + beatLen) }));

  const infos: SegmentInfo[] = segs.map((seg) => {
    const required = soundingAt(seg.start).map((e) => pcOf(e.midi));
    const others: Array<[number, number]> = [];
    for (const e of evs) {
      if (e.start <= seg.start + TOL || e.start >= seg.end - TOL) continue;
      others.push([pcOf(e.midi), Math.min(e.end, seg.end) - e.start]);
    }
    return { required, others };
  });

  const progression = chooseProgression(infos, { tonic: parsed.tonic, mode: parsed.mode, cadence: true });
  const lastSeg = progression.length - 1;
  const lastOk = lastSeg >= 0 && infos[lastSeg].required.every((pc) => chordPcs(progression[lastSeg], parsed.tonic).includes(pc));
  const penultOk =
    lastSeg >= 1 && infos[lastSeg - 1].required.every((pc) => chordPcs(progression[lastSeg - 1], parsed.tonic).includes(pc));
  const authenticCadence =
    lastSeg >= 1 && progression[lastSeg].isTonic && progression[lastSeg - 1].isDominant && lastOk && penultOk;

  const segOf = (t: number): number => {
    let idx = 0;
    for (let i = 0; i < segs.length; i++) if (segs[i].start <= t + TOL) idx = i;
    return idx;
  };

  // ---- Voice leading ----
  const events = evs.map((e) => {
    const c = progression[segOf(e.start)];
    const [root, third, fifth] = chordPcs(c, parsed.tonic);
    return { melody: e.midi, root, third, fifth };
  });
  const partSpecs: VoicePart[] = slots.map((s, i) => ({ slot: s, range: rangeFor(i + 1) }));
  const voiced = voiceParts(events, partSpecs);

  const parts: HarmonyPart[] = [
    { role: "melody", label: labelOf(0), notes: notes.map((n, i) => ({ ...n, midi: melodyMidi[i] })) },
    ...voiced.pitches.map((line, k) => ({
      role: roles[k + 1],
      label: labelOf(k + 1),
      notes: notes.map((n, i) => ({ ...n, midi: line[i] })),
    })),
  ];

  const chords: ChordSegment[] = segs.map((seg, i) => {
    const c = progression[i];
    const pcs = chordPcs(c, parsed.tonic) as [number, number, number];
    const minor = (c.third - c.root + 12) % 12 === 3;
    return {
      startBeat: seg.start,
      endBeat: seg.end,
      startSec: t0 + seg.start * beatSec,
      endSec: t0 + seg.end * beatSec,
      measure: Math.floor((seg.start + TOL) / bar) + 1,
      beatInMeasure: Math.floor((((seg.start + TOL) % bar) / beatLen)) + 1,
      roman: c.roman,
      symbol: `${NAMES[pcs[0]]}${minor ? "m" : ""}`,
      rootPc: pcs[0],
      pcs,
    };
  });

  return {
    key: keyName,
    parts,
    chords,
    meter,
    authenticCadence,
    rangeFallbacks: voiced.rangeFallbacks,
    ranges: roles.map((_, i) => rangeFor(i)),
  };
}
