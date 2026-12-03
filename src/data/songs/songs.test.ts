import { describe, expect, it } from "vitest";
import { fromBeats } from "./encode";
import { songLibrary } from "./index";

const EPS = 1e-5;

describe("fromBeats", () => {
  it("converts beats to seconds and skips rests", () => {
    const notes = fromBeats(120, [[60, 1, "a"], [null, 1], [62, 2]]);
    expect(notes).toEqual([
      { startSec: 0, durationSec: 0.5, midi: 60, lyric: "a" },
      { startSec: 1, durationSec: 1, midi: 62 },
    ]);
  });
});

describe("song library", () => {
  it("has 4–6 songs with unique ids", () => {
    expect(songLibrary.length).toBeGreaterThanOrEqual(4);
    expect(songLibrary.length).toBeLessThanOrEqual(6);
    expect(new Set(songLibrary.map((s) => s.id)).size).toBe(songLibrary.length);
  });

  describe.each(songLibrary.map((s) => [s.id, s] as const))("%s", (_id, song) => {
    it("is a library melody with key and bpm", () => {
      expect(song.source).toBe("library");
      expect(song.key).toMatch(/^[A-G][#b]? (major|minor)$/);
      expect(song.bpm).toBeGreaterThan(0);
      expect(song.title.length).toBeGreaterThan(0);
      expect(song.notes.length).toBeGreaterThan(0);
    });

    it("has notes sorted by start time without overlaps", () => {
      for (let i = 1; i < song.notes.length; i++) {
        const prev = song.notes[i - 1];
        const cur = song.notes[i];
        expect(cur.startSec).toBeGreaterThan(prev.startSec);
        expect(cur.startSec + EPS).toBeGreaterThanOrEqual(prev.startSec + prev.durationSec);
      }
      expect(song.notes[0].startSec).toBeGreaterThanOrEqual(0);
    });

    it("has positive durations and integer MIDI within 36–96", () => {
      for (const n of song.notes) {
        expect(n.durationSec).toBeGreaterThan(0);
        expect(Number.isInteger(n.midi)).toBe(true);
        expect(n.midi).toBeGreaterThanOrEqual(36);
        expect(n.midi).toBeLessThanOrEqual(96);
      }
    });

    it("has lyrics on most notes (slurred notes may omit them)", () => {
      const withLyric = song.notes.filter((n) => n.lyric).length;
      expect(withLyric / song.notes.length).toBeGreaterThan(0.8);
      expect(song.notes[0].lyric).toBeTruthy();
    });
  });
});
