import { describe, expect, it } from "vitest";
import type { HarmonyRequest, Melody, Note } from "../types";
import { detectKey, harmonize, parseKey } from "./index";
import { diatonicInterval } from "./scale";

function notesOf(midis: number[], dur = 0.5): Note[] {
  return midis.map((midi, i) => ({ startSec: i * dur, durationSec: dur, midi }));
}

function melodyOf(midis: number[], key?: string, dur?: number): Melody {
  return { id: "t", title: "test", source: "library", key, notes: notesOf(midis, dur) };
}

const C_MAJOR_SCALE = [60, 62, 64, 65, 67, 69, 71, 72];
const NOTE_NAMES = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];
const names = (notes: Note[]) => notes.map((n) => NOTE_NAMES[n.midi % 12]);

describe("key handling", () => {
  it("parses declared keys", () => {
    expect(parseKey("G major")).toMatchObject({ tonic: 7, mode: "major", name: "G major" });
    expect(parseKey("Bb minor")).toMatchObject({ tonic: 10, mode: "minor" });
    expect(parseKey("F#m")).toMatchObject({ tonic: 6, mode: "minor" });
    expect(parseKey("not a key")).toBeNull();
  });

  it("detects G major from a G-major melody", () => {
    // G major scale up and down, tonic and dominant held longer.
    const notes: Note[] = [
      { startSec: 0, durationSec: 1, midi: 67 },
      ...notesOf([69, 71, 72, 74, 76, 78], 0.5).map((n) => ({ ...n, startSec: n.startSec + 1 })),
      { startSec: 4, durationSec: 1, midi: 79 },
      { startSec: 5, durationSec: 1, midi: 74 },
      { startSec: 6, durationSec: 2, midi: 67 },
    ];
    expect(detectKey(notes).name).toBe("G major");
    expect(harmonize({ melody: { ...melodyOf([]), notes }, singers: 2 }).key).toBe("G major");
  });

  it("detects C major from the C-major scale", () => {
    expect(detectKey(notesOf(C_MAJOR_SCALE)).name).toBe("C major");
  });

  it("detects A minor from an A-minor melody", () => {
    expect(detectKey(notesOf([69, 72, 71, 69, 64, 69, 72, 76, 74, 72, 71, 69], 0.5)).name).toBe("A minor");
  });
});

describe("diatonic intervals", () => {
  it("C-major scale, 3rd above → E F G A B C D E", () => {
    const result = harmonize({ melody: melodyOf(C_MAJOR_SCALE, "C major"), singers: 2 });
    expect(result.parts[1].role).toBe("third-above");
    expect(names(result.parts[1].notes)).toEqual(["E", "F", "G", "A", "B", "C", "D", "E"]);
    expect(result.parts[1].notes.map((n) => n.midi)).toEqual([64, 65, 67, 69, 71, 72, 74, 76]);
  });

  it("3rd below, 6th below and 5th below follow the scale", () => {
    const key = parseKey("C major")!;
    expect(diatonicInterval(60, -2, key)).toBe(57); // C → A
    expect(diatonicInterval(60, -5, key)).toBe(52); // C → E (6th below)
    expect(diatonicInterval(60, -4, key)).toBe(53); // C → F (5th below)
    expect(diatonicInterval(62, 2, key)).toBe(65); // D → F (minor 3rd)
  });

  it("harmonises chromatic notes with a consonant interval", () => {
    const key = parseKey("C major")!;
    expect(diatonicInterval(66, 2, key)).toBe(69); // F# → A (minor 3rd)
    expect(diatonicInterval(63, 2, key)).toBe(67); // Eb → G (major 3rd)
    expect(diatonicInterval(66, -4, key)).toBe(59); // F# → B (perfect 5th below)
  });
});

