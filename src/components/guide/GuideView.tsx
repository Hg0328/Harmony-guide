"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { harmonize } from "@/lib/harmony";
import type { HarmonyRequest, HarmonyResult, Melody } from "@/lib/types";
import { partColor } from "./colors";
import { formatTime } from "./layout";
import { computePartGains, totalDuration, type PracticeMode } from "./mix";
import { PianoRoll } from "./PianoRoll";
import { GuidePlayer } from "./player";

interface GuideViewProps {
  melody: Melody;
  singers: number;
  ranges?: HarmonyRequest["ranges"];
}

type Harmonized = { ok: true; result: HarmonyResult } | { ok: false; message: string };

export function GuideView({ melody, singers, ranges }: GuideViewProps) {
  const harmonized = useMemo<Harmonized>(() => {
    try {
      return { ok: true, result: harmonize({ melody, singers, ranges }) };
    } catch (err) {
      return { ok: false, message: err instanceof Error ? err.message : String(err) };
    }
  }, [melody, singers, ranges]);

  if (!harmonized.ok) {
    return (
      <div role="alert" className="rounded-lg border border-danger/40 bg-danger/5 p-4 text-danger">
        <p className="font-medium">Could not build harmony parts for this melody.</p>
        <p className="mt-1 text-sm">{harmonized.message}</p>
      </div>
    );
  }

  return <GuidePlayerView melody={melody} singers={singers} result={harmonized.result} />;
}

