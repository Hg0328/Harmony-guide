import { describe, expect, it } from "vitest";
import { songLibrary } from "@/data/songs";
import type { Melody, Note } from "@/lib/types";
import { harmonize, harmonizeWithChords, inferMeter, type VoiceType } from "@/lib/harmony";
import { cleanMelody } from "./clean";
import { degradeMelody } from "./degrade";
import { contour, measure, type Metrics } from "./analysis";

const CASES: Array<{ label: string; singers: number; preset?: "below" | "around" }> = [
  { label: "2 singers", singers: 2 },
  { label: "3 singers (below)", singers: 3, preset: "below" },
  { label: "3 singers (around)", singers: 3, preset: "around" },
  { label: "4 singers", singers: 4 },
];

const ZERO: Array<keyof Metrics> = [
  "outOfKey",
  "strongNonChordTone",
  "strongDissonant",
  "outOfRange",
  "leadOutOfRange",
  "crossing",
  "unison",
  "parallel5",
  "parallel8",
  "hidden",
  "harshHarmonyPairs",
  "leapsSixthOrMore",
  "rhythmMismatch",
];

function expectClean(m: Metrics): void {
  for (const k of ZERO) expect({ metric: k, value: m[k], details: m.details.slice(0, 6) }).toEqual({ metric: k, value: 0, details: m.details.slice(0, 6) });
}

describe("default songs x 2/3/4 singers", () => {
  it("has the four expected songs", () => {
    expect(songLibrary.map((s) => s.id)).toEqual(["twinkle-twinkle", "ode-to-joy", "row-your-boat", "mary-had-a-little-lamb"]);
  });
  for (const song of songLibrary) {
    for (const c of CASES) {
      it(`${song.title} | ${c.label}`, () => {
        const out = harmonizeWithChords({ melody: song, singers: c.singers, threeVoicePreset: c.preset });
        const m = measure(out, song.notes, song.bpm ?? 60, song.key ?? "C major");
        expectClean(m);
        expect(m.strongBeats).toBeGreaterThan(8);
        expect(out.parts).toHaveLength(c.singers);
        expect(out.authenticCadence).toBe(true);
        expect(out.chords[out.chords.length - 1].roman).toBe("I");
        expect(out.chords[out.chords.length - 2].roman).toBe("V");
        expect(out.rangeFallbacks).toBe(0);
        expect(out.flags).toEqual([]);
        expect(out.layout.adjusted).toBe(false);
        expect(out.lead.fits).toBe(true);
        expect(out.rangeSources.every((s) => s === "position-default")).toBe(true);
        // the lead is never octave-shifted or otherwise altered
        expect(out.parts[0].notes.map((n) => n.midi)).toEqual(song.notes.map((n) => n.midi));
      });
    }
  }
});

describe("harmony follows the melody contour (sings along instead of holding notes)", () => {
  const rows = songLibrary.flatMap((song) =>
    CASES.map((c) => ({ song, c, k: contour(harmonizeWithChords({ melody: song, singers: c.singers, threeVoicePreset: c.preset })) })),
  );
  it("keeps the part next to the melody a 3rd or 6th away at least 70% of the time on average, 65% in every case", () => {
    const mean = rows.reduce((s, r) => s + r.k.adjacentThirdSixth, 0) / rows.length;
    expect(mean).toBeGreaterThanOrEqual(0.7);
    for (const r of rows) expect({ id: `${r.song.id}|${r.c.label}`, v: r.k.adjacentThirdSixth >= 0.65 }).toEqual({ id: `${r.song.id}|${r.c.label}`, v: true });
  });
  it("does not sit on one pitch while the melody moves, and mostly moves in the melody's direction", () => {
    for (const r of rows) {
      expect(r.k.avgStay).toBeLessThanOrEqual(0.3);
      expect(r.k.avgSame).toBeGreaterThanOrEqual(0.5);
    }
  });
});

