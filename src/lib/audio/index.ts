import type { Melody } from "@/lib/types";
import { analyzeSamples, type Analysis } from "./analyze";
import { transcribePoly, BASIC_PITCH_SAMPLE_RATE } from "./basicPitch";
import { estimateBpm } from "./bpm";
import { estimateKey } from "./key";
import { pickMelodyLine } from "./melodyLine";
import { DECODE_SAMPLE_RATE, MAX_DURATION_SEC, MAX_FILE_BYTES } from "./constants";
import { AudioError } from "./errors";
import { toMono } from "./pitch";

export { AudioError, type AudioErrorCode } from "./errors";
export { MAX_DURATION_SEC, MAX_FILE_BYTES } from "./constants";

const DECODE_SHARE = 0.1; // progress share reserved for decoding

async function decode(file: File | Blob): Promise<{ mono: Float32Array; sampleRate: number }> {
  if (typeof OfflineAudioContext === "undefined") {
    throw new AudioError("UNSUPPORTED_ENVIRONMENT", "이 환경에서는 오디오 디코딩을 지원하지 않습니다.");
  }
  try {
    const data = await file.arrayBuffer();
    // OfflineAudioContext avoids autoplay restrictions; the decoder resamples to this rate.
    const ctx = new OfflineAudioContext(1, 1, DECODE_SAMPLE_RATE);
    const buf = await ctx.decodeAudioData(data);
    const channels = Array.from({ length: buf.numberOfChannels }, (_, c) => buf.getChannelData(c));
    return { mono: toMono(channels), sampleRate: buf.sampleRate };
  } catch (cause) {
    throw new AudioError("DECODE_FAILED", "오디오 파일을 디코드하지 못했습니다.", { cause });
  }
}

/** Run analysis in a Web Worker; reject if workers are unavailable or fail. */
function analyzeInWorker(
  mono: Float32Array,
  sampleRate: number,
  onProgress: (p: number) => void,
): Promise<Analysis> {
  return new Promise((resolve, reject) => {
    if (typeof Worker === "undefined") return reject(new Error("no worker"));
    let worker: Worker;
    try {
      worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
    } catch (e) {
      return reject(e);
    }
    worker.onmessage = (e: MessageEvent<{ progress?: number; result?: Analysis; error?: string }>) => {
      if (e.data.progress !== undefined) {
        onProgress(e.data.progress);
      } else if (e.data.result) {
        worker.terminate();
        resolve(e.data.result);
      } else {
        worker.terminate();
        reject(new Error(e.data.error ?? "worker failed"));
      }
    };
    worker.onerror = (e) => {
      worker.terminate();
      reject(new Error(e.message));
    };
    // Copy so the fallback still has the samples if the worker fails.
    const copy = mono.slice();
    worker.postMessage({ samples: copy, sampleRate }, [copy.buffer]);
  });
}

/**
 * Extract a monophonic melody from an audio file entirely in the browser.
 * Nothing is uploaded or stored. key/bpm are approximate. Progress is 0..1.
 * Throws AudioError (see errors.ts).
 */
export async function extractMelody(
  file: File | Blob,
  onProgress?: (progress: number) => void,
): Promise<Melody> {
  if (file.size === 0) throw new AudioError("FILE_EMPTY", "빈 파일입니다.");
  if (file.size > MAX_FILE_BYTES) {
    throw new AudioError("FILE_TOO_LARGE", `파일이 너무 큽니다(최대 ${MAX_FILE_BYTES} 바이트, 임시값).`);
  }
  onProgress?.(0);
  const { mono, sampleRate } = await decode(file);
  if (mono.length / sampleRate > MAX_DURATION_SEC) {
    throw new AudioError("DURATION_TOO_LONG", `오디오가 너무 깁니다(최대 ${MAX_DURATION_SEC}초, 임시값).`);
  }
  onProgress?.(DECODE_SHARE);

  const report = (p: number) =>
    onProgress?.(DECODE_SHARE + (1 - DECODE_SHARE) * Math.min(1, Math.max(0, p)));
  let analysis: Analysis | null = null;
  // Preferred: Basic Pitch (handles accompaniment). Falls back to YIN if the model cannot run.
  if (sampleRate === BASIC_PITCH_SAMPLE_RATE) {
    try {
      const notes = pickMelodyLine(await transcribePoly(mono, report));
      if (notes.length > 0) {
        const key = estimateKey(notes);
        analysis = { notes, key: key?.key, keyConfidence: key?.confidence, bpm: estimateBpm(notes) };
      }
    } catch {
      analysis = null;
    }
  }
  if (!analysis) {
    try {
      analysis = await analyzeInWorker(mono, sampleRate, report);
    } catch {
      // Fallback: chunked processing on the main thread, yielding between chunks.
      analysis = await analyzeSamples(mono, sampleRate, { onProgress: report, yieldEvery: 256 });
    }
  }
  if (analysis.notes.length === 0) {
    throw new AudioError("NO_MELODY_FOUND", "멜로디를 찾지 못했습니다.");
  }
  onProgress?.(1);

  const name = "name" in file && typeof file.name === "string" ? file.name : "";
  return {
    id: globalThis.crypto?.randomUUID?.() ?? `upload-${Date.now()}`,
    title: name.replace(/\.[^.]+$/, "") || "Uploaded melody",
    source: "upload",
    key: analysis.key,
    keyConfidence: analysis.keyConfidence,
    bpm: analysis.bpm,
    notes: analysis.notes,
  };
}
