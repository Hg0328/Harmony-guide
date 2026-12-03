/**
 * Pure analysis pipeline: mono PCM → pitch frames → notes → key/BPM.
 * No DOM / Web Audio dependency, so it runs in Vitest (Node), a Web Worker,
 * or on the main thread.
 */
import type { Note } from "../types";
import { detectKey } from "./analysis/key";
import { estimateBpm } from "./analysis/tempo";
import { DEFAULT_SEGMENT_OPTIONS, type SegmentOptions, segmentNotes, voicedMidiTrack } from "./dsp/segment";
import {
  DEFAULT_PITCH_OPTIONS,
  type PitchFrame,
  type PitchTrackOptions,
  frameGeometry,
  trackPitchRange,
} from "./dsp/yin";

export interface AnalyzeOptions {
  pitch?: Partial<PitchTrackOptions>;
  segment?: Partial<SegmentOptions>;
  /** Frames per progress callback / yield. Default 256. */
  chunkFrames?: number;
}

export interface MelodyAnalysis {
  notes: Note[];
  /** Approximate (Krumhansl–Schmuckler). Undefined if no notes. */
  key?: string;
  /** Approximate (IOI histogram, octave-ambiguous). Undefined if too few notes. */
  bpm?: number;
}

type Progress = (p: number) => void;

function resolve(opts: AnalyzeOptions) {
  return {
    pitch: { ...DEFAULT_PITCH_OPTIONS, ...opts.pitch },
    segment: { ...DEFAULT_SEGMENT_OPTIONS, ...opts.segment },
    chunkFrames: Math.max(1, opts.chunkFrames ?? 256),
  };
}

function finish(frames: PitchFrame[], pitch: PitchTrackOptions, segment: SegmentOptions): MelodyAnalysis {
  const track = voicedMidiTrack(frames, segment);
  const notes = segmentNotes(
    track,
    frames.map((f) => f.timeSec),
    pitch.hopSec,
    segment,
  );
  return { notes, key: detectKey(notes)?.key, bpm: estimateBpm(notes) };
}

/** Synchronous analysis. `onProgress` receives values in [0, 1]. Use inside a Worker. */
export function analyzeSamples(
  samples: Float32Array,
  sampleRate: number,
  onProgress?: Progress,
  opts: AnalyzeOptions = {},
): MelodyAnalysis {
  const { pitch, segment, chunkFrames } = resolve(opts);
  const { frameCount } = frameGeometry(samples.length, sampleRate, pitch);
  const frames: PitchFrame[] = [];
  for (let f = 0; f < frameCount; f += chunkFrames) {
    frames.push(...trackPitchRange(samples, sampleRate, f, f + chunkFrames, pitch));
    onProgress?.(Math.min(f + chunkFrames, frameCount) / frameCount);
  }
  const result = finish(frames, pitch, segment);
  onProgress?.(1);
  return result;
}

/**
 * Same as analyzeSamples but yields to the event loop between chunks, so the
 * main thread stays responsive when a Worker is unavailable.
 */
export async function analyzeSamplesChunked(
  samples: Float32Array,
  sampleRate: number,
  onProgress?: Progress,
  opts: AnalyzeOptions = {},
): Promise<MelodyAnalysis> {
  const { pitch, segment, chunkFrames } = resolve(opts);
  const { frameCount } = frameGeometry(samples.length, sampleRate, pitch);
  const frames: PitchFrame[] = [];
  for (let f = 0; f < frameCount; f += chunkFrames) {
    frames.push(...trackPitchRange(samples, sampleRate, f, f + chunkFrames, pitch));
    onProgress?.(Math.min(f + chunkFrames, frameCount) / frameCount);
    await yieldToEventLoop();
  }
  const result = finish(frames, pitch, segment);
  onProgress?.(1);
  return result;
}

function yieldToEventLoop(): Promise<void> {
  return new Promise((r) => setTimeout(r, 0));
}