function GuidePlayerView({ melody, singers, result }: { melody: Melody; singers: number; result: HarmonyResult }) {
  const parts = result.parts;
  const duration = useMemo(() => totalDuration(parts.map((p) => p.notes)), [parts]);

  const [playing, setPlaying] = useState(false);
  const [position, setPosition] = useState(0);
  const [rate, setRate] = useState(1);
  const [muted, setMuted] = useState<boolean[]>(() => parts.map(() => false));
  const [soloed, setSoloed] = useState<boolean[]>(() => parts.map(() => false));
  const [practicePart, setPracticePart] = useState<number | null>(null);
  const [practiceMode, setPracticeMode] = useState<PracticeMode>("emphasize");

  const gains = useMemo(
    () => computePartGains(parts.length, { muted, soloed, practicePart, practiceMode }),
    [parts.length, muted, soloed, practicePart, practiceMode],
  );

  const playerRef = useRef<GuidePlayer | null>(null);
  const gainsRef = useRef(gains);
  const rateRef = useRef(rate);

  // One player per set of parts.
  useEffect(() => {
    const player = new GuidePlayer(parts.map((p) => p.notes));
    player.setGains(gainsRef.current);
    player.setRate(rateRef.current);
    player.onEnded = () => {
      setPlaying(false);
      setPosition(0);
    };
    playerRef.current = player;
    return () => {
      player.dispose();
      playerRef.current = null;
    };
  }, [parts]);

  useEffect(() => {
    gainsRef.current = gains;
    playerRef.current?.setGains(gains);
  }, [gains]);

  useEffect(() => {
    rateRef.current = rate;
    playerRef.current?.setRate(rate);
  }, [rate]);

  // Drive the playhead from the audio clock while playing.
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    const loop = () => {
      const p = playerRef.current;
      if (p) setPosition(p.position());
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [playing]);

  const togglePlay = async () => {
    const p = playerRef.current;
    if (!p) return;
    if (p.isPlaying) {
      p.pause();
      setPosition(p.position());
      setPlaying(false);
    } else {
      await p.play();
      setPlaying(p.isPlaying);
    }
  };

  const seek = (sec: number) => {
    playerRef.current?.seek(sec);
    setPosition(Math.max(0, Math.min(duration, sec)));
  };

  const toggleAt = (arr: boolean[], i: number) => arr.map((v, j) => (j === i ? !v : v));

  const ids = { pos: useId(), tempo: useId(), practice: useId() };
  const missing = singers - parts.length;

  return (
    <section aria-labelledby="guide-heading" className="flex flex-col gap-5">
      <header className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h2 id="guide-heading" className="font-serif text-2xl font-semibold">
          {melody.title}
        </h2>
        <p className="text-sm text-muted">
          Key: {result.key} · {singers} singers
          {melody.bpm ? ` · ${Math.round(melody.bpm * rate)} BPM` : ""}
        </p>
      </header>

      {missing > 0 && (
        <div role="status" className="rounded-lg border border-border bg-surface p-3 text-sm">
          <p>
            <strong>Showing {parts.length} of {singers} parts.</strong> The harmony engine returned fewer parts than
            singers. {parts.length === 1 ? "For now everyone can learn the melody; " : ""}
            harmony lines will appear here once generation is available.
          </p>
        </div>
      )}

      {/* Transport */}
      <div className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-3 sm:flex-row sm:items-center sm:gap-5">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={togglePlay}
            aria-pressed={playing}
            className="inline-flex h-11 min-w-24 items-center justify-center gap-2 rounded-full bg-accent px-5 font-medium text-accent-contrast"
          >
            <span aria-hidden="true">{playing ? "❚❚" : "▶"}</span>
            {playing ? "Pause" : "Play"}
          </button>
          <button
            type="button"
            onClick={() => seek(0)}
            className="inline-flex h-11 items-center rounded-full border border-border px-4 text-sm"
          >
            Restart
          </button>
        </div>

        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <label htmlFor={ids.pos} className="flex justify-between text-xs text-muted">
            <span>Position</span>
            <span className="font-mono tabular-nums">
              {formatTime(position)} / {formatTime(duration)}
            </span>
          </label>
          <input
            id={ids.pos}
            type="range"
            min={0}
            max={duration}
            step={0.1}
            value={position}
            onChange={(e) => seek(Number(e.target.value))}
            aria-valuetext={`${formatTime(position)} of ${formatTime(duration)}`}
            className="w-full accent-[var(--accent)]"
          />
        </div>

        <div className="flex flex-col gap-1 sm:w-48">
          <label htmlFor={ids.tempo} className="flex justify-between text-xs text-muted">
            <span>Tempo</span>
            <span className="font-mono tabular-nums">{Math.round(rate * 100)}%</span>
          </label>
          <input
            id={ids.tempo}
            type="range"
            min={0.5}
            max={1.5}
            step={0.05}
            value={rate}
            onChange={(e) => setRate(Number(e.target.value))}
            aria-valuetext={`${Math.round(rate * 100)} percent of original tempo`}
            className="w-full accent-[var(--accent)]"
          />
        </div>
      </div>

      {/* Mixer + practice */}
      <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,18rem)]">
        <fieldset className="rounded-lg border border-border bg-surface p-3">
          <legend className="px-1 text-sm font-medium">Parts</legend>
          <ul className="flex flex-col divide-y divide-border">
            {parts.map((part, i) => (
              <li key={i} className="flex flex-wrap items-center gap-2 py-2">
                <span
                  className="inline-block size-3 shrink-0 rounded-full"
                  style={{ background: partColor(i) }}
                  aria-hidden="true"
                />
                <span className="min-w-0 flex-1 truncate text-sm">{part.label}</span>
                <ToggleButton pressed={muted[i]} onClick={() => setMuted((m) => toggleAt(m, i))} label={`Mute ${part.label}`}>
                  Mute
                </ToggleButton>
                <ToggleButton pressed={soloed[i]} onClick={() => setSoloed((s) => toggleAt(s, i))} label={`Solo ${part.label}`}>
                  Solo
                </ToggleButton>
              </li>
            ))}
          </ul>
        </fieldset>

        <fieldset className="flex flex-col gap-2 rounded-lg border border-border bg-surface p-3">
          <legend className="px-1 text-sm font-medium">Practice my part</legend>
          <label htmlFor={ids.practice} className="sr-only">
            Part to practise
          </label>
          <select
            id={ids.practice}
            value={practicePart ?? ""}
            onChange={(e) => setPracticePart(e.target.value === "" ? null : Number(e.target.value))}
            className="h-10 rounded-md border border-border bg-background px-2 text-sm"
          >
            <option value="">Off – hear all parts equally</option>
            {parts.map((part, i) => (
              <option key={i} value={i}>
                {part.label}
              </option>
            ))}
          </select>
          <div role="radiogroup" aria-label="Practice mode" className="flex flex-col gap-1 text-sm">
            <label className="flex items-center gap-2">
              <input
                type="radio"
                name={`${ids.practice}-mode`}
                checked={practiceMode === "emphasize"}
                onChange={() => setPracticeMode("emphasize")}
                disabled={practicePart === null}
              />
              Learn it – my part loud, others quiet
            </label>
            <label className="flex items-center gap-2">
              <input
                type="radio"
                name={`${ids.practice}-mode`}
                checked={practiceMode === "sing-along"}
                onChange={() => setPracticeMode("sing-along")}
                disabled={practicePart === null}
              />
              Sing it – mute my part, play the others
            </label>
          </div>
        </fieldset>
      </div>

      <PianoRoll
        parts={parts}
        duration={duration}
        position={position}
        playing={playing}
        gains={gains}
        practicePart={practicePart}
        onSeek={seek}
      />
    </section>
  );
}

function ToggleButton({
  pressed,
  onClick,
  label,
  children,
}: {
  pressed: boolean;
  onClick: () => void;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      aria-label={label}
      onClick={onClick}
      className={`h-9 min-w-14 rounded-md border px-2.5 text-xs font-medium ${
        pressed ? "border-foreground bg-foreground text-background" : "border-border"
      }`}
    >
      {children}
    </button>
  );
}
