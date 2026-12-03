/**
 * Browser-only: decode an uploaded file to mono PCM at ANALYSIS_SAMPLE_RATE.
 * decodeAudioData resamples to the context's rate, so an OfflineAudioContext
 * created at the analysis rate does the resampling for us.
 */
import { ANALYSIS_SAMPLE_RATE } from "./constants";

export interface MonoPcm {
  samples: Float32Array;
  sampleRate: number;
  durationSec: number;
}

type OfflineCtor = new (channels: number, length: number, sampleRate: number) => OfflineAudioContext;

function offlineContextCtor(): OfflineCtor | undefined {
  const g = globalThis as unknown as {
    OfflineAudioContext?: OfflineCtor;
    webkitOfflineAudioContext?: OfflineCtor;
  };
  return g.OfflineAudioContext ?? g.webkitOfflineAudioContext;
}

export async function decodeToMono(data: ArrayBuffer): Promise<MonoPcm> {
  const Ctor = offlineContextCtor();
  if (!Ctor) throw new Error("This browser does not support Web Audio decoding.");

  let ctx: OfflineAudioContext;
  try {
    ctx = new Ctor(1, 1, ANALYSIS_SAMPLE_RATE);
  } catch {
    // Some engines restrict OfflineAudioContext sample rates; analyse at native rate instead.
    ctx = new Ctor(1, 1, 44_100);
  }

  const buffer = await ctx.decodeAudioData(data);
  return { samples: downmix(buffer), sampleRate: buffer.sampleRate, durationSec: buffer.duration };
}

function downmix(buffer: AudioBuffer): Float32Array {
  const n = buffer.numberOfChannels;
  if (n === 1) return buffer.getChannelData(0).slice();
  const out = new Float32Array(buffer.length);
  for (let c = 0; c < n; c++) {
    const ch = buffer.getChannelData(c);
    for (let i = 0; i < out.length; i++) out[i] += ch[i];
  }
  for (let i = 0; i < out.length; i++) out[i] /= n;
  return out;
}
