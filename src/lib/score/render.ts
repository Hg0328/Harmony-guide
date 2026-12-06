import type { HarmonyPart } from "@/lib/types";
import { METER_4_4, quantizeToMeasures, quartersPerMeasure, ticksPerMeasure, type ScoreEvent, type ScoreMeter } from "./quantize";
import type { Mode } from "@/lib/harmony/theory";
import { solfege } from "@/components/guide/solfege";
import { spellMidi, vexKeySignature } from "./spelling";

/** Korean-capable stack first (iOS/macOS, Android, Windows), then generic fallbacks. */
export const SCORE_FONT_FAMILY = '"Apple SD Gothic Neo", "Noto Sans KR", "Noto Sans CJK KR", "Malgun Gothic", "NanumGothic", sans-serif';

export const MEASURES_PER_ROW = 4;
export const MEASURE_W = 250;
const FIRST_EXTRA_W = 70; // clef + key signature
const TIME_SIG_W = 30;
const STAFF_H = 110;
const SYSTEM_GAP = 30;
const CHORD_Y_OFFSET = -6;
/** Space above the first system so its chord names are not cut off. */
const TOP_PAD = 16;
/** Height added to every drawn chunk of rows (bottom margin + TOP_PAD), for page-fit calculations. */
export const CHUNK_EXTRA_H = 20 + TOP_PAD;
/** A part whose median pitch is below this MIDI number (A#3) is written in bass clef; a layout choice. */
const BASS_CLEF_BELOW_MIDI = 58;

const DURATION: Record<number, string> = { 16: "w", 12: "hd", 8: "h", 6: "qd", 4: "q", 3: "8d", 2: "8", 1: "16" };

export interface ScoreChord {
  /** Quarter-note beats from the origin (0 = beat 1 of bar 1; may be fractional, e.g. 1.5 in 6/8). */
  beat: number;
  name: string;
}

export interface ScoreInput {
  parts: readonly HarmonyPart[];
  originSec: number;
  keyName: string | undefined;
  bpm: number;
  chords?: readonly ScoreChord[];
  /** Time signature (default 4/4). */
  meter?: ScoreMeter;
  /** When set, writes the movable-do syllable (도·레·미) under every sounding note. */
  solfege?: { tonicPc: number; mode: Mode };
}

export interface ScoreLayout {
  width: number;
  height: number;
  /** Height of one system (all parts for one row of measures). */
  systemH: number;
  rows: number;
}

/** A whole-measure rest as legal events (the 16-tick whole rest in 4/4, a dotted half in 3/4 and 6/8). */
function wholeRest(ticks: number): ScoreEvent[] {
  return [{ ticks, midi: null, tieNext: false }];
}

function isBassPart(part: HarmonyPart): boolean {
  if (part.role === "bass") return true;
  const midis = part.notes.map((n) => n.midi).sort((a, b) => a - b);
  return midis.length > 0 && midis[Math.floor(midis.length / 2)] < BASS_CLEF_BELOW_MIDI;
}

function prepare(input: ScoreInput) {
  const scored = input.parts.map((p) => ({
    bass: isBassPart(p),
    measures: quantizeToMeasures(p.notes, input.bpm, input.originSec, input.meter ?? METER_4_4),
  }));
  const measureCount = Math.max(0, ...scored.map((s) => s.measures.length));
  return { scored, measureCount };
}

/** Page geometry without drawing anything; null when there is nothing to write. */
export function scoreLayout(input: ScoreInput): ScoreLayout | null {
  const { scored, measureCount } = prepare(input);
  if (measureCount === 0) return null;
  const rows = Math.ceil(measureCount / MEASURES_PER_ROW);
  const systemH = scored.length * STAFF_H + SYSTEM_GAP;
  return {
    width: FIRST_EXTRA_W + MEASURES_PER_ROW * MEASURE_W + TIME_SIG_W + 20,
    height: rows * systemH + 20 + TOP_PAD,
    systemH,
    rows,
  };
}

/**
 * Draw rows [rowStart, rowEnd) of the score (all parts, stacked per system, 4 measures per row) with
 * VexFlow into an SVG host div or a canvas. Canvas output uses real text glyphs of the loaded music font,
 * which is what the PDF export needs (an SVG rasterised as an image loses web fonts).
 */
