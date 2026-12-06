"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { HarmonyPart } from "@/lib/types";
import { backingNormalizeGain, backingSliderGain, gatedRmsDb, MASTER_CEILING_DB, MASTER_HEADROOM_DB, softClipCurve, midiToFreq, panFor, partGain, timbreMakeup, totalDuration, type MixState } from "./playerMath";
import { activeLoop, computePlayhead, countInSeconds, createSegmentScheduler, segmentEnd, type Loop, type Segment } from "./playback";
import { instrumentBuffer } from "./instruments";
import { FORMANTS, vowelFor } from "./voice";
import {
  buildChoirChain,
  consonantOfSyllable,
  isMalePart,
  markSyllables,
  planChains,
  vowelOfSyllable,
  CHOIR,
  type ChoirItem,
} from "./choir";
import { solfege } from "./solfege";
import type { Mode } from "@/lib/harmony/theory";

/** "choir" = sustained "아~" choir vowel (default); "solfege" = the same choir synthesizer singing 도·레·미 with matching vowels and short consonants; "voice" sings each note's own lyric vowel. */
export type Timbre = "choir" | "solfege" | "piano" | "guitar" | "voice" | "tone" | "mixed";

/** "mixed" gives every part its own instrument so the lines can be told apart by ear. */
const MIXED: ReadonlyArray<Exclude<Timbre, "mixed">> = ["piano", "guitar", "tone", "voice"];
export function timbreForPart(t: Timbre, index: number): Exclude<Timbre, "mixed"> {
  return t === "mixed" ? MIXED[index % MIXED.length] : t;
}

/** Make-up gain of part i for a sound setting (the accompaniment always plays piano unless guitar). */
function makeupFor(timbre: Timbre, i: number, accompanimentIndex: number | undefined): number {
  const t = timbreForPart(timbre, i);
  return timbreMakeup(i === accompanimentIndex && t !== "guitar" ? "piano" : t);
}

const FORMANT_GAINS = [1, 0.5, 0.25] as const;
const FORMANT_BANDWIDTH_HZ = [80, 100, 120] as const;

interface Voice {
  osc: AudioScheduledSourceNode;
  env: GainNode;
  /** Vibrato oscillator and formant nodes for the "voice" timbre. */
  vib?: OscillatorNode;
  nodes?: AudioNode[];
  /** Audio-context time after which this voice is silent and can be released. */
  until?: number;
}

