/**
 * YIN fundamental-frequency estimator (de Cheveigné & Kawahara, 2002), plain TS.
 * Pure: operates on Float32Array + sampleRate, no Web Audio, runs in Node/Worker.
 */

export interface PitchTrackOptions {
  /** Lowest detectable f0 in Hz. Default 65 (≈ C2). */
  minHz: number;
  /** Highest detectable f0 in Hz. Default 1050 (≈ C6). */
  maxHz: number;
  /** Integration window length in seconds. Default 0.032. */
  windowSec: number;
  /** Hop between frames in seconds. Default 0.016. */
  hopSec: number;
  /** YIN absolute threshold on the cumulative-mean-normalised difference. Default 0.15. */
  threshold: number;
}

export const DEFAULT_PITCH_OPTIONS: PitchTrackOptions = {
  minHz: 65,
  maxHz: 1050,
  windowSec: 0.032,
  hopSec: 0.016,
  threshold: 0.15,
};

export interface PitchFrame {
  /** Centre of the analysis window, seconds from signal start. */
  timeSec: number;
  /** Estimated f0 in Hz (best candidate even if aperiodic; 0 if none). */
  hz: number;
  /** YIN aperiodicity (CMND minimum), 0 = perfectly periodic, ~1 = noise. */
  aperiodicity: number;
  /** RMS of the integration window. Used later for the energy voicing gate. */
  rms: number;
}

export interface FrameGeometry {
  windowSize: number;
  hopSize: number;
  tauMin: number;
  tauMax: number;
  frameCount: number;
}

export function frameGeometry(
  length: number,
  sampleRate: number,
  opts: PitchTrackOptions = DEFAULT_PITCH_OPTIONS,
): FrameGeometry {
  const windowSize = Math.max(1, Math.round(opts.windowSec * sampleRate));
  const hopSize = Math.max(1, Math.round(opts.hopSec * sampleRate));
  const tauMin = Math.max(2, Math.floor(sampleRate / opts.maxHz));
  const tauMax = Math.max(tauMin + 1, Math.ceil(sampleRate / opts.minHz));
  const span = windowSize + tauMax + 1;
  const frameCount = length < span ? 0 : Math.floor((length - span) / hopSize) + 1;
  return { windowSize, hopSize, tauMin, tauMax, frameCount };
}

/**
 * Analyse frames [startFrame, endFrame) of `samples`. Splitting the range lets
 * callers process long signals in chunks and report progress between them.
 */
export function trackPitchRange(
  samples: Float32Array,
  sampleRate: number,
  startFrame: number,
  endFrame: number,
  opts: PitchTrackOptions = DEFAULT_PITCH_OPTIONS,
): PitchFrame[] {
  const g = frameGeometry(samples.length, sampleRate, opts);
  const end = Math.min(endFrame, g.frameCount);
  const diff = new Float32Array(g.tauMax + 2);
  const cmnd = new Float32Array(g.tauMax + 2);
  const out: PitchFrame[] = [];

  for (let f = Math.max(0, startFrame); f < end; f++) {
    const offset = f * g.hopSize;
    out.push(analyseFrame(samples, offset, sampleRate, g, opts.threshold, diff, cmnd));
  }
  return out;
}

/** Analyse every frame of `samples` in one call. */
export function trackPitch(
  samples: Float32Array,
  sampleRate: number,
  opts: PitchTrackOptions = DEFAULT_PITCH_OPTIONS,
): PitchFrame[] {
  const g = frameGeometry(samples.length, sampleRate, opts);
  return trackPitchRange(samples, sampleRate, 0, g.frameCount, opts);
}

function analyseFrame(
  x: Float32Array,
  offset: number,
  sampleRate: number,
  g: FrameGeometry,
  threshold: number,
  diff: Float32Array,
  cmnd: Float32Array,
): PitchFrame {
  const { windowSize: W, tauMin, tauMax } = g;
  const timeSec = (offset + W / 2) / sampleRate;

  let energy = 0;
  for (let j = 0; j < W; j++) energy += x[offset + j] * x[offset + j];
  const rms = Math.sqrt(energy / W);
  if (energy === 0) return { timeSec, hz: 0, aperiodicity: 1, rms: 0 };

  // Step 2: difference function d(tau).
  diff[0] = 0;
  for (let tau = 1; tau <= tauMax; tau++) {
    let s = 0;
    for (let j = 0; j < W; j++) {
      const d = x[offset + j] - x[offset + j + tau];
      s += d * d;
    }
    diff[tau] = s;
  }

  // Step 3: cumulative mean normalised difference d'(tau).
  cmnd[0] = 1;
  let running = 0;
  for (let tau = 1; tau <= tauMax; tau++) {
    running += diff[tau];
    cmnd[tau] = running > 0 ? (diff[tau] * tau) / running : 1;
  }

  // Step 4: absolute threshold — first dip below threshold, then walk to its local minimum.
  let best = -1;
  for (let tau = tauMin; tau <= tauMax; tau++) {
    if (cmnd[tau] < threshold) {
      while (tau + 1 <= tauMax && cmnd[tau + 1] < cmnd[tau]) tau++;
      best = tau;
      break;
    }
  }
  // No dip under threshold: keep the global minimum as an (aperiodic) candidate.
  if (best < 0) {
    best = tauMin;
    for (let tau = tauMin + 1; tau <= tauMax; tau++) if (cmnd[tau] < cmnd[best]) best = tau;
  }
  const aperiodicity = cmnd[best];

  // Step 5: parabolic interpolation around the chosen lag.
  let refined = best;
  if (best > 1 && best < tauMax) {
    const a = cmnd[best - 1];
    const b = cmnd[best];
    const c = cmnd[best + 1];
    const denom = a - 2 * b + c;
    if (denom > 0) refined = best + (0.5 * (a - c)) / denom;
  }

  return { timeSec, hz: sampleRate / refined, aperiodicity, rms };
}
