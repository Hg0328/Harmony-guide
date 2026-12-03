"use client";

import { useId, useMemo, useState } from "react";
import { harmonize } from "@/lib/harmony";
import type { HarmonyPart, HarmonyResult, Melody, ThreeVoicePreset } from "@/lib/types";
import { PART_COLORS, PianoRoll } from "./PianoRoll";
import { partGain, type MixState } from "./playerMath";
import { usePlayer } from "./usePlayer";

interface Props {
  melody: Melody;
  singers: number;
  preset: ThreeVoicePreset;
  ranges: Array<[number, number] | null>;
  onBack: () => void;
}

type Computed =
  | { kind: "ok"; result: HarmonyResult }
  | { kind: "unavailable"; parts: HarmonyPart[] }
  | { kind: "error"; message: string; parts: HarmonyPart[] };

function melodyOnly(melody: Melody): HarmonyPart[] {
  return [{ role: "melody", label: "Singer 1 – melody", notes: melody.notes }];
}

function compute(melody: Melody, singers: number, preset: ThreeVoicePreset, ranges: Props["ranges"]): Computed {
  try {
    const result = harmonize({
      melody,
      singers,
      ranges: ranges.some((r) => r !== null) ? ranges : undefined,
      threeVoicePreset: singers === 3 ? preset : undefined,
    });
    return { kind: "ok", result };
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    if (message.toLowerCase().includes("not implemented")) {
      return { kind: "unavailable", parts: melodyOnly(melody) };
    }
    return { kind: "error", message, parts: melodyOnly(melody) };
  }
}