/** How far ahead (real seconds) the next loop iteration is queued in the audio graph. */
const LOOKAHEAD_SEC = 1.5;
const PUMP_MS = 100;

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
  extras: {
    accompanimentIndex?: number;
    volumes?: readonly number[];
    /** Metronome beats played before the song starts (0 = none) and the beat length in song seconds. */
    countInBeats?: number;
    beatSongSec?: number;
    /** Song-second range to repeat. */
    loop?: Loop | null;
    /** Key of the parts, so the solfege voice can name notes (movable do). */
    solfegeKey?: { tonicPc: number; mode: Mode };
  } = {},
) {
  const [playing, setPlaying] = useState(false);
  const [countInBeat, setCountInBeat] = useState(0);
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
  /** Gain that normalizes the uploaded track to the reference level (measured once per file). */
  const backingNormRef = useRef(1);
  const backingFileRef = useRef<Blob | null>(null);
  const backingSrcsRef = useRef<AudioBufferSourceNode[]>([]);
  const pumpRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const backingGainRef = useRef<GainNode | null>(null);
  const masterRef = useRef<AudioNode[]>([]);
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
          backingNormRef.current = backingNormalizeGain(
            gatedRmsDb(Array.from({ length: buf.numberOfChannels }, (_, c) => buf.getChannelData(c)), buf.sampleRate),
          );
          if (backingGainRef.current && backingRef.current) {
            backingGainRef.current.gain.setTargetAtTime(
              backingSliderGain(backingRef.current.volume) * backingNormRef.current,
              ctx.currentTime,
              0.015,
            );
          }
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
      backingGainRef.current.gain.setTargetAtTime(backingSliderGain(backing.volume) * backingNormRef.current, ctx.currentTime, 0.015);
    }
  }, [backing]);

  useEffect(() => {
    mixRef.current = mix;
    extrasRef.current = extras;
    const ctx = ctxRef.current;
    partGainsRef.current.forEach((g, i) => {
      if (ctx) g.gain.setTargetAtTime(partGain(i, mix) * (extras.volumes?.[i] ?? 1) * makeupFor(timbre, i, extras.accompanimentIndex), ctx.currentTime, 0.015);
    });
  }, [mix, extras, timbre]);

  const teardown = useCallback(() => {
    cancelAnimationFrame(rafRef.current);
    if (pumpRef.current !== null) clearInterval(pumpRef.current);
    pumpRef.current = null;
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
    for (const b of backingSrcsRef.current) {
      try {
        b.stop();
      } catch {
        /* already stopped */
      }
      b.disconnect();
    }
    backingSrcsRef.current = [];
    backingGainRef.current?.disconnect();
    backingGainRef.current = null;
    masterRef.current.forEach((n) => n.disconnect());
    masterRef.current = [];
    partGainsRef.current.forEach((g) => g.disconnect());
    partGainsRef.current = [];
  }, []);

  const stopInternal = useCallback(
    (resetTo: number | null) => {
      teardown();
      playingRef.current = false;
      setPlaying(false);
      setCountInBeat(0);
      if (resetTo !== null) {
        posRef.current = resetTo;
        setPosition(resetTo);
      }
    },
    [teardown],
  );

  const start = useCallback(
    async (fromSec: number, countIn = false) => {
      teardown();
      const ctx = ctxRef.current ?? createContext();
      ctxRef.current = ctx;
      if (ctx.state === "suspended") await ctx.resume();

      const speed = tempoRef.current;
      const beats = countIn ? (extrasRef.current.countInBeats ?? 0) : 0;
      const beatSongSec = extrasRef.current.beatSongSec ?? 0.5;
      const lead = beats > 0 ? countInSeconds(beats, beatSongSec, speed) : 0;
      const base = ctx.currentTime + 0.05;
      const t0 = base + lead;
      const lp = activeLoop(extrasRef.current.loop ?? null, fromSec);
      fromRef.current = fromSec;
      startedAtRef.current = t0;

      // Count-in clicks: accented first beat.
      for (let k = 0; k < beats; k++) {
        const at = base + (k * beatSongSec) / speed;
        const click = ctx.createOscillator();
        click.frequency.value = k === 0 ? 1500 : 1000;
        const env = ctx.createGain();
        env.gain.setValueAtTime(0.35, at);
        env.gain.exponentialRampToValueAtTime(0.001, at + 0.06);
        click.connect(env).connect(ctx.destination);
        click.start(at);
        click.stop(at + 0.08);
        voicesRef.current.push({ osc: click, env });
      }

      // Original audio behind the parts (same timeline as the extracted notes). Only at normal speed:
      // playbackRate would shift its pitch against the synthesized parts.
      const buf = backingBufRef.current;
      const bk = backingRef.current;
      // Master limiter: many parts sounding together must not clip.
      const master = ctx.createDynamicsCompressor();
      master.threshold.value = -10;
      master.knee.value = 0;
      master.ratio.value = 20;
      master.attack.value = 0.003;
      master.release.value = 0.12;
      // Headroom: lower going into the limiter, raise coming out (see MASTER_HEADROOM_DB).
      const bus = ctx.createGain();
      bus.gain.value = Math.pow(10, -MASTER_HEADROOM_DB / 20);
      const post = ctx.createGain();
      post.gain.value = Math.pow(10, MASTER_HEADROOM_DB / 20);
      const ceiling = ctx.createDynamicsCompressor();
      ceiling.threshold.value = MASTER_CEILING_DB;
      ceiling.knee.value = 0;
      ceiling.ratio.value = 20;
      ceiling.attack.value = 0.001;
      ceiling.release.value = 0.05;
      const clip = ctx.createWaveShaper();
      clip.curve = softClipCurve();
      bus.connect(master).connect(post).connect(ceiling).connect(clip).connect(ctx.destination);
      masterRef.current = [bus, master, post, ceiling, clip];

      let backingGain: GainNode | null = null;
      if (buf && bk && speed === 1) {
        backingGain = ctx.createGain();
        backingGain.gain.value = backingSliderGain(bk.volume) * backingNormRef.current;
        backingGain.connect(bus);
        backingGainRef.current = backingGain;
      }

      const partGains = parts.map((_, i) => {
        const pg = ctx.createGain();
        pg.gain.value = partGain(i, mixRef.current) * (extrasRef.current.volumes?.[i] ?? 1) * makeupFor(timbreRef.current, i, extrasRef.current.accompanimentIndex);
        const isAcc = i === extrasRef.current.accompanimentIndex;
        const melodicCount = isAcc ? parts.length - 1 : parts.length;
        const pan = ctx.createStereoPanner();
        pan.pan.value = isAcc ? 0 : panFor(i, melodicCount);
        pg.connect(pan).connect(bus);
        partGainsRef.current.push(pg);
        return pg;
      });

      // Schedules one stretch of the song [songStart, songEnd) at audio time seg.at. Loop iterations are queued
      // ahead of time by the scheduler below, so audio never restarts at the loop boundary.
      const scheduleSegment = (seg: Segment) => {
        const { songStart: fromS, songEnd: endS, at: tS } = seg;
        const segEnd = segmentEnd(seg, speed);
        if (buf && bk && backingGain && fromS < buf.duration) {
          const src = ctx.createBufferSource();
          src.buffer = buf;
          // Short fades at both ends: a hard start/stop inside the track (loop boundary, seek) is a click.
          const stopAt = Math.min(segEnd, tS + (buf.duration - fromS));
          const fade = Math.min(0.01, Math.max(0, (stopAt - tS) / 2));
          const sg = ctx.createGain();
          sg.gain.setValueAtTime(0, tS);
          sg.gain.linearRampToValueAtTime(1, tS + fade);
          sg.gain.setValueAtTime(1, stopAt - fade);
          sg.gain.linearRampToValueAtTime(0, stopAt);
          src.connect(sg).connect(backingGain);
          src.start(tS, fromS);
          src.stop(stopAt);
          backingSrcsRef.current.push(src);
        }
        parts.forEach((part, i) => {
          const pg = partGains[i];
          const isAcc = i === extrasRef.current.accompanimentIndex;
          const partTimbre = timbreForPart(timbreRef.current, i);
          if (partTimbre === "choir" || partTimbre === "solfege") {
            const sol = partTimbre === "solfege";
            const key = extrasRef.current.solfegeKey ?? { tonicPc: 0, mode: "major" as Mode };
            const marks = sol ? markSyllables(part.notes, (m) => solfege(m, key.tonicPc, key.mode)) : [];
            const items: ChoirItem[] = [];
            part.notes.forEach((n, ni) => {
              const fullEnd = n.startSec + n.durationSec;
              if (fullEnd <= fromS || n.startSec >= endS) return;
              const item: ChoirItem = {
                midi: n.midi,
                on: tS + (Math.max(n.startSec, fromS) - fromS) / speed,
                off: tS + (Math.min(fullEnd, endS) - fromS) / speed,
                lyric: n.lyric,
              };
              if (sol) {
                item.vowel = vowelOfSyllable(marks[ni].syl);
                // The consonant is sung where a syllable starts, not when a segment (loop) cuts into one.
                if (marks[ni].start && n.startSec >= fromS) item.consonant = consonantOfSyllable(marks[ni].syl);
              }
              items.push(item);
            });
            const male = isMalePart(part.notes.map((n) => n.midi));
            const level = i === 0 ? 1 : CHOIR.harmonyLevel;
            for (const chain of planChains(items, sol)) {
              const c = buildChoirChain(ctx, pg, chain, male, level);
              voicesRef.current.push({ osc: c.oscillators[0], env: c.env, nodes: c.all, until: c.until });
              for (const o of c.oscillators.slice(1)) voicesRef.current.push({ osc: o, env: c.env, until: c.until });
            }
            return;
          }
          for (const n of part.notes) {
            const fullEnd = n.startSec + n.durationSec;
            if (fullEnd <= fromS) continue;
            if (n.startSec >= endS) continue;
            const end = Math.min(fullEnd, endS);
            const s = Math.max(n.startSec, fromS);
            const on = tS + (s - fromS) / speed;
            const off = tS + (end - fromS) / speed;
            const inst = isAcc && partTimbre !== "guitar" ? "piano" : partTimbre;
            if (inst === "piano" || inst === "guitar") {
              // Pre-rendered plucked/struck note; held until the note ends, then a short release.
              const ibuf = instrumentBuffer(ctx, inst, n.midi, n.durationSec);
              const offset = Math.max(0, fromS - n.startSec);
              if (offset >= ibuf.duration) continue;
              const src = ctx.createBufferSource();
              src.buffer = ibuf;
              const env = ctx.createGain();
              const release = inst === "piano" ? 0.25 : 0.35;
              env.gain.setValueAtTime(1, on);
              env.gain.setValueAtTime(1, Math.max(on, off));
              env.gain.linearRampToValueAtTime(0, off + release);
              src.connect(env).connect(pg);
              src.start(on, offset);
              src.stop(off + release + 0.02);
              voicesRef.current.push({ osc: src, env, until: off + release + 0.05 });
              continue;
            }
            const osc = ctx.createOscillator();
            const freq = midiToFreq(n.midi);
            osc.frequency.value = freq;
            const env = ctx.createGain();
            const rel = Math.min(0.04, (off - on) / 2);
            let peak = 0.18;
            const until = off + 0.05;
            if (partTimbre === "voice") {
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
              voicesRef.current.push({ osc, env, vib, nodes, until });
            } else {
              osc.type = "triangle";
              osc.connect(env);
              voicesRef.current.push({ osc, env, until });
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
      };

      // Release finished voices so a long loop session does not accumulate nodes.
      const releaseFinished = (now: number) => {
        voicesRef.current = voicesRef.current.filter((v) => {
          if (v.until === undefined || v.until > now) return true;
          v.osc.disconnect();
          v.env.disconnect();
          v.vib?.disconnect();
          v.nodes?.forEach((nd) => nd.disconnect());
          return false;
        });
      };

      const scheduler = createSegmentScheduler({ from: fromSec, loop: lp, duration, speed, t0 }, LOOKAHEAD_SEC, scheduleSegment);
      scheduler.pump(ctx.currentTime);
      // Always keep pumping: the first segment starts after the count-in, and when that lead is longer than the
      // lookahead it is only scheduled by a later pump (not only when looping).
      pumpRef.current = setInterval(() => {
        scheduler.pump(ctx.currentTime);
        releaseFinished(ctx.currentTime);
      }, PUMP_MS);

      playingRef.current = true;
      setPlaying(true);
      const tick = () => {
        if (!playingRef.current) return;
        const head = computePlayhead({
          ctxTime: ctx.currentTime,
          startAt: startedAtRef.current,
          from: fromRef.current,
          speed: tempoRef.current,
          duration,
          loop: extrasRef.current.loop ?? null,
          countInBeats: beats,
          beatSongSec,
        });
        posRef.current = head.position;
        setPosition(head.position);
        setCountInBeat(head.countInBeat);
        if (head.phase === "ended") {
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
    const lp = activeLoop(extrasRef.current.loop ?? null, 0);
    const from = lp ? lp.start : posRef.current >= duration ? 0 : posRef.current;
    void start(from, true);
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

  // Loop edited while playing: restart from the current position (no count-in).
  const loopKey = extras.loop ? `${extras.loop.start}-${extras.loop.end}` : "";
  const loopKeyRef = useRef(loopKey);
  useEffect(() => {
    if (loopKeyRef.current === loopKey) return;
    loopKeyRef.current = loopKey;
    if (playingRef.current) void start(posRef.current, false);
  }, [loopKey, start]);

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

  return { playing, position, duration, countInBeat, play, stop, seek, backingError };
}
