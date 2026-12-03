import { describe, expect, it } from "vitest";
import { analyzeSamples } from "./analyze";
import { AudioError, extractMelody } from "./index";
import { MAX_FILE_BYTES } from "./constants";

const SR = 22050;

function tone(freq: number, sec: number): Float32Array {
  const out = new Float32Array(Math.round(sec * SR));
  for (let i = 0; i < out.length; i++) out[i] = 0.5 * Math.sin((2 * Math.PI * freq * i) / SR);
  return out;
}
const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);
function concat(parts: Float32Array[]): Float32Array {
  const out = new Float32Array(parts.reduce((s, p) => s + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

describe("analyzeSamples", () => {
  it("maps a 440 Hz sine to MIDI 69", async () => {
    const { notes } = await analyzeSamples(tone(440, 1), SR);
    expect(notes).toHaveLength(1);
    expect(notes[0].midi).toBe(69);
    expect(notes[0].durationSec).toBeGreaterThan(0.8);
  });

  it("extracts a stepped C major scale exactly", async () => {
    const scale = [60, 62, 64, 65, 67, 69, 71, 72];
    const { notes, key, bpm } = await analyzeSamples(
      concat(scale.map((m) => tone(hz(m), 0.5))),
      SR,
    );
    expect(notes.map((n) => n.midi)).toEqual(scale);
    notes.forEach((n, i) => {
      expect(Math.abs(n.startSec - i * 0.5)).toBeLessThan(0.06);
      expect(Math.abs(n.durationSec - 0.5)).toBeLessThan(0.08);
    });
    expect(key).toBe("C major");
    expect(Math.abs((bpm ?? 0) - 120)).toBeLessThanOrEqual(5); // 0.5 s onset spacing, approximate
  });

  it("returns no notes for silence", async () => {
    const { notes, key } = await analyzeSamples(new Float32Array(SR * 2), SR);
    expect(notes).toEqual([]);
    expect(key).toBeUndefined();
  });

  it("splits repeated same-pitch notes separated by a silence gap", async () => {
    const sig = concat([tone(hz(60), 0.4), new Float32Array(SR * 0.2), tone(hz(60), 0.4)]);
    const { notes } = await analyzeSamples(sig, SR);
    expect(notes.map((n) => n.midi)).toEqual([60, 60]);
  });

  it("detects a minor key", async () => {
    // A natural minor phrase emphasising A, C, E
    const seq = [69, 72, 76, 72, 71, 67, 69, 64, 69, 72, 69];
    const { key } = await analyzeSamples(concat(seq.map((m) => tone(hz(m), 0.4))), SR);
    expect(key).toBe("A minor");
  });

  it("reports progress within 0..1", async () => {
    const seen: number[] = [];
    await analyzeSamples(tone(440, 1), SR, { onProgress: (p) => seen.push(p), yieldEvery: 100 });
    expect(Math.min(...seen)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...seen)).toBe(1);
  });
});

describe("extractMelody errors", () => {
  it("rejects oversized files with a coded error", async () => {
    const big = { size: MAX_FILE_BYTES + 1 } as unknown as Blob;
    await expect(extractMelody(big)).rejects.toMatchObject({ code: "FILE_TOO_LARGE" });
  });
  it("rejects empty files", async () => {
    const err = await extractMelody(new Blob([])).catch((e) => e);
    expect(err).toBeInstanceOf(AudioError);
    expect(err.code).toBe("FILE_EMPTY");
  });
});
