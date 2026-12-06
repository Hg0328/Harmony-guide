import { describe, expect, it } from "vitest";
import { renderGuitar, renderPiano } from "./instruments";

const SR = 22050;

function peakFreq(x: Float32Array, from: number, len: number): number {
  // autocorrelation pitch estimate over lags for 80..1000 Hz
  let best = 0;
  let bestLag = 0;
  for (let lag = Math.floor(SR / 1000); lag <= Math.floor(SR / 80); lag++) {
    let sum = 0;
    for (let i = from; i < from + len; i++) sum += x[i] * x[i + lag];
    if (sum > best) {
      best = sum;
      bestLag = lag;
    }
  }
  return SR / bestLag;
}

describe("instruments", () => {
  it("piano is non-silent, bounded and near the requested pitch", () => {
    const x = renderPiano(220, 1, SR);
    expect(Math.max(...x.map(Math.abs))).toBeLessThanOrEqual(0.5001);
    expect(Math.abs(peakFreq(x, 2000, 4000) - 220)).toBeLessThan(15);
  });
  it("guitar is non-silent, bounded and near the requested pitch", () => {
    const x = renderGuitar(220, 1, SR);
    expect(Math.max(...x.map(Math.abs))).toBeLessThanOrEqual(0.5001);
    expect(Math.abs(peakFreq(x, 4000, 4000) - 220)).toBeLessThan(25);
  });
  it("notes decay over time", () => {
    for (const x of [renderPiano(261.6, 2, SR), renderGuitar(261.6, 2, SR)]) {
      const rms = (a: number, b: number) => Math.sqrt(x.slice(a, b).reduce((s, v) => s + v * v, 0) / (b - a));
      expect(rms(SR * 1.5, SR * 1.6)).toBeLessThan(rms(SR * 0.05, SR * 0.15));
    }
  });
  it("is deterministic", () => {
    expect(renderGuitar(330, 0.5, SR)).toEqual(renderGuitar(330, 0.5, SR));
  });
});