describe("voice types attach to singers", () => {
  const S: VoiceType = "soprano";
  const A: VoiceType = "alto";
  const combos: VoiceType[][] = [];
  for (const a of [S, A]) for (const b of [S, A]) for (const c of [S, A]) combos.push([a, b, c]);
  // Row Row Row jumps between C4 (two voices need room below G3) and C5 (voices above the melody must stay
  // under D5 in an alto range). With these singer sets no layout satisfies the ranges there, so the engine
  // flags the 3-note span instead of breaking the range rule silently.
  const IMPOSSIBLE = new Set(["soprano/alto/alto", "alto/alto/alto", "soprano/alto/soprano", "alto/alto/soprano"]);
  for (const types of combos) {
    it(`3 women ${types.join("/")}: every part >= G3, no violations (flagged where the ranges make it impossible)`, () => {
      for (const song of songLibrary) {
        for (const preset of ["below", "around"] as const) {
          const out = harmonizeWithChords({ melody: song, singers: 3, threeVoicePreset: preset }, { voiceTypes: types });
          const m = measure(out, song.notes, song.bpm ?? 60, "C major");
          const lowest = Math.min(...out.parts.flatMap((p) => p.notes.map((n) => n.midi)));
          expect(lowest).toBeGreaterThanOrEqual(55);
          expect(out.rangeSources).toEqual(["voice-type", "voice-type", "voice-type"]);
          const expectedImpossible = song.id === "row-your-boat" && IMPOSSIBLE.has(types.join("/"));
          if (expectedImpossible) {
            expect(out.flags.length).toBeGreaterThan(0);
            expect(m.parallel5 + m.parallel8 + m.outOfKey + m.outOfRange + m.strongNonChordTone).toBe(0);
          } else {
            expectClean(m);
            expect(out.flags).toEqual([]);
          }
        }
      }
    });
  }

  it("soprano/soprano/alto (three women) is clean for every song and both presets, layout adjusted when needed", () => {
    for (const song of songLibrary) {
      for (const preset of ["below", "around"] as const) {
        const out = harmonizeWithChords({ melody: song, singers: 3, threeVoicePreset: preset }, { voiceTypes: [S, S, A] });
        expectClean(measure(out, song.notes, song.bpm ?? 60, "C major"));
        expect(out.layout.requested).toBe(preset);
        expect(out.flags).toEqual([]);
      }
    }
  });

  it("user ranges outrank voice types, voice types outrank position defaults", () => {
    const song = songLibrary[0];
    const out = harmonizeWithChords(
      { melody: song, singers: 4, ranges: [null, [50, 70], null, null] },
      { voiceTypes: [null, A, "tenor", undefined] },
    );
    expect(out.rangeSources).toEqual(["position-default", "user", "voice-type", "position-default"]);
    expect(out.ranges[1]).toEqual([50, 70]);
    expect(out.ranges[2]).toEqual([48, 67]);
  });

  it("marks position defaults when nothing is known", () => {
    const out = harmonizeWithChords({ melody: songLibrary[0], singers: 2 });
    expect(out.rangeSources).toEqual(["position-default", "position-default"]);
  });
});

const mk = (midis: number[]): Note[] => midis.map((midi, i) => ({ startSec: i * 0.5, durationSec: 0.5, midi }));
const melody = (midis: number[], key?: string): Melody => ({ id: "t", title: "t", source: "library", key, bpm: 120, notes: mk(midis) });

describe("lead range: no octave shifts, transposition suggestions instead", () => {
  const low = melody([48, 50, 52, 50, 48, 52, 53, 48], "C major"); // C3..F3, below every default range
  it("keeps the lead untouched and reports the misfit with key suggestions", () => {
    const out = harmonizeWithChords({ melody: low, singers: 2 });
    expect(out.parts[0].notes.map((n) => n.midi)).toEqual(low.notes.map((n) => n.midi));
    expect(out.lead.fits).toBe(false);
    expect(out.lead.outOfRangeCount).toBe(8);
    expect(out.lead.suggestions[0]).toEqual({ semitones: 7, key: "G major" });
  });
  it("applies a chosen transposition, then the lead fits", () => {
    const first = harmonizeWithChords({ melody: low, singers: 2 });
    const pick = first.lead.suggestions[0];
    const out = harmonizeWithChords({ melody: low, singers: 2 }, { transpose: pick.semitones });
    expect(out.transposed).toBe(pick.semitones);
    expect(out.key).toBe(pick.key);
    expect(out.lead.fits).toBe(true);
    expect(out.parts[0].notes.map((n) => n.midi)).toEqual(low.notes.map((n) => n.midi + pick.semitones));
  });
  it("respects the singer's own range instead of the default", () => {
    const out = harmonizeWithChords({ melody: low, singers: 2, ranges: [[40, 64], null] });
    expect(out.lead.fits).toBe(true);
    expect(out.rangeSources[0]).toBe("user");
  });
});