describe("voice assignment", () => {
  const melody = melodyOf(C_MAJOR_SCALE, "C major");

  it.each([
    [2, ["melody", "third-above"]],
    [3, ["melody", "third-above", "sixth-below"]],
    [4, ["melody", "third-above", "sixth-below", "bass"]],
  ] as const)("%i singers → %i parts", (singers, roles) => {
    const result = harmonize({ melody, singers });
    expect(result.parts).toHaveLength(singers);
    expect(result.parts.map((p) => p.role)).toEqual(roles);
  });

  it("labels parts by singer and role", () => {
    const labels = harmonize({ melody, singers: 4 }).parts.map((p) => p.label);
    expect(labels).toEqual([
      "Singer 1 – Melody",
      "Singer 2 – 3rd above",
      "Singer 3 – 6th below",
      "Singer 4 – Bass",
    ]);
  });

  it("parallel parts keep the melody's timing", () => {
    const result = harmonize({ melody, singers: 3 });
    for (const part of result.parts.slice(1, 3)) {
      expect(part.notes.map((n) => [n.startSec, n.durationSec])).toEqual(
        melody.notes.map((n) => [n.startSec, n.durationSec]),
      );
    }
  });

  it("parts never cross the melody", () => {
    const result = harmonize({ melody, singers: 4 });
    const mel = result.parts[0].notes.map((n) => n.midi);
    result.parts[1].notes.forEach((n, i) => expect(n.midi).toBeGreaterThan(mel[i]));
    result.parts[2].notes.forEach((n, i) => expect(n.midi).toBeLessThan(mel[i]));
    for (const b of result.parts[3].notes) {
      const overlapping = result.parts[0].notes.filter(
        (m) => m.startSec < b.startSec + b.durationSec && m.startSec + m.durationSec > b.startSec,
      );
      for (const m of overlapping) expect(b.midi).toBeLessThan(m.midi);
    }
  });

  it("bass uses I/IV/V/vi roots", () => {
    const bass = harmonize({ melody, singers: 4 }).parts[3].notes;
    for (const n of bass) expect(["C", "F", "G", "A"]).toContain(NOTE_NAMES[n.midi % 12]);
  });
});

describe("range fitting", () => {
  it("shifts a part by octaves into the singer's range", () => {
    // 3rd above C4 scale is E4–E5; singer 2 can only sing E5–E6.
    const result = harmonize({
      melody: melodyOf(C_MAJOR_SCALE, "C major"),
      singers: 2,
      ranges: [[55, 80], [76, 88]],
    });
    const part = result.parts[1].notes.map((n) => n.midi);
    expect(part).toEqual([76, 77, 79, 81, 83, 84, 86, 88]);
    part.forEach((p) => expect(p >= 76 && p <= 88).toBe(true));
  });

  it("falls back to a 3rd below when a 3rd above is out of range", () => {
    // Singer 2 can't go above the melody at all.
    const result = harmonize({
      melody: melodyOf(C_MAJOR_SCALE, "C major"),
      singers: 2,
      ranges: [[60, 72], [50, 66]],
    });
    expect(result.parts[1].role).toBe("third-below");
    expect(result.parts[1].label).toBe("Singer 2 – 3rd below");
    expect(names(result.parts[1].notes)).toEqual(["A", "B", "C", "D", "E", "F", "G", "A"]);
  });

  it("uses 3rd below + 5th below for 3 singers when that fits better", () => {
    const result = harmonize({
      melody: melodyOf(C_MAJOR_SCALE, "C major"),
      singers: 3,
      ranges: [[60, 72], [50, 66], [45, 64]],
    });
    expect(result.parts.map((p) => p.role)).toEqual(["melody", "third-below", "fifth-below"]);
  });

  it("keeps notes within range and avoids leaps over an octave where possible", () => {
    // Wide melody (two octaves) against a narrow range forces per-note shifts.
    const wide = [60, 64, 67, 72, 76, 79, 84, 79, 76, 72, 67, 64, 60];
    const range: [number, number] = [64, 79];
    const result = harmonize({ melody: melodyOf(wide, "C major"), singers: 2, ranges: [[55, 90], range] });
    const part = result.parts[1].notes.map((n) => n.midi);
    // Every note that can sit in range without crossing does so.
    part.forEach((p, i) => {
      if (wide[i] < range[1]) expect(p).toBeGreaterThanOrEqual(range[0]);
      expect(p).toBeLessThanOrEqual(Math.max(range[1], wide[i] + 4));
    });
    for (let i = 1; i < part.length; i++) {
      expect(Math.abs(part[i] - part[i - 1])).toBeLessThanOrEqual(Math.max(12, Math.abs(wide[i] - wide[i - 1])));
    }
  });
});

describe("edge cases", () => {
  it("empty melody → empty parts, still one per singer", () => {
    const result = harmonize({ melody: melodyOf([]), singers: 4 });
    expect(result.key).toBe("C major");
    expect(result.parts).toHaveLength(4);
    for (const p of result.parts) expect(p.notes).toEqual([]);
  });

  it("is deterministic and does not mutate the request", () => {
    const req: HarmonyRequest = {
      melody: melodyOf([67, 69, 71, 72, 74, 66, 67, 64, 62, 67]),
      singers: 4,
      ranges: [[55, 79], [60, 84], [48, 72], [36, 60]],
    };
    const snapshot = JSON.stringify(req);
    const a = harmonize(req);
    const b = harmonize(req);
    expect(a).toEqual(b);
    expect(JSON.stringify(req)).toBe(snapshot);
  });

  it("keeps the declared key when it parses", () => {
    expect(harmonize({ melody: melodyOf(C_MAJOR_SCALE, "A minor"), singers: 2 }).key).toBe("A minor");
  });
});
