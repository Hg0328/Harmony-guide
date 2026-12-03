/**
 * Owned by feat/audio. In-browser melody extraction (see docs/adr/0001-melody-extraction.md).
 * The file never leaves the browser: decode → mono → YIN → notes → key/BPM.
 */
import type { Melody } from "@/lib/types";
import { type MelodyAnalysis, analyzeSamplesChunked } from "./analyze";
import { MAX_DURATION_SEC, MAX_FILE_BYTES } from "./constants";
import { decodeToMono } from "./decode";
import type { WorkerRequest, WorkerResponse } from "./worker-protocol";

export { MAX_DURATION_SEC, MAX_FILE_BYTES } from "./constants";
export { analyzeSamples, analyzeSamplesChunked, type MelodyAnalysis } from "./analyze";

export type AudioExtractionErrorCode = "file-too-large" | "too-long" | "decode-failed" | "no-melody";

/** Thrown by extractMelody; `message` is user-presentable. */
export class AudioExtractionError extends Error {
  constructor(
    readonly code: AudioExtractionErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "AudioExtractionError";
  }
}

/** Share of the progress bar given to decoding; analysis fills the rest. */
const DECODE_SHARE = 0.1;

/**
 * Extract a monophonic melody from an audio file, entirely in the browser.
 * Key and BPM on the result are approximate estimates.
 *
 * @param onProgress called with values in [0, 1], monotonically non-decreasing.
 * @throws AudioExtractionError
 */
export async function extractMelody(file: File | Blob, onProgress?: (p: number) => void): Promise<Melody> {
  let last = 0;
  const report = (p: number) => {
    const v = Math.min(1, Math.max(last, p));
    last = v;
    onProgress?.(v);
  };

  if (file.size > MAX_FILE_BYTES) {
    throw new AudioExtractionError(
      "file-too-large",
      `File is ${mb(file.size)} MB; the limit is ${mb(MAX_FILE_BYTES)} MB.`,
    );
  }
  report(0);

  let pcm;
  try {
    pcm = await decodeToMono(await file.arrayBuffer());
  } catch (err) {
    throw new AudioExtractionError(
      "decode-failed",
      `Could not decode this audio file${err instanceof Error ? ` (${err.message})` : ""}.`,
    );
  }
  if (pcm.durationSec > MAX_DURATION_SEC) {
    throw new AudioExtractionError(
      "too-long",
      `Audio is ${Math.round(pcm.durationSec)} s; the limit is ${MAX_DURATION_SEC} s.`,
    );
  }
  report(DECODE_SHARE);

  const toOverall = (p: number) => report(DECODE_SHARE + (1 - DECODE_SHARE) * p);
  const analysis = await analyze(pcm.samples, pcm.sampleRate, toOverall);

  if (analysis.notes.length === 0) {
    throw new AudioExtractionError(
      "no-melody",
      "No sung or played melody was detected. A solo voice or instrument without accompaniment works best.",
    );
  }
  report(1);

  return {
    id: newId(),
    title: titleOf(file),
    source: "upload",
    key: analysis.key,
    bpm: analysis.bpm,
    notes: analysis.notes,
  };
}

/** Prefer a Web Worker; fall back to chunked main-thread analysis. */
async function analyze(samples: Float32Array, sampleRate: number, onProgress: (p: number) => void) {
  const worker = createWorker();
  if (worker) {
    try {
      return await runInWorker(worker, samples, sampleRate, onProgress);
    } catch {
      // Worker failed to start or crashed: fall through to the main thread.
    } finally {
      worker.terminate();
    }
  }
  return analyzeSamplesChunked(samples, sampleRate, onProgress);
}

function createWorker(): Worker | undefined {
  if (typeof Worker === "undefined") return undefined;
  try {
    return new Worker(new URL("./melody.worker.ts", import.meta.url), { type: "module" });
  } catch {
    return undefined;
  }
}

function runInWorker(
  worker: Worker,
  samples: Float32Array,
  sampleRate: number,
  onProgress: (p: number) => void,
): Promise<MelodyAnalysis> {
  return new Promise((resolve, reject) => {
    worker.onmessage = (e: MessageEvent<WorkerResponse>) => {
      const msg = e.data;
      if (msg.type === "progress") onProgress(msg.progress);
      else if (msg.type === "done") resolve(msg.result);
      else reject(new Error(msg.message));
    };
    worker.onerror = (e) => reject(new Error(e.message || "worker error"));
    // Copy instead of transfer so the main-thread fallback can reuse `samples`.
    const req: WorkerRequest = { samples, sampleRate };
    worker.postMessage(req);
  });
}

function titleOf(file: File | Blob): string {
  const name = typeof File !== "undefined" && file instanceof File ? file.name : "";
  return name.replace(/\.[^./\\]+$/, "").trim() || "Uploaded audio";
}

function newId(): string {
  const c = globalThis.crypto;
  if (c && typeof c.randomUUID === "function") return `upload-${c.randomUUID()}`;
  return `upload-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function mb(bytes: number): string {
  return (bytes / (1024 * 1024)).toFixed(1);
}
