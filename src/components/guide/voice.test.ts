import { describe, expect, it } from "vitest";
import type { HarmonyPart, Melody } from "@/lib/types";
import { applyLyricsToParts, assignLyrics, splitLyrics, vowelFor } from "./voice";

describe("vowelFor", () => {
  it("maps Hangul medial vowels", () => {
    expect(vowelFor("가")).toBe("a");
    expect(vowelFor("너")).toBe("o");
    expect(vowelFor("두")).toBe("u");
    expect(vowelFor("리")).toBe("i");
    expect(vowelFor("에")).toBe("e");
  });
  it("uses the first vowel letter of Latin syllables", () => {
    expect(vowelFor("Twin")).toBe("i");
    expect(vowelFor("kle")).toBe("e");
    expect(vowelFor("sky")).toBe("i");
  });
  it("defaults to a", () => {
    expect(vowelFor(undefined)).toBe("a");
    expect(vowelFor("mm")).toBe("a");
  });
});

describe("splitLyrics", () => {
  it("splits Hangul per character and Latin per word/hyphen", () => {
    expect(splitLyrics("반짝 반짝, 작은 별")).toEqual(["반", "짝", "반", "짝", "작", "은", "별"]);
    expect(splitLyrics("Twin-kle twin-kle\nlit-tle star")).toEqual([
      "Twin", "kle", "twin", "kle", "lit", "tle", "star",
    ]);
  });
  it("ignores empty input", () => {
    expect(splitLyrics("  \n ")).toEqual([]);
  });
});

describe("lyric assignment", () => {
  const notes = [0, 1, 2].map((i) => ({ startSec: i, durationSec: 1, midi: 60 + i }));
  const melody: Melody = { id: "m", title: "m", source: "upload", notes };
  it("assigns in order and leaves extra notes alone", () => {
    expect(assignLyrics(notes, ["a", "b"]).map((n) => n.lyric)).toEqual(["a", "b", undefined]);
  });
  it("applies melody syllables to all parts", () => {
    const parts: HarmonyPart[] = [
      { role: "melody", label: "1", notes },
      { role: "third-below", label: "2", notes: notes.map((n) => ({ ...n, midi: n.midi - 4 })) },
    ];
    const out = applyLyricsToParts(parts, melody, ["가", "나", "다"]);
    expect(out[1].notes.map((n) => n.lyric)).toEqual(["가", "나", "다"]);
    expect(parts[0].notes[0].lyric).toBeUndefined(); // input is not mutated
  });
});
