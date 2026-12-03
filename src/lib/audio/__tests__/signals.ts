/** Synthetic test signals. */

export function midiToHz(midi: number): number {
  return 440 * 2 ** ((midi - 69) / 12);
}

/** Deterministic PRNG so noisy tests are reproducible. */
function lcg(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

export interface ToneSpec {
  /** Hz, or 0 for silence. */
  hz: number;
  durationSec: number;
}

/**
 * Concatenate tones with continuous phase. Adds optional harmonics (voice-like)
 * and white noise at `noise` amplitude.
 */
export function render(
  tones: ToneSpec[],
  sampleRate: number,
  { amplitude = 0.5, harmonics = [1], noise = 0, seed = 1 } = {},
): Float32Array {
  const total = Math.round(tones.reduce((s, t) => s + t.durationSec, 0) * sampleRate);
  const out = new Float32Array(total);
  const rnd = lcg(seed);
  const norm = harmonics.reduce((s, h) => s + h, 0);
  let i = 0;
  let phase = 0;
  for (const t of tones) {
    const n = Math.round(t.durationSec * sampleRate);
    for (let k = 0; k < n && i < total; k++, i++) {
      let v = 0;
      if (t.hz > 0) {
        for (let h = 0; h < harmonics.length; h++) v += harmonics[h] * Math.sin((h + 1) * phase);
        v = (amplitude * v) / norm;
        phase += (2 * Math.PI * t.hz) / sampleRate;
      }
      out[i] = v + noise * (rnd() * 2 - 1);
    }
  }
  return out;
}
