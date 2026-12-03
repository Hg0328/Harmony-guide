"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { HarmonyPart } from "@/lib/types";
import { midiToFreq, partGain, totalDuration, type MixState } from "./playerMath";

interface Voice {
  osc: OscillatorNode;
  env: GainNode;
}

/**
 * Web Audio playback of several parts. Positions are song seconds; `tempo` scales playback speed.
 * Part gains are applied live through one GainNode per part.
 */
export function usePlayer(parts: readonly HarmonyPart[], mix: MixState, tempo: number) {
  const [playing, setPlaying] = useState(false);
  const [position, setPosition] = useState(0);
  const duration = totalDuration(parts);

  const ctxRef = useRef<AudioContext | null>(null);
  const partGainsRef = useRef<GainNode[]>([]);
  const voicesRef = useRef<Voice[]>([]);
  const startedAtRef = useRef(0); // ctx time at which `fromRef` began
  const fromRef = useRef(0);
  const posRef = useRef(0);
  const rafRef = useRef(0);
  const playingRef = useRef(false);
  const tempoRef = useRef(tempo);
  const mixRef = useRef(mix);

  useEffect(() => {
    mixRef.current = mix;
    const ctx = ctxRef.current;
    partGainsRef.current.forEach((g, i) => {
      if (ctx) g.gain.setTargetAtTime(partGain(i, mix), ctx.currentTime, 0.015);
    });
  }, [mix]);

  const teardown = useCallback(() => {
    cancelAnimationFrame(rafRef.current);
    for (const v of voicesRef.current) {
      try {
        v.osc.stop();
      } catch {
        /* already stopped */
      }
      v.osc.disconnect();
      v.env.disconnect();
    }
    voicesRef.current = [];
    partGainsRef.current.forEach((g) => g.disconnect());
    partGainsRef.current = [];
  }, []);

  const stopInternal = useCallback(
    (resetTo: number | null) => {
      teardown();
      playingRef.current = false;
      setPlaying(false);
      if (resetTo !== null) {
        posRef.current = resetTo;
        setPosition(resetTo);
      }
    },
    [teardown],
  );

  const start = useCallback(
    async (fromSec: number) => {
      teardown();
      const AC: typeof AudioContext =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = ctxRef.current ?? new AC();
      ctxRef.current = ctx;
      if (ctx.state === "suspended") await ctx.resume();

      const speed = tempoRef.current;
      const t0 = ctx.currentTime + 0.05;
      fromRef.current = fromSec;
      startedAtRef.current = t0;

      parts.forEach((part, i) => {
        const pg = ctx.createGain();
        pg.gain.value = partGain(i, mixRef.current);
        pg.connect(ctx.destination);
        partGainsRef.current.push(pg);
        for (const n of part.notes) {
          const end = n.startSec + n.durationSec;
          if (end <= fromSec) continue;
          const s = Math.max(n.startSec, fromSec);
          const on = t0 + (s - fromSec) / speed;
          const off = t0 + (end - fromSec) / speed;
          const osc = ctx.createOscillator();
          osc.type = "triangle";
          osc.frequency.value = midiToFreq(n.midi);
          const env = ctx.createGain();
          const rel = Math.min(0.04, (off - on) / 2);
          env.gain.setValueAtTime(0, on);
          env.gain.linearRampToValueAtTime(0.18, on + 0.01);
          env.gain.setValueAtTime(0.18, Math.max(on + 0.01, off - rel));
          env.gain.linearRampToValueAtTime(0, off);
          osc.connect(env).connect(pg);
          osc.start(on);
          osc.stop(off + 0.02);
          voicesRef.current.push({ osc, env });
        }
      });

      playingRef.current = true;
      setPlaying(true);
      const tick = () => {
        if (!playingRef.current) return;
        const pos = Math.min(
          duration,
          fromRef.current + Math.max(0, ctx.currentTime - startedAtRef.current) * tempoRef.current,
        );
        posRef.current = pos;
        setPosition(pos);
        if (pos >= duration) {
          stopInternal(0);
          return;
        }
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    },
    [parts, duration, teardown, stopInternal],
  );

  const play = useCallback(() => {
    const from = posRef.current >= duration ? 0 : posRef.current;
    void start(from);
  }, [start, duration]);

  const stop = useCallback(() => stopInternal(0), [stopInternal]);

  const seek = useCallback(
    (sec: number) => {
      const s = Math.max(0, Math.min(duration, sec));
      posRef.current = s;
      setPosition(s);
      if (playingRef.current) void start(s);
    },
    [start, duration],
  );

  // Tempo change while playing: restart from the current position at the new speed.
  useEffect(() => {
    tempoRef.current = tempo;
    if (playingRef.current) void start(posRef.current);
  }, [tempo, start]);

  useEffect(
    () => () => {
      teardown();
      void ctxRef.current?.close();
      ctxRef.current = null;
    },
    [teardown],
  );

  return { playing, position, duration, play, stop, seek };
}