export async function drawScore(
  target: HTMLDivElement | HTMLCanvasElement,
  input: ScoreInput,
  [rowStart, rowEnd]: [number, number] | [] = [],
): Promise<ScoreLayout | null> {
  const VF = await import("vexflow");
  // The bundled music fonts finish loading asynchronously; a canvas drawn before that shows fallback glyphs ("*").
  if (typeof document !== "undefined" && document.fonts) {
    await Promise.all([document.fonts.load("20px Bravura"), document.fonts.load("12px Academico"), document.fonts.ready]);
  }
  const sig = vexKeySignature(input.keyName);
  const meter = input.meter ?? METER_4_4;
  const barQuarters = quartersPerMeasure(meter);
  const barTicks = ticksPerMeasure(meter);
  const { scored, measureCount } = prepare(input);
  const layout = scoreLayout(input);
  if (!layout) return null;
  const { rows, systemH, width } = layout;
  const from = rowStart ?? 0;
  const to = Math.min(rows, rowEnd ?? rows);

  const isCanvas = target instanceof HTMLCanvasElement;
  if (!isCanvas) target.innerHTML = "";
  const renderer = new VF.Renderer(target, isCanvas ? VF.Renderer.Backends.CANVAS : VF.Renderer.Backends.SVG);
  renderer.resize(width, (to - from) * systemH + 20 + TOP_PAD);
  const ctx = renderer.getContext();

  for (let r = from; r < to; r++) {
    scored.forEach((part, pi) => {
      const y = (r - from) * systemH + pi * STAFF_H + 10 + TOP_PAD;
      const clef = part.bass ? "bass" : "treble";
      const restKey = part.bass ? "d/3" : "b/4";
      let x = 10;
      const flat: Array<{ note: InstanceType<typeof VF.StaveNote>; tie: boolean }> = [];
      let tiedIn = false; // previous note was tied into the next one: that continuation gets no syllable
      const first = r * MEASURES_PER_ROW;
      for (let m = first; m < Math.min(measureCount, first + MEASURES_PER_ROW); m++) {
        const isFirst = m === first;
        const w = MEASURE_W + (isFirst ? FIRST_EXTRA_W : 0) + (m === 0 ? TIME_SIG_W : 0);
        const stave = new VF.Stave(x, y, w);
        if (isFirst) stave.addClef(clef).addKeySignature(sig);
        if (m === 0) stave.addTimeSignature(`${meter.numerator}/${meter.denominator}`);
        stave.setContext(ctx).draw();
        const events: ScoreEvent[] = part.measures[m]?.events ?? wholeRest(barTicks);
        const notes = events.map((e) => {
          const rest = e.midi === null;
          const key = rest ? restKey : spellMidi(e.midi as number, sig).key;
          const n = new VF.StaveNote({ keys: [key], duration: DURATION[e.ticks] + (rest ? "r" : ""), clef });
          if (input.solfege && !rest && !tiedIn) {
            const a = new VF.Annotation(solfege(e.midi as number, input.solfege.tonicPc, input.solfege.mode))
              .setFont(SCORE_FONT_FAMILY, 11)
              .setVerticalJustification(VF.Annotation.VerticalJustify.BOTTOM);
            n.addModifier(a, 0);
          }
          tiedIn = !rest && e.tieNext;
          flat.push({ note: n, tie: e.tieNext });
          return n;
        });
        const voice = new VF.Voice({ numBeats: meter.numerator, beatValue: meter.denominator }).setMode(VF.Voice.Mode.SOFT);
        voice.addTickables(notes);
        VF.Accidental.applyAccidentals([voice], sig);
        const beams = VF.Beam.generateBeams(notes, meter.denominator === 8 && meter.numerator % 3 === 0 ? { groups: [new VF.Fraction(3, 8)] } : undefined);
        new VF.Formatter().joinVoices([voice]).format([voice], w - (isFirst ? FIRST_EXTRA_W + 10 : 20) - (m === 0 ? TIME_SIG_W : 0));
        voice.draw(ctx, stave);
        beams.forEach((b) => b.setContext(ctx).draw());

        if (pi === 0 && input.chords) {
          const startX = stave.getNoteStartX();
          const span = stave.getNoteEndX() - startX;
          ctx.setFont(SCORE_FONT_FAMILY, 12, "bold");
          for (const c of input.chords) {
            if (Math.floor((c.beat + 1e-6) / barQuarters) !== m) continue;
            ctx.fillText(c.name, startX + (((c.beat + 1e-6) % barQuarters) / barQuarters) * span, y + CHORD_Y_OFFSET);
          }
        }
        x += w;
      }
      flat.forEach((f, i) => {
        const next = flat[i + 1];
        if (f.tie && next) {
          new VF.StaveTie({ firstNote: f.note, lastNote: next.note, firstIndexes: [0], lastIndexes: [0] })
            .setContext(ctx)
            .draw();
        }
      });
    });
  }
  return layout;
}
