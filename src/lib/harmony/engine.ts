import type { HarmonyPart, Note, ThreeVoicePreset, VoiceRole } from "@/lib/types";
import { CHORD_SETS, chooseProgression, chordPcs, type ChordDef, type SegmentInfo } from "./chords";
import { cleanMelody, type Adjustment } from "./clean";
import { spellMidi, vexKeySignature } from "@/lib/score/spelling";
import { SCALES, detectKey, formatKey, parseKey, type ParsedKey } from "./theory";
import { voiceParts, type Slot, type VoicePart } from "./voicing";

export interface Meter {
  numerator: number;
  denominator: number;
}

export type Range = readonly [number, number];

export type VoiceType = "soprano" | "alto" | "tenor" | "bass";

/** Default ranges by voice type. */
export const VOICE_TYPE_RANGES: Record<VoiceType, Range> = {
  soprano: [60, 81], // C4–A5
  alto: [55, 74], // G3–D5
  tenor: [48, 67], // C3–G4
  bass: [40, 60], // E2–C4
};

/** Default ranges by vertical position (top to bottom), used when nothing is known about the singers. */
export const DEFAULT_RANGES: readonly Range[] = [
  VOICE_TYPE_RANGES.soprano,
  VOICE_TYPE_RANGES.alto,
  VOICE_TYPE_RANGES.tenor,
  VOICE_TYPE_RANGES.bass,
];

export type Layout = "below" | "around" | "above";
export type RangeSource = "user" | "voice-type" | "position-default";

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
  /** Layout preference ("around" puts singer 2 above the melody). May be adjusted when ranges make it impossible. */
  preset?: ThreeVoicePreset;
  /** Voice type per singer (index 0 = melody singer). Used for default ranges when no range is given. */
  voiceTypes?: ReadonlyArray<VoiceType | null | undefined>;
  /** Semitones to transpose the melody before harmonizing (the user's choice from \`lead.suggestions\`). */
  transpose?: number;
}

export interface Flag {
  kind: "order-relaxed" | "out-of-range";
  firstEvent: number;
  lastEvent: number;
  startSec: number;
  endSec: number;
}

export interface TransposeSuggestion {
  semitones: number;
  key: string;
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
  /** Range used per singer (index 0 = melody singer). */
  ranges: Range[];
  /** Where each singer's range came from. "position-default" means no range or voice type was known. */
  rangeSources: RangeSource[];
  /** Layout requested and layout used (adjusted when the requested one cannot fit the ranges). */
  layout: { requested: Layout; used: Layout; adjusted: boolean };
  /** Whether the melody fits singer 1's range, and key changes that would make it fit. The melody is never octave-shifted. */
  lead: { fits: boolean; outOfRangeCount: number; suggestions: TransposeSuggestion[] };
  /** Pre-processing summary; `adjustments` lists the cleaned notes that were changed. */
  cleaned: { snapped: number; merged: number; adjustments: Adjustment[] };
  /** Seconds per quarter-note beat and the time of the first note (beat 0). */
  beatSec: number;
  originSec: number;
  /** Spans where the harmony may be inaccurate (ordering relaxed or a part outside its range). */
  flags: Flag[];
  /** Leaps of a 6th that close an octave-wide gap under the melody (allowed exception). */
  leapRelaxations: number;
  /** Transposition that was applied (0 = none). */
  transposed: number;
}

const TOL = 0.2;
/** Root name spelled in the key (so A major shows C#m, not Dbm). */
function chordLetter(pc: number, keySig: string): string {
  const l = spellMidi(48 + pc, keySig).key.split("/")[0];
  return l[0].toUpperCase() + l.slice(1);
}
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

const SLOT_ROLE: Record<Slot, VoiceRole> = {
  "near-above": "third-above",
  "far-above": "fifth-above",
  "near-below": "third-below",
  "far-below": "fifth-below",
  bass: "bass",
};
const SLOT_TEXT: Record<Slot, string> = {
  "near-above": "3rd above",
  "far-above": "5th above",
  "near-below": "3rd below",
  "far-below": "5th below",
  bass: "Bass",
};

function slotsFor(singers: number, layout: Layout): Slot[] {
  const out: Slot[] =
    singers === 2
      ? layout === "below"
        ? ["near-below"]
        : ["near-above"]
      : layout === "below"
        ? ["near-below", "far-below"]
        : layout === "around"
          ? ["near-above", "near-below"]
          : ["near-above", "far-above"];
  if (singers === 4) out.push("bass");
  return out;
}

