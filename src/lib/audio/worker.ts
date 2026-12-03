import { analyzeSamples } from "./analyze";

/** Messages: in = { samples, sampleRate }; out = { progress } | { result } | { error }. */
const ctx = self as unknown as {
  onmessage: ((e: MessageEvent<{ samples: Float32Array; sampleRate: number }>) => void) | null;
  postMessage: (msg: unknown) => void;
};

ctx.onmessage = async (e) => {
  try {
    const result = await analyzeSamples(e.data.samples, e.data.sampleRate, {
      onProgress: (progress) => ctx.postMessage({ progress }),
    });
    ctx.postMessage({ result });
  } catch (err) {
    ctx.postMessage({ error: err instanceof Error ? err.message : String(err) });
  }
};