export function GuideView({ melody, singers, preset, ranges, onBack }: Props) {
  const computed = useMemo(() => compute(melody, singers, preset, ranges), [melody, singers, preset, ranges]);
  const parts = computed.kind === "ok" ? computed.result.parts : computed.parts;

  const [tempo, setTempo] = useState(1);
  const [muted, setMuted] = useState<ReadonlySet<number>>(new Set());
  const [solo, setSolo] = useState<ReadonlySet<number>>(new Set());
  const [practice, setPractice] = useState(false);
  const [mine, setMine] = useState(0);
  const mix: MixState = useMemo(() => ({ muted, solo, practice, mine }), [muted, solo, practice, mine]);
  const player = usePlayer(parts, mix, tempo);
  const uid = useId();

  const silent = useMemo(() => {
    const s = new Set<number>();
    parts.forEach((_, i) => {
      if (partGain(i, mix) === 0) s.add(i);
    });
    return s;
  }, [parts, mix]);

  const toggle = (set: ReadonlySet<number>, setter: (s: ReadonlySet<number>) => void, i: number) => {
    const next = new Set(set);
    if (next.has(i)) next.delete(i);
    else next.add(i);
    setter(next);
  };

  const btn =
    "min-h-11 rounded-md border border-zinc-400 px-3 text-sm font-medium hover:bg-zinc-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:border-zinc-600 dark:hover:bg-zinc-800 aria-pressed:bg-zinc-900 aria-pressed:text-white dark:aria-pressed:bg-zinc-100 dark:aria-pressed:text-zinc-900";
  const bpm = melody.bpm ? Math.round(melody.bpm * tempo) : null;

  return (
    <section aria-labelledby={`${uid}-h`} className="flex flex-col gap-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id={`${uid}-h`} className="text-xl font-semibold">
          {melody.title}
        </h2>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          {melody.key ?? "Key: unknown"} · {singers} singers
          {singers === 3 ? ` · preset: ${preset}` : ""}
        </p>
      </div>

      {computed.kind === "ok" && (
        <p className="text-sm text-zinc-600 dark:text-zinc-400">Detected key: {computed.result.key}</p>
      )}
      {computed.kind === "unavailable" && (
        <p role="status" data-testid="harmony-unavailable" className="rounded-md border border-amber-600 bg-amber-50 p-3 text-sm text-amber-950 dark:bg-amber-950 dark:text-amber-100">
          The harmony engine is not available in this build yet, so only the melody line is shown and played. Harmony
          parts for {singers} singers will appear here once the engine is connected.
        </p>
      )}
      {computed.kind === "error" && (
        <p role="alert" className="rounded-md border border-red-700 bg-red-50 p-3 text-sm text-red-900 dark:bg-red-950 dark:text-red-100">
          Harmony generation failed: {computed.message}. Showing the melody line only.
        </p>
      )}

      <PianoRoll
        parts={parts}
        duration={player.duration}
        position={player.position}
        playing={player.playing}
        highlight={practice ? mine : null}
        silent={silent}
        title={melody.title}
      />

      <div className="flex flex-wrap items-center gap-3" role="group" aria-label="Transport">
        {player.playing ? (
          <button type="button" className={btn} onClick={player.stop}>
            Stop
          </button>
        ) : (
          <button type="button" className={btn} onClick={player.play}>
            Play
          </button>
        )}
        <label className="flex items-center gap-2 text-sm">
          Tempo
          <input
            type="range"
            min={0.5}
            max={1.5}
            step={0.05}
            value={tempo}
            onChange={(e) => setTempo(Number(e.target.value))}
            aria-valuetext={`${Math.round(tempo * 100)} percent${bpm ? `, ${bpm} bpm` : ""}`}
            className="h-11 w-40"
          />
          <span className="w-28 tabular-nums" aria-hidden="true">
            {Math.round(tempo * 100)}%{bpm ? ` (${bpm} bpm)` : ""}
          </span>
        </label>
        <label className="flex items-center gap-2 text-sm">
          Position
          <input
            type="range"
            min={0}
            max={Math.max(0.01, player.duration)}
            step={0.05}
            value={player.position}
            onChange={(e) => player.seek(Number(e.target.value))}
            aria-valuetext={`${player.position.toFixed(1)} of ${player.duration.toFixed(1)} seconds`}
            className="h-11 w-40"
          />
        </label>
      </div>

      <ul className="flex flex-col gap-2" aria-label="Parts">
        {parts.map((part, i) => (
          <li key={`${part.role}-${i}`} className="flex flex-wrap items-center gap-2">
            <span
              aria-hidden="true"
              className="inline-block h-4 w-4 rounded-sm"
              style={{ background: PART_COLORS[i % PART_COLORS.length] }}
            />
            <span className="min-w-40 flex-1 text-sm font-medium">{part.label}</span>
            <button
              type="button"
              className={btn}
              aria-pressed={muted.has(i)}
              aria-label={`Mute ${part.label}`}
              onClick={() => toggle(muted, setMuted, i)}
            >
              Mute
            </button>
            <button
              type="button"
              className={btn}
              aria-pressed={solo.has(i)}
              aria-label={`Solo ${part.label}`}
              onClick={() => toggle(solo, setSolo, i)}
            >
              Solo
            </button>
          </li>
        ))}
      </ul>

      <fieldset className="flex flex-wrap items-center gap-3 rounded-md border border-zinc-300 p-3 dark:border-zinc-700">
        <legend className="px-1 text-sm font-medium">Practice my part</legend>
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={practice}
            onChange={(e) => setPractice(e.target.checked)}
            className="h-5 w-5"
          />
          Lower the other parts
        </label>
        <label className="flex items-center gap-2 text-sm">
          My part
          <select
            value={mine}
            onChange={(e) => setMine(Number(e.target.value))}
            className="min-h-11 rounded-md border border-zinc-400 bg-transparent px-2 dark:border-zinc-600"
          >
            {parts.map((p, i) => (
              <option key={i} value={i} className="text-black">
                {p.label}
              </option>
            ))}
          </select>
        </label>
      </fieldset>

      <div>
        <button type="button" className={btn} onClick={onBack}>
          Back to settings
        </button>
      </div>
    </section>
  );
}
