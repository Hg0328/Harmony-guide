/**
 * Web Worker entry: runs the pure analysis off the main thread.
 * Loaded via `new Worker(new URL("./melody.worker.ts", import.meta.url), { type: "module" })`,
 * which Turbopack and webpack both bundle as a separate worker chunk.
 */
import { analyzeSamples } from "./analyze";
import type { WorkerRequest, WorkerResponse } from "./worker-protocol";

/** Minimal typing for the dedicated-worker scope (tsconfig uses the DOM lib, not "webworker"). */
interface WorkerScope {
  onmessage: ((e: MessageEvent<WorkerRequest>) => void) | null;
  postMessage(message: WorkerResponse): void;
}

const scope = self as unknown as WorkerScope;

scope.onmessage = (e: MessageEvent<WorkerRequest>) => {
  const post = (msg: WorkerResponse) => scope.postMessage(msg);
  try {
    const { samples, sampleRate } = e.data;
    let last = -1;
    const result = analyzeSamples(samples, sampleRate, (p) => {
      // Throttle to whole-percent steps to avoid flooding the main thread.
      const pct = Math.floor(p * 100);
      if (pct !== last) {
        last = pct;
        post({ type: "progress", progress: p });
      }
    });
    post({ type: "done", result });
  } catch (err) {
    post({ type: "error", message: err instanceof Error ? err.message : String(err) });
  }
};
