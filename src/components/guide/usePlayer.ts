"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { HarmonyPart } from "@/lib/types";
import { midiToFreq, partGain, totalDuration, type MixState } from "./playerMath";
import { instrumentBuffer } from "./instruments";
import { FORMANTS, vowelFor } from "./voice";

export type Timbre = "piano" | "guitar" | "voice" | "tone";

const FORMANT_GAINS = [1, 0.5, 0.25] as const;
const FORMANT_BANDWIDTH_HZ = [80, 100, 120] as const;

interface Voice {
  osc: AudioScheduledSourceNode;
  env: GainNode;
  /** Vibrato oscillator and formant nodes for the "voice" timbre. */
  vib?: OscillatorNode;
  nodes?: AudioNode[];
}

/** Original uploaded audio played behind the synthesized parts. `null` = off. */
export interface BackingTrack {
  file: Blob;
  volume: number; // 0..1
}

function createContext(): AudioContext {
  const AC: typeof AudioContext =
    window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  return new AC();
}

/**
 * Web Audio playback of several parts. Positions are song seconds; `tempo` scales playback speed.
 * Part gains are applied live through one GainNode per part.
 */
export function usePlayer(
  parts: readonly HarmonyPart[],
  mix: MixState,
  tempo: number,
  backing: BackingTrack | null = null,
  timbre: Timbre = "voice",
  /** Optional extras: which part index is the chord accompaniment (always plays piano/guitar) and per-part volumes. */
  extras: { accompanimentIndex?: number; volumes?: readonly number[] } = {},
) {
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
  const backingBufRef = useRef<AudioBuffer | null>(null);
  const backingFileRef = useRef<Blob | null>(null);
  const backingSrcRef = useRef<AudioBufferSourceNode | null>(null);
  const backingGainRef = useRef<GainNode | null>(null);
  const backingRef = useRef(backing);
  const timbreRef = useRef(timbre);
  const extrasRef = useRef(extras);
  const [backingError, setBackingError] = useState<string | null>(null);

  // Decode the uploaded file once per file, so Play can start it in sync with the parts.
  const backingFile = backing?.file ?? null;
  useEffect(() => {
    if (!backingFile || backingFileRef.current === backingFile) return;
    backingFileRef.current = backingFile;
    backingBufRef.current = null;
    let cancelled = false;
    (async () => {
      try {
        const ctx = ctxRef.current ?? createContext();
        ctxRef.current = ctx;
        const buf = await ctx.decodeAudioData(await backingFile.arrayBuffer());
        if (!cancelled) {
          backingBufRef.current = buf;
          setBackingError(null);
        }
      } catch (e) {
        if (!cancelled) setBackingError(e instanceof Error ? e.message : String(e));
      }
    })();
    return () => {
      cancelled = true;
      if (backingBufRef.current === null) backingFileRef.current = null;
    };
  }, [backingFile]);

  useEffect(() => {
    backingRef.current = backing;
    const ctx = ctxRef.current;
    if (ctx && backingGainRef.current && backing) {
      backingGainRef.current.gain.setTargetAtTime(backing.volume, ctx.currentTime, 0.015);
    }
  }, [backing]);

  useEffect(() => {
    mixRef.current = mix;
    extrasRef.current = extras;
    const ctx = ctxRef.current;
    partGainsRef.current.forEach((g, i) => {
      if (ctx) g.gain.setTargetAtTime(partGain(i, mix) * (extras.volumes?.[i] ?? 1), ctx.currentTime, 0.015);
    });
  }, [mix, extras]);

  const teardown = useCallback(() => {
    cancelAnimationFrame(rafRef.current);
    for (const v of voicesRef.current) {
      try {
        v.osc.stop();
      } catch {
        /* already stopped */
      }
      try {
        v.vib?.stop();
      } catch {
        /* already stopped */
      }
      v.osc.disconnect();
      v.env.disconnect();
      v.vib?.disconnect();
      v.nodes?.forEach((n) => n.disconnect());
    }
    voicesRef.current = [];
    try {
      backingSrcRef.current?.stop();
    } catch {
      /* already stopped */
    }
    backingSrcRef.current?.disconnect();
    backingGainRef.current?.disconnect();
    backingSrcRef.current = null;
    backingGainRef.current = null;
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
      const ctx = ctxRef.current ?? createContext();
      ctxRef.current = ctx;
      if (ctx.state === "suspended") await ctx.resume();

      const speed = tempoRef.current;
      const t0 = ctx.currentTime + 0.05;
      fromRef.current = fromSec;
      startedAtRef.current = t0;

      // Original audio behind the parts (same timeline as the extracted notes). Only at normal speed:
      // playbackRate would shift its pitch against the synthesized parts.
      const buf = backingBufRef.current;
      const bk = backingRef.current;
      if (buf && bk && speed === 1 && fromSec < buf.duration) {
        const g = ctx.createGain();
        g.gain.value = bk.volume;
        g.connect(ctx.destination);
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.connect(g);
        src.start(t0, fromSec);
        backingSrcRef.current = src;
        backingGainRef.current = g;
      }

      parts.forEach((part, i) => {
        const pg = ctx.createGain();
        pg.gain.value = partGain(i, mixRef.current) * (extrasRef.current.volumes?.[i] ?? 1);
        pg.connect(ctx.destination);
        partGainsRef.current.push(pg);
        for (const n of part.notes) {
          const end = n.startSec + n.durationSec;
          if (end <= fromSec) continue;
          const s = Math.max(n.startSec, fromSec);
          const on = t0 + (s - fromSec) / speed;
          const off = t0 + (end - fromSec) / speed;
          const isAcc = i === extrasRef.current.accompanimentIndex;
          const inst = isAcc && timbreRef.current !== "guitar" ? "piano" : timbreRef.current;
          if (inst === "piano" || inst === "guitar") {
            // Pre-rendered plucked/struck note; held until the note ends, then a short release.
            const buf = instrumentBuffer(ctx, inst, n.midi, n.durationSec);
            const offset = Math.max(0, fromSec - n.startSec);
            if (offset >= buf.duration) continue;
            const src = ctx.createBufferSource();
            src.buffer = buf;
            const env = ctx.createGain();
            const release = inst === "piano" ? 0.25 : 0.35;
            env.gain.setValueAtTime(1, on);
            env.gain.setValueAtTime(1, Math.max(on, off));
            env.gain.linearRampToValueAtTime(0, off + release);
            src.connect(env).connect(pg);
            src.start(on, offset);
            src.stop(off + release + 0.02);
            voicesRef.current.push({ osc: src, env });
            continue;
          }
          const osc = ctx.createOscillator();
          const freq = midiToFreq(n.midi);
          osc.frequency.value = freq;
          const env = ctx.createGain();
          const rel = Math.min(0.04, (off - on) / 2);
          let peak = 0.18;
          if (timbreRef.current === "voice") {
            // Sawtooth source through three parallel band-pass "formant" filters, with light vibrato.
            osc.type = "sawtooth";
            peak = 0.3;
            const vib = ctx.createOscillator();
            vib.frequency.value = 5.2;
            const vibDepth = ctx.createGain();
            vibDepth.gain.value = freq * 0.008;
            vib.connect(vibDepth).connect(osc.frequency);
            vib.start(on);
            vib.stop(off + 0.02);
            const nodes: AudioNode[] = [vibDepth];
            FORMANTS[vowelFor(n.lyric)].forEach((f, k) => {
              const bp = ctx.createBiquadFilter();
              bp.type = "bandpass";
              bp.frequency.value = f;
              bp.Q.value = f / FORMANT_BANDWIDTH_HZ[k];
              const fg = ctx.createGain();
              fg.gain.value = FORMANT_GAINS[k];
              osc.connect(bp).connect(fg).connect(env);
              nodes.push(bp, fg);
            });
            voicesRef.current.push({ osc, env, vib, nodes });
          } else {
            osc.type = "triangle";
            osc.connect(env);
            voicesRef.current.push({ osc, env });
          }
          env.gain.setValueAtTime(0, on);
          env.gain.linearRampToValueAtTime(peak, on + 0.01);
          env.gain.setValueAtTime(peak, Math.max(on + 0.01, off - rel));
          env.gain.linearRampToValueAtTime(0, off);
          env.connect(pg);
          osc.start(on);
          osc.stop(off + 0.02);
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

  // Timbre change while playing: restart from the current position.
  useEffect(() => {
    if (timbreRef.current === timbre) return;
    timbreRef.current = timbre;
    if (playingRef.current) void start(posRef.current);
  }, [timbre, start]);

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

  return { playing, position, duration, play, stop, seek, backingError };
}
