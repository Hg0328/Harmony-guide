import { describe, expect, it } from "vitest";
import type { Note } from "@/lib/types";
import { accompanimentNotes, chooseChords } from "./chords";

const BPM = 120; // beat = 0.5 s, 2-beat window = 1 s
const n = (sec: number, dur: number, midi: number): Note => ({ startSec: sec, durationSec: dur, midi });

describe("chooseChords", () => {
  it("returns nothing for empty input or bad bpm", () => {
    expect(chooseChords([], "C major", BPM)).toEqual([]);
    expect(chooseChords([n(0, 1, 60)], "C major", 0)).toEqual([]);
  });

  it("picks C, F, G, C for a melody outlining those triads", () => {
    const notes = [n(0, 1, 64), n(1, 1, 69), n(2, 1, 62), n(3, 1, 60)]; // E | A (F chord) | D (G chord) | C
    const names = chooseChords(notes, "C major", BPM).map((c) => c.name);
    expect(names).toEqual(["C", "F", "G", "C"]);
  });

  it("spells chords in the key (G major -> D, Em)", () => {
    const notes = [n(0, 1, 67), n(1, 1, 71), n(2, 1, 66), n(3, 1, 67)];
    const names = chooseChords(notes, "G major", BPM).map((c) => c.name);
    expect(names[0]).toBe("G");
    expect(names).toContain("D");
  });

  it("uses a minor tonic chord in a minor key", () => {
    const names = chooseChords([n(0, 1, 69), n(1, 1, 72), n(2, 1, 64)], "A minor", BPM).map((c) => c.name);
    expect(names[0]).toBe("Am");
  });

  it("builds closed-position triads with a bass an octave lower", () => {
    const [c] = chooseChords([n(0, 1, 60)], "C major", BPM);
    expect(c.midis).toEqual([48, 52, 55]);
    expect(c.bass).toBe(36);
  });

  it("is deterministic", () => {
    const notes = [n(0, 1, 64), n(1, 1, 69), n(2, 1, 62)];
    expect(chooseChords(notes, "C major", BPM)).toEqual(chooseChords(notes, "C major", BPM));
  });
});

describe("accompanimentNotes", () => {
  it("plays a bass note per window and a chord every beat", () => {
    const chords = chooseChords([n(0, 2, 60)], "C major", BPM); // two 1-s windows
    const notes = accompanimentNotes(chords, BPM, "piano");
    // per window: 1 bass + 2 beats * 3 chord notes
    expect(notes).toHaveLength(chords.length * (1 + 2 * 3));
    expect(notes.filter((x) => x.midi === 36)).toHaveLength(chords.length);
  });
  it("staggers guitar strums", () => {
    const chords = chooseChords([n(0, 1, 60)], "C major", BPM);
    const starts = accompanimentNotes(chords, BPM, "guitar")
      .filter((x) => x.midi >= 48)
      .slice(0, 3)
      .map((x) => x.startSec);
    expect(starts[1]).toBeGreaterThan(starts[0]);
  });
});
