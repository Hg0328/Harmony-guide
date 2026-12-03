import type { MelodyAnalysis } from "./analyze";

export interface WorkerRequest {
  samples: Float32Array;
  sampleRate: number;
}

export type WorkerResponse =
  | { type: "progress"; progress: number }
  | { type: "done"; result: MelodyAnalysis }
  | { type: "error"; message: string };
