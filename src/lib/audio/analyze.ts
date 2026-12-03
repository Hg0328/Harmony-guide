import type { Note } from "@/lib/types";
import { ANALYSIS } from "./constants";
import { estimateBpm } from "./bpm";
import { estimateKey } from "./key";
import { segmentNotes } from "./notes";
import { decimate, freqToMidi, medianSmooth, yinFrame } from "./pitch";

export interface Analysis {
  notes: Note[];
  key?: string;
  keyConfidence?: number;
  bpm?: number;
}

export interface AnalyzeOptions {
  /** Progress 0..1 over the analysis only. */
  onProgress?: (progress: number) => void;
  /** Yield to the event loop every N frames (chunked fallback on the main thread). 0 = never. */
  yieldEvery?: number;
}

const tick = () => new Promise<void>((r) => setTimeout(r, 0));

/** Pure DSP pipeline on a mono signal: decimate, YIN, median smooth, segment, key, BPM. */
export async function analyzeSamples(
  mono: Float32Array,
  sampleRate: number,
  { onProgress, yieldEvery = 0 }: AnalyzeOptions = {},
): Promise<Analysis> {
  const factor = Math.max(1, Math.round(sampleRate / ANALYSIS.targetRate));
  const x = decimate(mono, factor);
  const sr = sampleRate / factor;

  const hop = ANALYSIS.hopSize;
  const frameCount = Math.max(0, Math.floor((x.length - ANALYSIS.windowSize) / hop));
  const track = new Float64Array(frameCount).fill(NaN);
  for (let i = 0; i < frameCount; i++) {
    const f = yinFrame(x, i * hop, sr);
    if (f !== null) track[i] = freqToMidi(f);
    if (i % 64 === 0) onProgress?.(i / frameCount);
    if (yieldEvery > 0 && i % yieldEvery === 0) await tick();
  }

  const smooth = medianSmooth(track, ANALYSIS.medianWindow);
  const frameSec = hop / sr;
  // Frame i analyses [i*hop, i*hop + window); its centre is half a window later.
  const offsetSec = ANALYSIS.windowSize / 2 / sr;
  // Short-window RMS per frame, centred like the pitch frame, to expose gaps between repeated notes.
  const energy = new Float64Array(frameCount);
  const half = hop / 2;
  for (let i = 0; i < frameCount; i++) {
    const c = i * hop + ANALYSIS.windowSize / 2;
    let sum = 0;
    let n = 0;
    for (let k = Math.max(0, Math.floor(c - half)); k < Math.min(x.length, Math.floor(c + half)); k++, n++) sum += x[k] * x[k];
    energy[i] = n > 0 ? Math.sqrt(sum / n) : 0;
  }
  const notes = segmentNotes(smooth, frameSec, offsetSec, energy);
  onProgress?.(1);

  const key = estimateKey(notes);
  return {
    notes,
    key: key?.key,
    keyConfidence: key?.confidence,
    bpm: estimateBpm(notes),
  };
}