const LAYOUT_ORDER: Record<Layout, Layout[]> = {
  below: ["below", "around", "above"],
  around: ["around", "above", "below"],
  above: ["above", "around", "below"],
};

/** Key changes (semitones, nearest first) that put the whole melody inside the range. */
function transposeSuggestions(midis: readonly number[], range: Range, key: ParsedKey): TransposeSuggestion[] {
  const out: TransposeSuggestion[] = [];
  const shifts = [1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6, -6, 7, -7, 12, -12];
  for (const d of shifts) {
    if (midis.every((m) => m + d >= range[0] && m + d <= range[1])) {
      out.push({ semitones: d, key: formatKey({ tonic: (((key.tonic + d) % 12) + 12) % 12, mode: key.mode }) });
    }
    if (out.length === 4) break;
  }
  return out;
}

function toFlags(events: readonly number[], kind: Flag["kind"], evs: readonly Note[]): Flag[] {
  const flags: Flag[] = [];
  for (const e of events) {
    const last = flags[flags.length - 1];
    if (last && last.kind === kind && e === last.lastEvent + 1) {
      last.lastEvent = e;
      last.endSec = evs[e].startSec + evs[e].durationSec;
    } else {
      flags.push({ kind, firstEvent: e, lastEvent: e, startSec: evs[e].startSec, endSec: evs[e].startSec + evs[e].durationSec });
    }
  }
  return flags;
}

/**
 * Chord-based harmonizer. Pure and deterministic.
 * 0. Pre-process the melody (round, snap to the key, absorb very short notes). The lead is never octave-shifted.
 * 1. Segment the melody into chord slots and pick I/ii/IV/V/vi per slot with a Viterbi search (cadence V->I).
 * 2. Pick every harmony part's chord tones with a joint Viterbi search over voice-leading costs.
 *    If the requested layout cannot fit the singers' ranges, the next layout that can is used and reported.
 */
