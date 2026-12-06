"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { HarmonyPart, Melody } from "@/lib/types";
import { quantizeToMeasures, type ScoreEvent } from "@/lib/score/quantize";
import { spellMidi, vexKeySignature } from "@/lib/score/spelling";

/** A part whose median pitch is below this MIDI number (A#3) is written in bass clef; a layout choice. */
const BASS_CLEF_BELOW_MIDI = 58;
const MAX_MEASURES_PER_ROW = 4;
const MEASURE_W = 250;
const FIRST_EXTRA_W = 70; // clef + key signature
const TIME_SIG_W = 30;
const STAFF_H = 110;
const SYSTEM_GAP = 30;

const DURATION: Record<number, string> = { 16: "w", 12: "hd", 8: "h", 6: "qd", 4: "q", 3: "8d", 2: "8", 1: "16" };

interface Props {
  parts: readonly HarmonyPart[];
  melody: Melody;
  keyName: string | undefined;
  bpm: number;
  title: string;
}

function isBassPart(part: HarmonyPart): boolean {
  if (part.role === "bass") return true;
  const midis = part.notes.map((n) => n.midi).sort((a, b) => a - b);
  return midis.length > 0 && midis[Math.floor(midis.length / 2)] < BASS_CLEF_BELOW_MIDI;
}

/** Sheet music for all parts (one staff each, stacked per system), drawn with VexFlow. */
export function ScoreView({ parts, melody, keyName, bpm, title }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string | null>(null);
  const sig = vexKeySignature(keyName);
  const [containerW, setContainerW] = useState(0);
  // Fit as many measures per row as the container allows (1..4) so narrow screens do not scroll sideways.
  const fits = Math.floor((containerW - FIRST_EXTRA_W - TIME_SIG_W - 40) / MEASURE_W);
  // On very narrow screens one measure per row is squeezed to fit instead of scrolling sideways.
  const measureW = fits >= 1 ? MEASURE_W : Math.max(150, containerW - FIRST_EXTRA_W - TIME_SIG_W - 40);
  const perRow = Math.max(
    1,
    Math.min(MAX_MEASURES_PER_ROW, Math.floor((containerW - FIRST_EXTRA_W - TIME_SIG_W - 40) / MEASURE_W)),
  );

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    // Measure the parent: the host shrinks to its drawing, which would feed back into the layout.
    const update = () => setContainerW((el.parentElement ?? el).clientWidth - 18);
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);

  const origin = melody.notes.length > 0 ? Math.min(...melody.notes.map((n) => n.startSec)) : 0;
  const scored = useMemo(
    () =>
      parts.map((p) => ({
        label: p.label,
        bass: isBassPart(p),
        measures: quantizeToMeasures(p.notes, bpm, origin),
      })),
    [parts, bpm, origin],
  );

  useEffect(() => {
    let cancelled = false;
    const el = host.current;
    if (!el) return;
    (async () => {
      try {
        const VF = await import("vexflow");
        if (cancelled) return;
        el.innerHTML = "";
        if (containerW === 0) return; // wait for the first width measurement
        const measureCount = Math.max(0, ...scored.map((s) => s.measures.length));
        if (measureCount === 0) return;
        const rows = Math.ceil(measureCount / perRow);
        const rowW = (n: number) => FIRST_EXTRA_W + n * measureW;
        const width = rowW(Math.min(perRow, measureCount)) + TIME_SIG_W + 20;
        const systemH = scored.length * STAFF_H + SYSTEM_GAP;
        const renderer = new VF.Renderer(el, VF.Renderer.Backends.SVG);
        renderer.resize(width, rows * systemH + 20);
        // VexFlow sizes the host div to the drawing; keep it as wide as its parent and let it scroll.
        el.style.width = "100%";
        el.style.maxWidth = "100%";
        const ctx = renderer.getContext();

        for (let r = 0; r < rows; r++) {
          scored.forEach((part, pi) => {
            const y = r * systemH + pi * STAFF_H + 10;
            const clef = part.bass ? "bass" : "treble";
            const restKey = part.bass ? "d/3" : "b/4";
            let x = 10;
            const flat: Array<{ note: InstanceType<typeof VF.StaveNote>; tie: boolean }> = [];
            const first = r * perRow;
            for (let m = first; m < Math.min(measureCount, first + perRow); m++) {
              const isFirst = m === first;
              const w = measureW + (isFirst ? FIRST_EXTRA_W : 0) + (m === 0 ? TIME_SIG_W : 0);
              const stave = new VF.Stave(x, y, w);
              if (isFirst) stave.addClef(clef).addKeySignature(sig);
              if (m === 0) stave.addTimeSignature("4/4");
              stave.setContext(ctx).draw();
              const events: ScoreEvent[] = part.measures[m]?.events ?? [{ ticks: 16, midi: null, tieNext: false }];
              const notes = events.map((e) => {
                const rest = e.midi === null;
                const key = rest ? restKey : spellMidi(e.midi as number, sig).key;
                const n = new VF.StaveNote({
                  keys: [key],
                  duration: DURATION[e.ticks] + (rest ? "r" : ""),
                  clef,
                });
                flat.push({ note: n, tie: e.tieNext });
                return n;
              });
              const voice = new VF.Voice({ numBeats: 4, beatValue: 4 }).setMode(VF.Voice.Mode.SOFT);
              voice.addTickables(notes);
              VF.Accidental.applyAccidentals([voice], sig);
              const beams = VF.Beam.generateBeams(notes);
              new VF.Formatter().joinVoices([voice]).format([voice], w - (isFirst ? FIRST_EXTRA_W + 10 : 20) - (m === 0 ? TIME_SIG_W : 0));
              voice.draw(ctx, stave);
              beams.forEach((b) => b.setContext(ctx).draw());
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
        setError(null);
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [scored, sig, perRow, containerW, measureW]);

  return (
    <section aria-label={`Sheet music for ${title}`} className="flex flex-col gap-2" data-testid="score">
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        {keyName ?? "Key unknown"} · 4/4 · ♩ = {bpm} · {scored.map((s) => s.label).join(" / ")}
      </p>
      {error && (
        <p role="alert" className="text-sm text-red-800 dark:text-red-200">
          Could not draw the score: {error}
        </p>
      )}
      <div ref={host} className="w-full min-w-0 overflow-x-auto rounded-lg border border-zinc-300 bg-white p-2 text-black" />
    </section>
  );
}
