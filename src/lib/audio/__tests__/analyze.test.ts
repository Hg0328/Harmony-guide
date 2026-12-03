import { describe, expect, it } from "vitest";
import { analyzeSamples, analyzeSamplesChunked } from "../analyze";
import { trackPitch } from "../dsp/yin";
import { midiToHz, render } from "./signals";

const SR = 16_000;
const C_MAJOR_SCALE = [60, 62, 64, 65, 67, 69, 71, 72];

describe("YIN pitch tracking", () => {
  it("tracks a 440 Hz sine within 1 Hz", () => {
    const x = render([{ hz: 440, durationSec: 0.5 }], SR);
    const frames = trackPitch(x, SR);
    expect(frames.length).toBeGreaterThan(10);
    for (const f of frames) {
      expect(f.aperiodicity).toBeLessThan(0.15);
      expect(Math.abs(f.hz - 440)).toBeLessThan(1);
    }
  });

  it("returns no frames for a signal shorter than one analysis span", () => {
    expect(trackPitch(new Float32Array(100), SR)).toEqual([]);
  });
});

describe("analyzeSamples", () => {
  it("440 Hz sine → one note, MIDI 69", () => {
    const x = render([{ hz: 440, durationSec: 1 }], SR);
    const { notes } = analyzeSamples(x, SR);
    expect(notes).toHaveLength(1);
    expect(notes[0].midi).toBe(69);
    expect(notes[0].durationSec).toBeGreaterThan(0.85);
  });

  it("440 Hz works at 44.1 kHz too (core is sample-rate agnostic)", () => {
    const sr = 44_100;
    const { notes } = analyzeSamples(render([{ hz: 440, durationSec: 0.6 }], sr), sr);
    expect(notes.map((n) => n.midi)).toEqual([69]);
  });

  it("stepped C-major scale → C4 D4 E4 F4 G4 A4 B4 C5 with plausible timing", () => {
    const step = 0.4;
    const x = render(
      C_MAJOR_SCALE.map((m) => ({ hz: midiToHz(m), durationSec: step })),
      SR,
    );
    const { notes } = analyzeSamples(x, SR);
    expect(notes.map((n) => n.midi)).toEqual(C_MAJOR_SCALE);
    notes.forEach((n, i) => {
      expect(Math.abs(n.startSec - i * step)).toBeLessThan(0.05);
    });
  });

  it("voice-like harmonics + noise, with rests between notes", () => {
    const tones = [
      { hz: midiToHz(67), durationSec: 0.35 },
      { hz: 0, durationSec: 0.15 },
      { hz: midiToHz(67), durationSec: 0.35 },
      { hz: 0, durationSec: 0.15 },
      { hz: midiToHz(71), durationSec: 0.35 },
      { hz: 0, durationSec: 0.15 },
      { hz: midiToHz(74), durationSec: 0.5 },
    ];
    const x = render(tones, SR, { harmonics: [1, 0.6, 0.3, 0.15], noise: 0.01, seed: 7 });
    const { notes } = analyzeSamples(x, SR);
    // The two G4s are separated by a 150 ms rest, longer than maxGapSec, so they stay separate.
    expect(notes.map((n) => n.midi)).toEqual([67, 67, 71, 74]);
  });

  it("silence → no notes, no key, no bpm", () => {
    const result = analyzeSamples(new Float32Array(SR), SR);
    expect(result).toEqual({ notes: [], key: undefined, bpm: undefined });
  });

  it("low-level white noise → no notes", () => {
    const x = render([{ hz: 0, durationSec: 1 }], SR, { noise: 0.05, seed: 3 });
    expect(analyzeSamples(x, SR).notes).toEqual([]);
  });

  it("reports monotonically increasing progress ending at 1", () => {
    const x = render([{ hz: 440, durationSec: 1 }], SR);
    const seen: number[] = [];
    analyzeSamples(x, SR, (p) => seen.push(p), { chunkFrames: 8 });
    expect(seen.length).toBeGreaterThan(3);
    expect(seen.at(-1)).toBe(1);
    for (let i = 1; i < seen.length; i++) expect(seen[i]).toBeGreaterThanOrEqual(seen[i - 1]);
  });

  it("chunked async variant matches the synchronous result", async () => {
    const x = render(
      C_MAJOR_SCALE.map((m) => ({ hz: midiToHz(m), durationSec: 0.3 })),
      SR,
    );
    const sync = analyzeSamples(x, SR);
    const chunked = await analyzeSamplesChunked(x, SR, undefined, { chunkFrames: 16 });
    expect(chunked).toEqual(sync);
  });
});
