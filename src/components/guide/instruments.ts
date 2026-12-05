/**
 * Offline-rendered piano and guitar notes (no samples, no downloads).
 * piano: additive partials with slight inharmonicity and per-partial decay plus a short hammer noise.
 * guitar: Karplus–Strong plucked string (a looping delay line with a low-pass in the feedback).
 * Parameters are rendering choices tuned by ear-less reasoning, not measured: 확인 필요 (청감 검증 전).
 */
export type Instrument = "piano" | "guitar";

const MAX_TAIL_SEC = 3;

function seededNoise(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return ((s >>> 0) / 0xffffffff) * 2 - 1;
  };
}

export function renderPiano(freq: number, sec: number, sampleRate: number): Float32Array {
  const len = Math.max(1, Math.floor(Math.min(sec + 0.3, MAX_TAIL_SEC) * sampleRate));
  const out = new Float32Array(len);
  const nyquist = sampleRate / 2;
  const B = 0.0004; // inharmonicity
  // Lower notes ring longer.
  const tau0 = 2.4 * Math.pow(261.6 / freq, 0.5);
  for (let k = 1; k <= 10; k++) {
    const f = k * freq * Math.sqrt(1 + B * k * k);
    if (f > Math.min(nyquist * 0.9, 9000)) break;
    const amp = 1 / Math.pow(k, 1.15);
    const tau = tau0 / (1 + 0.7 * (k - 1));
    const w = (2 * Math.PI * f) / sampleRate;
    for (let i = 0; i < len; i++) {
      const t = i / sampleRate;
      const attack = Math.min(1, t / 0.004);
      out[i] += amp * attack * Math.exp(-t / tau) * Math.sin(w * i);
    }
  }
  const noise = seededNoise(Math.round(freq * 100));
  const hammer = Math.floor(0.012 * sampleRate);
  for (let i = 0; i < Math.min(hammer, len); i++) out[i] += 0.25 * noise() * (1 - i / hammer);
  normalize(out, 0.5);
  return out;
}

export function renderGuitar(freq: number, sec: number, sampleRate: number): Float32Array {
  const len = Math.max(1, Math.floor(Math.min(sec + 0.5, MAX_TAIL_SEC) * sampleRate));
  const out = new Float32Array(len);
  const period = Math.max(2, Math.round(sampleRate / freq));
  const line = new Float32Array(period);
  const noise = seededNoise(Math.round(freq * 100) + 7);
  for (let i = 0; i < period; i++) line[i] = noise();
  const decay = 0.9965;
  let idx = 0;
  for (let i = 0; i < len; i++) {
    const cur = line[idx];
    const next = line[(idx + 1) % period];
    out[i] = cur;
    line[idx] = decay * 0.5 * (cur + next);
    idx = (idx + 1) % period;
  }
  normalize(out, 0.5);
  return out;
}

function normalize(buf: Float32Array, peak: number) {
  let max = 0;
  for (let i = 0; i < buf.length; i++) max = Math.max(max, Math.abs(buf[i]));
  if (max === 0) return;
  const g = peak / max;
  for (let i = 0; i < buf.length; i++) buf[i] *= g;
}

const cache = new Map<string, AudioBuffer>();

/** Cached AudioBuffer for one note; key is rounded so repeated pitches/durations share a buffer. */
export function instrumentBuffer(ctx: BaseAudioContext, inst: Instrument, midi: number, durationSec: number): AudioBuffer {
  const d = Math.round(durationSec * 10) / 10;
  const key = `${ctx.sampleRate}|${inst}|${midi}|${d}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const freq = 440 * Math.pow(2, (midi - 69) / 12);
  const data = inst === "piano" ? renderPiano(freq, d, ctx.sampleRate) : renderGuitar(freq, d, ctx.sampleRate);
  const buf = ctx.createBuffer(1, data.length, ctx.sampleRate);
  buf.copyToChannel(data as Float32Array<ArrayBuffer>, 0);
  cache.set(key, buf);
  return buf;
}
