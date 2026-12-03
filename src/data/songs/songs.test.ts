import { describe, expect, it } from "vitest";
import { songLibrary } from "./index";

describe("song library", () => {
  it("holds 4 to 6 songs with unique ids", () => {
    expect(songLibrary.length).toBeGreaterThanOrEqual(4);
    expect(songLibrary.length).toBeLessThanOrEqual(6);
    expect(new Set(songLibrary.map((s) => s.id)).size).toBe(songLibrary.length);
  });

  for (const song of songLibrary) {
    describe(song.title, () => {
      it("has library source, key and bpm", () => {
        expect(song.source).toBe("library");
        expect(song.key).toMatch(/major|minor/);
        expect(song.bpm).toBeGreaterThan(0);
      });

      it("has notes sorted by start time without overlap", () => {
        expect(song.notes.length).toBeGreaterThan(0);
        for (let i = 1; i < song.notes.length; i++) {
          const prev = song.notes[i - 1];
          const cur = song.notes[i];
          expect(cur.startSec).toBeGreaterThanOrEqual(prev.startSec);
          expect(cur.startSec).toBeGreaterThanOrEqual(prev.startSec + prev.durationSec - 1e-9);
        }
      });

      it("has positive durations and total length", () => {
        for (const n of song.notes) expect(n.durationSec).toBeGreaterThan(0);
        const last = song.notes[song.notes.length - 1];
        expect(last.startSec + last.durationSec).toBeGreaterThan(0);
      });

      it("keeps MIDI within 36..96 and gives every note a lyric", () => {
        for (const n of song.notes) {
          expect(Number.isInteger(n.midi)).toBe(true);
          expect(n.midi).toBeGreaterThanOrEqual(36);
          expect(n.midi).toBeLessThanOrEqual(96);
          expect(n.lyric).toBeTruthy();
        }
      });
    });
  }
});
