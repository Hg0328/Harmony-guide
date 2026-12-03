import { ANALYSIS } from "./constants";

/** Downmix channel arrays to mono by averaging. */
export function toMono(channels: Float32Array[]): Float32Array {
  if (channels.length === 0) return new Float32Array(0);
  if (channels.length === 1) return channels[0];
  const n = channels[0].length;
  const out = new Float32Array(n);
  for (const ch of channels) for (let i = 0; i < n; i++) out[i] += ch[i];
  for (let i = 0; i < n; i++) out[i] /= channels.length;
  return out;
}

/** Box-average decimation by an integer factor (crude low-pass). */
export function decimate(x: Float32Array, factor: number): Float32Array {
  if (factor <= 1) return x;
  const n = Math.floor(x.length / factor);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let k = 0; k < factor; k++) s += x[i * factor + k];
    out[i] = s / factor;
  }
  return out;
}

export function freqToMidi(f: number): number {
  return 69 + 12 * Math.log2(f / 440);
}

/**
 * YIN on one frame starting at `start`. Needs windowSize + tauMax samples.
 * Returns frequency in Hz, or null when unvoiced/silent.
 */
export function yinFrame(x: Float32Array, start: number, sampleRate: number): number | null {
  const W = ANALYSIS.windowSize;
  const tauMax = Math.min(Math.floor(sampleRate / ANALYSIS.minFreqHz), W);
  const tauMin = Math.max(2, Math.floor(sampleRate / ANALYSIS.maxFreqHz));
  if (start + W + tauMax > x.length) return null;

  let energy = 0;
  for (let j = 0; j < W; j++) energy += x[start + j] * x[start + j];
  if (Math.sqrt(energy / W) < ANALYSIS.rmsGate) return null;

  // Difference function + cumulative mean normalisation.
  const cmnd = new Float32Array(tauMax + 1);
  cmnd[0] = 1;
  let running = 0;
  for (let tau = 1; tau <= tauMax; tau++) {
    let d = 0;
    for (let j = 0; j < W; j++) {
      const diff = x[start + j] - x[start + j + tau];
      d += diff * diff;
    }
    running += d;
    cmnd[tau] = running === 0 ? 1 : (d * tau) / running;
  }

  let tauEst = -1;
  for (let tau = tauMin; tau < tauMax; tau++) {
    if (cmnd[tau] < ANALYSIS.voicingThreshold) {
      while (tau + 1 < tauMax && cmnd[tau + 1] < cmnd[tau]) tau++;
      tauEst = tau;
      break;
    }
  }
  if (tauEst < 0) return null;

  // Parabolic interpolation around the minimum.
  let refined = tauEst;
  if (tauEst > 1 && tauEst < tauMax) {
    const a = cmnd[tauEst - 1];
    const b = cmnd[tauEst];
    const c = cmnd[tauEst + 1];
    const denom = a - 2 * b + c;
    if (denom !== 0) refined = tauEst + (a - c) / (2 * denom);
  }
  return sampleRate / refined;
}

/** Median filter over voiced frames; NaN (unvoiced) frames stay NaN and are skipped in windows. */
export function medianSmooth(midi: Float64Array, window: number): Float64Array {
  const half = Math.floor(window / 2);
  const out = new Float64Array(midi.length);
  const buf: number[] = [];
  for (let i = 0; i < midi.length; i++) {
    if (Number.isNaN(midi[i])) {
      out[i] = NaN;
      continue;
    }
    buf.length = 0;
    for (let k = Math.max(0, i - half); k <= Math.min(midi.length - 1, i + half); k++) {
      if (!Number.isNaN(midi[k])) buf.push(midi[k]);
    }
    buf.sort((a, b) => a - b);
    out[i] = buf[Math.floor(buf.length / 2)];
  }
  return out;
}
