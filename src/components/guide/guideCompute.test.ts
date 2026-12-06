import { describe, expect, it } from "vitest";
import { songLibrary } from "@/data/songs";
import type { Melody } from "@/lib/types";
import { computeGuide, type GuideSettings } from "./guideCompute";

const base = (melody: Melody): GuideSettings => ({
  melody,
  singers: 3,
  preset: "below",
  ranges: [null, null, null],
  voiceTypes: [null, null, null],
  transpose: 0,
  keyOverride: null,
});

const twinkle = songLibrary[0];
const lowMelody: Melody = {
  id: "low",
  title: "low",
  source: "upload",
  key: "C major",
  bpm: 120,
  notes: [48, 50, 52, 50, 48, 52, 53, 48].map((midi, i) => ({ startSec: i * 0.5, durationSec: 0.5, midi })),
};

describe("computeGuide", () => {
  it("returns the harmonized parts, chords and flags", () => {
    const r = computeGuide(base(twinkle));
    if (r.kind !== "ok") throw new Error("expected ok");
    expect(r.out.parts).toHaveLength(3);
    expect(r.out.chords.length).toBeGreaterThan(0);
    expect(r.out.lead.fits).toBe(true);
  });

  it("regenerates in a new key when the user picks one", () => {
    const a = computeGuide(base(twinkle));
    const b = computeGuide({ ...base(twinkle), keyOverride: "G major" });
    if (a.kind !== "ok" || b.kind !== "ok") throw new Error("expected ok");
    expect(a.out.key).toBe("C major");
    expect(b.out.key).toBe("G major");
    // F becomes F# in G major, so the melody is re-cleaned and the progression is rebuilt
    expect(a.out.cleaned.snapped).toBe(0);
    expect(b.out.cleaned.snapped).toBeGreaterThan(0);
    expect(b.out.chords.map((c) => c.symbol)).not.toEqual(a.out.chords.map((c) => c.symbol));
  });

  it("regenerates transposed when a lead suggestion is chosen", () => {
    const first = computeGuide({ ...base(lowMelody), singers: 2 });
    if (first.kind !== "ok") throw new Error("expected ok");
    expect(first.out.lead.fits).toBe(false);
    const pick = first.out.lead.suggestions[0];
    const second = computeGuide({ ...base(lowMelody), singers: 2, transpose: pick.semitones });
    if (second.kind !== "ok") throw new Error("expected ok");
    expect(second.out.lead.fits).toBe(true);
    expect(second.out.key).toBe(pick.key);
    expect(second.out.parts[0].notes[0].midi).toBe(lowMelody.notes[0].midi + pick.semitones);
  });

  it("reports a changed layout and the origin of each range", () => {
    const r = computeGuide({ ...base(twinkle), voiceTypes: ["soprano", "soprano", "alto"] });
    if (r.kind !== "ok") throw new Error("expected ok");
    expect(r.out.layout.adjusted).toBe(true);
    expect(r.out.rangeSources).toEqual(["voice-type", "voice-type", "voice-type"]);
  });

  it("falls back to the melody line when the harmonizer throws", () => {
    const r = computeGuide({ ...base(twinkle), singers: 9 });
    expect(r.kind).toBe("error");
    if (r.kind === "error") expect(r.parts[0].notes).toHaveLength(twinkle.notes.length);
  });
});