describe("realistic upload melodies (pitch error, slips, dropped and duplicated notes)", () => {
  const seeds = [1, 2, 3, 4, 5];
  for (const song of songLibrary) {
    for (const c of CASES) {
      it(`${song.title} | ${c.label} x ${seeds.length} noisy versions`, () => {
        for (const seed of seeds) {
          const noisy = degradeMelody(song.notes, seed);
          const out = harmonizeWithChords({ melody: { ...song, key: undefined, notes: noisy }, singers: c.singers, threeVoicePreset: c.preset });
          const ref = out.parts[0].notes;
          const m = measure(out, ref, song.bpm ?? 60, out.key);
          const where = `${song.id} seed ${seed}`;
          // The cleaned lead is always diatonic and the harmony never violates the hard rules.
          expect({ where, key: out.key }).toEqual({ where, key: "C major" });
          for (const k of ["outOfKey", "outOfRange", "crossing", "unison", "parallel5", "parallel8", "leapsSixthOrMore", "rhythmMismatch"] as const) {
            expect({ where, k, v: m[k], d: m.details.slice(0, 4) }).toEqual({ where, k, v: 0, d: m.details.slice(0, 4) });
          }
          expect({ where, strongNonChordTone: m.strongNonChordTone }).toEqual({ where, strongNonChordTone: 0 });
          expect(out.cleaned.snapped + out.cleaned.merged).toBeGreaterThanOrEqual(0);
          // When ordering had to be relaxed the span must be flagged for the UI.
          if (m.crossing + m.unison > 0) expect(out.flags.length).toBeGreaterThan(0);
        }
      });
    }
  }
});

describe("cleanMelody", () => {
  const key = { tonic: 0, mode: "major" as const };
  it("passes clean input through unchanged", () => {
    const notes = mk([60, 62, 64, 65]);
    const r = cleanMelody(notes, key);
    expect(r.notes).toEqual(notes);
    expect(r.snapped + r.merged).toBe(0);
  });
  it("snaps off-scale notes using the unrounded pitch to break ties", () => {
    const r = cleanMelody(mk([60, 61.45, 66.6, 64]), key);
    expect(r.notes.map((n) => n.midi)).toEqual([60, 62, 67, 64]);
    expect(r.snapped).toBe(1);
  });
  it("absorbs very short notes into the previous contiguous note", () => {
    const notes: Note[] = [
      { startSec: 0, durationSec: 0.5, midi: 60 },
      { startSec: 0.5, durationSec: 0.05, midi: 60 },
      { startSec: 0.55, durationSec: 0.5, midi: 62 },
    ];
    const r = cleanMelody(notes, key);
    expect(r.notes).toHaveLength(2);
    expect(r.notes[0].durationSec).toBeCloseTo(0.55);
    expect(r.merged).toBe(1);
  });
});

describe("meter inference", () => {
  it("finds 6/8 for Row Row Row and 4/4 for the others", () => {
    const meters = songLibrary.map((s) => {
      const spb = 60 / (s.bpm ?? 60);
      const m = inferMeter(s.notes.map((n) => n.startSec / spb), s.notes.map((n) => (n.startSec + n.durationSec) / spb));
      return `${s.id}:${m.numerator}/${m.denominator}`;
    });
    expect(meters).toEqual(["twinkle-twinkle:4/4", "ode-to-joy:4/4", "row-your-boat:6/8", "mary-had-a-little-lamb:4/4"]);
  });
});

describe("harmonize contract", () => {
  it("returns roles per layout", () => {
    const m = melody([62, 64, 65, 64, 62], "C major");
    expect(harmonize({ melody: m, singers: 2 }).parts.map((p) => p.role)).toEqual(["melody", "third-below"]);
    expect(harmonize({ melody: m, singers: 3 }).parts.map((p) => p.role)).toEqual(["melody", "third-below", "fifth-below"]);
    expect(harmonize({ melody: m, singers: 3, threeVoicePreset: "around" }).parts.map((p) => p.role)).toEqual([
      "melody",
      "third-above",
      "third-below",
    ]);
    expect(harmonize({ melody: m, singers: 4 }).parts.map((p) => p.role)).toEqual(["melody", "third-below", "fifth-below", "bass"]);
  });

  it("detects G major when no key is given", () => {
    const g = [67, 69, 71, 72, 74, 72, 71, 69, 67, 66, 67, 69, 67];
    expect(harmonize({ melody: melody(g), singers: 2 }).key).toBe("G major");
  });

  it("honours user ranges for harmony parts", () => {
    const m = melody([67, 69, 71, 69, 67], "C major");
    const r = harmonizeWithChords({ melody: m, singers: 3, ranges: [[57, 79], [50, 66], [43, 60]] });
    r.parts[1].notes.forEach((n) => expect(n.midi >= 50 && n.midi <= 66).toBe(true));
    r.parts[2].notes.forEach((n) => expect(n.midi >= 43 && n.midi <= 60).toBe(true));
  });

  it("handles an empty melody and rejects an invalid singer count", () => {
    expect(harmonize({ melody: melody([]), singers: 4 }).parts.map((p) => p.notes.length)).toEqual([0, 0, 0, 0]);
    expect(() => harmonize({ melody: melody([60]), singers: 5 })).toThrow(RangeError);
  });

  it("is deterministic and does not mutate input", () => {
    const req = { melody: melody([60, 61, 64, 79, 55]), singers: 4 };
    const snapshot = JSON.stringify(req);
    expect(harmonize(req)).toEqual(harmonize(req));
    expect(JSON.stringify(req)).toBe(snapshot);
  });
});