export function generateHarmony(input: HarmonizeInput): HarmonizeOutput {
  const { singers } = input;
  if (!Number.isInteger(singers) || singers < 2 || singers > 4) {
    throw new RangeError(`singers must be an integer in 2..4, got ${singers}`);
  }
  const transposed = Math.round(input.transpose ?? 0);
  const shiftedInput: Note[] = input.notes.map((n) => ({ ...n, midi: n.midi + transposed }));
  const declared = parseKey(input.key);
  let parsed: ParsedKey;
  let keyName: string;
  if (declared) {
    parsed = { tonic: (((declared.tonic + transposed) % 12) + 12) % 12, mode: declared.mode };
    keyName = transposed === 0 ? (input.key as string) : formatKey(parsed);
  } else {
    const rounded = shiftedInput.map((n) => ({ ...n, midi: Math.round(n.midi) }));
    const last = rounded.length ? rounded[rounded.length - 1].midi : undefined;
    parsed = detectKey(rounded, last === undefined ? undefined : ((last % 12) + 12) % 12);
    keyName = formatKey(parsed);
  }
  const cleaned = cleanMelody(shiftedInput, parsed);
  const notes = cleaned.notes;
  const requested: Layout = input.preset ?? "below";

  const solveLayout = (layout: Layout) => {
    const slots = slotsFor(singers, layout);
    const aboveFar = slots.filter((s) => s === "far-above").length;
    const aboveNear = slots.filter((s) => s === "near-above").length;
    // Vertical position of every singer, top = 0 (far-above, near-above, melody, then below parts in order).
    const vertical: number[] = [aboveFar + aboveNear];
    let belowSeen = 0;
    slots.forEach((s) => {
      if (s === "far-above") vertical.push(0);
      else if (s === "near-above") vertical.push(aboveFar);
      else vertical.push(aboveFar + aboveNear + 1 + belowSeen++);
    });
    const ranges: Range[] = [];
    const sources: RangeSource[] = [];
    for (let i = 0; i < slots.length + 1; i++) {
      const user = input.ranges?.[i];
      const vt = input.voiceTypes?.[i];
      if (user) {
        ranges.push(user);
        sources.push("user");
      } else if (vt) {
        ranges.push(VOICE_TYPE_RANGES[vt]);
        sources.push("voice-type");
      } else {
        ranges.push(DEFAULT_RANGES[Math.min(vertical[i], 3)]);
        sources.push("position-default");
      }
    }
    return { layout, slots, ranges, sources };
  };
  const setup0 = solveLayout(requested);
  const labelFor = (slots: Slot[], i: number): string =>
    i === 0 ? "Singer 1 – Melody" : `Singer ${i + 1} – ${SLOT_TEXT[slots[i - 1]]}`;

  if (notes.length === 0) {
    const meter = input.meter ?? METER_CANDIDATES[0];
    return {
      key: keyName,
      parts: [
        { role: "melody", label: labelFor(setup0.slots, 0), notes: [] },
        ...setup0.slots.map((s, i) => ({ role: SLOT_ROLE[s], label: labelFor(setup0.slots, i + 1), notes: [] })),
      ],
      chords: [],
      meter,
      authenticCadence: false,
      rangeFallbacks: 0,
      ranges: setup0.ranges,
      rangeSources: setup0.sources,
      layout: { requested, used: requested, adjusted: false },
      lead: { fits: true, outOfRangeCount: 0, suggestions: [] },
      cleaned: { snapped: cleaned.snapped, merged: cleaned.merged, adjustments: cleaned.adjustments },
      flags: [],
      leapRelaxations: 0,
      transposed,
      beatSec: input.bpm && input.bpm > 0 ? 60 / input.bpm : 0.5,
      originSec: 0,
    };
  }

  const melodyMidi = notes.map((n) => n.midi);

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
  const scalePcs = [...new Set((SCALES[parsed.mode] as readonly number[]).map((x) => (x + parsed.tonic) % 12))];
  if (parsed.mode === "minor") scalePcs.push((parsed.tonic + 11) % 12);
  const events = evs.map((e) => {
    const c = progression[segOf(e.start)];
    const [root, third, fifth] = chordPcs(c, parsed.tonic);
    const strong = Math.abs(e.start / slot - Math.round(e.start / slot)) * slot < TOL || segs.some((sg) => Math.abs(sg.start - e.start) < TOL);
    return { melody: e.midi, root, third, fifth, strong, scale: scalePcs };
  });
  const trial = (layout: Layout) => {
    const setup = solveLayout(layout);
    const specs: VoicePart[] = setup.slots.map((sl, i) => ({ slot: sl, range: setup.ranges[i + 1] }));
    const voiced = voiceParts(events, specs);
    return { setup, voiced, problems: voiced.relaxedEvents.length + voiced.rangeFallbacks };
  };
  let chosen = trial(requested);
  if (chosen.problems > 0) {
    let best = chosen;
    for (const layout of LAYOUT_ORDER[requested].slice(1)) {
      const t = trial(layout);
      if (t.problems < best.problems) best = t;
      if (t.problems === 0) break;
    }
    chosen = best;
  }
  const { setup, voiced } = chosen;

  const parts: HarmonyPart[] = [
    { role: "melody", label: labelFor(setup.slots, 0), notes: notes.map((n) => ({ ...n })) },
    ...voiced.pitches.map((line, k) => ({
      role: SLOT_ROLE[setup.slots[k]],
      label: labelFor(setup.slots, k + 1),
      notes: notes.map((n, i) => ({ ...n, midi: line[i] })),
    })),
  ];

  const keySig = vexKeySignature(keyName);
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
      symbol: `${chordLetter(pcs[0], keySig)}${minor ? "m" : ""}`,
      rootPc: pcs[0],
      pcs,
    };
  });

  const leadRange = setup.ranges[0];
  const outOfRangeCount = melodyMidi.filter((m) => m < leadRange[0] || m > leadRange[1]).length;
  const flags = [
    ...toFlags(voiced.relaxedEvents, "order-relaxed", notes),
    ...toFlags(voiced.rangeEvents, "out-of-range", notes),
  ].sort((a, b) => a.firstEvent - b.firstEvent);

  return {
    key: keyName,
    parts,
    chords,
    meter,
    authenticCadence,
    rangeFallbacks: voiced.rangeFallbacks,
    ranges: setup.ranges,
    rangeSources: setup.sources,
    layout: { requested, used: setup.layout, adjusted: setup.layout !== requested },
    lead: {
      fits: outOfRangeCount === 0,
      outOfRangeCount,
      suggestions: outOfRangeCount === 0 ? [] : transposeSuggestions(melodyMidi, leadRange, parsed),
    },
    cleaned: { snapped: cleaned.snapped, merged: cleaned.merged, adjustments: cleaned.adjustments },
    flags,
    leapRelaxations: voiced.leapRelaxations,
    transposed,
    beatSec,
    originSec: t0,
  };
}
