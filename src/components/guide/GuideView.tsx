"use client";

import { useId, useMemo, useState } from "react";
import { harmonize } from "@/lib/harmony";
import type { HarmonyPart, HarmonyResult, Melody, ThreeVoicePreset } from "@/lib/types";
import { PART_COLORS, PianoRoll } from "./PianoRoll";
import { partGain, type MixState } from "./playerMath";
import { usePlayer, type Timbre } from "./usePlayer";
import { ScoreView } from "./ScoreView";
import { applyLyricsToParts, splitLyrics } from "./voice";

interface Props {
  melody: Melody;
  singers: number;
  preset: ThreeVoicePreset;
  ranges: Array<[number, number] | null>;
  /** Uploaded original audio, played behind the parts when present. */
  backingFile?: Blob | null;
  onBack: () => void;
}

type Computed =
  | { kind: "ok"; result: HarmonyResult }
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
    return { kind: "error", message, parts: melodyOnly(melody) };
  }
}

export function GuideView({ melody, singers, preset, ranges, backingFile = null, onBack }: Props) {
  const computed = useMemo(() => compute(melody, singers, preset, ranges), [melody, singers, preset, ranges]);
  const baseParts = computed.kind === "ok" ? computed.result.parts : computed.parts;
  const [lyricsText, setLyricsText] = useState("");
  const [timbre, setTimbre] = useState<Timbre>("piano");
  const [showScore, setShowScore] = useState(false);
  const [scoreBpm, setScoreBpm] = useState(() => Math.round(melody.bpm ?? 100));
  const syllables = useMemo(() => splitLyrics(lyricsText), [lyricsText]);
  const parts = useMemo(() => applyLyricsToParts(baseParts, melody, syllables), [baseParts, melody, syllables]);

  const [tempo, setTempo] = useState(1);
  const [muted, setMuted] = useState<ReadonlySet<number>>(new Set());
  const [solo, setSolo] = useState<ReadonlySet<number>>(new Set());
  const [practice, setPractice] = useState(false);
  const [mine, setMine] = useState(0);
  const mix: MixState = useMemo(() => ({ muted, solo, practice, mine }), [muted, solo, practice, mine]);
  const [backingOn, setBackingOn] = useState(true);
  const [backingVol, setBackingVol] = useState(0.8);
  const backing = useMemo(
    () => (backingFile && backingOn && tempo === 1 ? { file: backingFile, volume: backingVol } : null),
    [backingFile, backingOn, backingVol, tempo],
  );
  // Keep the file decoded even while the toggle is off or the tempo is changed.
  const player = usePlayer(parts, mix, tempo, backing ?? (backingFile ? { file: backingFile, volume: 0 } : null), timbre);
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

      {backingFile && (
        <fieldset className="flex flex-wrap items-center gap-3 rounded-md border border-zinc-300 p-3 dark:border-zinc-700" data-testid="backing">
          <legend className="px-1 text-sm font-medium">Original audio</legend>
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input type="checkbox" checked={backingOn} onChange={(e) => setBackingOn(e.target.checked)} className="h-5 w-5" />
            Play the uploaded song behind the parts
          </label>
          <label className="flex items-center gap-2 text-sm">
            Volume
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={backingVol}
              onChange={(e) => setBackingVol(Number(e.target.value))}
              aria-valuetext={`${Math.round(backingVol * 100)} percent`}
              className="h-11 w-32"
            />
          </label>
          {tempo !== 1 && (
            <p className="text-sm text-zinc-600 dark:text-zinc-400">Original audio plays only at 100% tempo.</p>
          )}
          {player.backingError && (
            <p role="alert" className="text-sm text-red-800 dark:text-red-200">
              Could not decode the original audio: {player.backingError}
            </p>
          )}
        </fieldset>
      )}

      <section className="flex flex-col gap-3" aria-labelledby={`${uid}-score`} data-testid="score-section">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 id={`${uid}-score`} className="text-lg font-semibold">
            Sheet music
          </h3>
          <button
            type="button"
            className={btn}
            aria-expanded={showScore}
            aria-controls={`${uid}-score-body`}
            onClick={() => setShowScore((v) => !v)}
            data-testid="score-toggle"
          >
            {showScore ? "Hide sheet music" : "Show sheet music"}
          </button>
        </div>
        {showScore && (
          <div id={`${uid}-score-body`} className="flex flex-col gap-3">
            <label className="flex items-center gap-2 text-sm">
              Notation tempo (♩ =)
              <input
                type="number"
                min={30}
                max={240}
                value={scoreBpm}
                onChange={(e) => setScoreBpm(Math.min(240, Math.max(30, Math.round(Number(e.target.value)) || 100)))}
                className="min-h-11 w-24 rounded-md border border-zinc-400 bg-transparent px-2 dark:border-zinc-600"
                data-testid="score-bpm"
              />
            </label>
            <p className="text-sm text-zinc-600 dark:text-zinc-400">
              Notes are rounded to a sixteenth-note grid in 4/4 using this tempo; for uploaded songs the tempo is an
              estimate, so adjust it until the rhythm looks right.
            </p>
            <ScoreView parts={parts} melody={melody} keyName={computed.kind === "ok" ? computed.result.key : melody.key} bpm={scoreBpm} title={melody.title} />
          </div>
        )}
      </section>

      <fieldset className="flex flex-col gap-3 rounded-md border border-zinc-300 p-3 dark:border-zinc-700" data-testid="voice-options">
        <legend className="px-1 text-sm font-medium">Sound and lyrics</legend>
        <label className="flex items-center gap-2 text-sm">
          Sound
          <select
            value={timbre}
            onChange={(e) => setTimbre(e.target.value as Timbre)}
            className="min-h-11 rounded-md border border-zinc-400 bg-transparent px-2 dark:border-zinc-600"
            data-testid="timbre"
          >
            <option value="piano" className="text-black">
              Piano
            </option>
            <option value="guitar" className="text-black">
              Guitar
            </option>
            <option value="voice" className="text-black">
              Voice (sung vowels)
            </option>
            <option value="tone" className="text-black">
              Tone (plain synth)
            </option>
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Lyrics (optional) – one syllable per melody note, in order
          <textarea
            value={lyricsText}
            onChange={(e) => setLyricsText(e.target.value)}
            rows={3}
            placeholder="반짝 반짝 작은 별 / Twin-kle twin-kle lit-tle star"
            className="rounded-md border border-zinc-400 bg-transparent p-2 dark:border-zinc-600"
            data-testid="lyrics"
          />
        </label>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          The voice sings the vowel of each syllable (a, e, i, o, u); consonants are not pronounced.
          {syllables.length > 0 && ` ${syllables.length} syllables for ${melody.notes.length} notes.`}
        </p>
      </fieldset>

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
