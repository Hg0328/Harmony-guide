import { describe, expect, it } from "vitest";
import {
  CHOIR,
  FORMANT_GLIDE_SEC,
  KOREAN_VOWELS_SOURCE,
  MIN_F1_F2_GAP,
  estimatedLevel,
  loudnessComp,
  midiToHz,
  tuneFormants,
  consonantOfSyllable,
  envelopePoints,
  formantsFor,
  isMalePart,
  markSyllables,
  planChains,
  vibratoDepthAt,
  vowelOfSyllable,
  type ChoirItem,
} from "./choir";
import { solfege } from "./solfege";

const item = (midi: number, on: number, off: number, lyric?: string): ChoirItem => ({ midi, on, off, lyric });

describe("choir voice", () => {
  it("uses Yang (1996) Korean vowel formants, with separate male and female sets", () => {
    expect(formantsFor("ㅏ", false)).toEqual([986, 1794, 2957]);
    expect(formantsFor("ㅏ", true)).toEqual([738, 1372, 2573]);
    expect(formantsFor("ㅗ", true)).toEqual([448, 945, 2674]);
    expect(formantsFor("ㅗ", false)).toEqual([499, 1029, 3068]);
    expect(formantsFor("ㅔ", true)).toEqual([490, 1968, 2644]);
    expect(formantsFor("ㅣ", false)).toEqual([344, 2814, 3471]);
    // no scaling trick: the male set is its own data, and every male F1-F3 sits below the female one
    for (const v of ["ㅏ", "ㅔ", "ㅗ", "ㅣ"] as const) formantsFor(v, true).forEach((f, k) => expect(f).toBeLessThan(formantsFor(v, false)[k]));
    expect(KOREAN_VOWELS_SOURCE).toContain("phonTools");
    expect(KOREAN_VOWELS_SOURCE).toContain("Yang");
  });

  it("treats a part with a low median pitch as male range", () => {
    expect(isMalePart([48, 50, 52, 55])).toBe(true);
    expect(isMalePart([62, 64, 67, 69])).toBe(false);
    expect(isMalePart([])).toBe(false);
  });

  it("starts vibrato 0.3 s after the note and ramps it in gradually", () => {
    expect(vibratoDepthAt(0)).toBe(0);
    expect(vibratoDepthAt(0.3)).toBe(0);
    expect(vibratoDepthAt(0.55)).toBeCloseTo(CHOIR.vibratoCents / 2);
    expect(vibratoDepthAt(2)).toBe(CHOIR.vibratoCents);
    expect(CHOIR.vibratoHz).toBe(5);
  });

  it("has a ~60 ms attack and ~120 ms release", () => {
    const pts = envelopePoints([item(60, 1, 2)], 0.3);
    expect(pts[1][0] - pts[0][0]).toBeCloseTo(0.06);
    expect(pts[3][0] - pts[2][0]).toBeCloseTo(0.12);
    expect(pts[0][1]).toBe(0);
    expect(pts[3][1]).toBe(0);
  });

  it("joins touching notes of one syllable into a legato chain, and breaks on a new syllable or same pitch", () => {
    const chains = planChains([
      item(60, 0, 1, "la"),
      item(62, 1, 2), // melisma: same syllable, joined
      item(64, 2, 3, "do"), // new syllable
      item(64, 3, 4), // same pitch: re-articulated
      item(65, 4.5, 5), // gap
    ]);
    expect(chains.map((c) => c.length)).toEqual([2, 1, 1, 1]);
  });

  it("chains every connected note when there are no lyrics (different pitches only)", () => {
    expect(planChains([item(60, 0, 1), item(62, 1, 2), item(64, 2, 3)]).map((c) => c.length)).toEqual([3]);
  });
});

describe("solfege voice", () => {
  it("sings 도·솔=ㅗ, 레=ㅔ, 미·시=ㅣ, 파·라=ㅏ", () => {
    expect(["도", "솔", "레", "미", "시", "파", "라"].map(vowelOfSyllable)).toEqual(["ㅗ", "ㅗ", "ㅔ", "ㅣ", "ㅣ", "ㅏ", "ㅏ"]);
    expect(vowelOfSyllable("파#")).toBe("ㅏ");
  });

  it("keeps every consonant within 20-50 ms with the right type", () => {
    const kinds = Object.fromEntries(["도", "레", "미", "파", "솔", "라", "시"].map((n) => [n, consonantOfSyllable(n)]));
    expect([kinds["도"].kind, kinds["레"].kind, kinds["라"].kind]).toEqual(["flap", "flap", "flap"]);
    expect(kinds["미"].kind).toBe("nasal");
    expect(kinds["파"].kind).toBe("burst");
    expect([kinds["솔"].kind, kinds["시"].kind]).toEqual(["fricative", "fricative"]);
    for (const c of Object.values(kinds)) {
      expect(c.dur).toBeGreaterThanOrEqual(0.02);
      expect(c.dur).toBeLessThanOrEqual(0.05);
    }
  });

  it("moves formants over 30-50 ms when the syllable changes", () => {
    expect(FORMANT_GLIDE_SEC).toBeGreaterThanOrEqual(0.03);
    expect(FORMANT_GLIDE_SEC).toBeLessThanOrEqual(0.05);
  });

  const name = (m: number): string => solfege(m, 0, "major");
  it("keeps the vowel across notes of one lyric syllable and changes it at the next lyric", () => {
    const m = markSyllables(
      [
        { midi: 60, lyric: "Twin" },
        { midi: 62 }, // melisma
        { midi: 64, lyric: "kle" },
      ],
      name,
    );
    expect(m.map((x) => x.start)).toEqual([true, false, true]);
    expect(m.map((x) => x.syl)).toEqual(["도", "도", "미"]);
  });

  it("without lyrics, starts a new syllable whenever the solfege name changes (movable do)", () => {
    const m = markSyllables([{ midi: 60 }, { midi: 72 }, { midi: 62 }, { midi: 62 }], name);
    expect(m.map((x) => x.start)).toEqual([true, false, true, false]);
    // in G major the tonic G is 도
    expect(solfege(67, 7, "major")).toBe("도");
    expect(markSyllables([{ midi: 67 }], (x) => solfege(x, 7, "major"))[0].syl).toBe("도");
  });

  it("joins touching notes of different syllables into one legato chain only in solfege mode", () => {
    const items: ChoirItem[] = [
      { midi: 60, on: 0, off: 1, lyric: "a" },
      { midi: 62, on: 1, off: 2, lyric: "b" },
    ];
    expect(planChains(items).map((c) => c.length)).toEqual([1, 1]);
    expect(planChains(items, true).map((c) => c.length)).toEqual([2]);
  });
});

describe("high-pitch formant tuning", () => {
  const female = formantsFor("ㅣ", false); // F1 344
  it("keeps table values while F0 is low", () => {
    const t = tuneFormants(female, midiToHz(55)); // G3
    expect(t.f).toEqual([...female]);
  });
  it("raises F1 to 1.1 x F0 once F0 passes it and keeps F2 at least 300 Hz above", () => {
    const f0 = midiToHz(72); // C5
    const t = tuneFormants(female, f0);
    expect(t.f[0]).toBeCloseTo(1.1 * f0);
    expect(t.f[1]).toBeGreaterThanOrEqual(t.f[0] + MIN_F1_F2_GAP);
    expect(t.f[1]).toBe(female[1]); // table F2 already far enough
    const high = tuneFormants(formantsFor("ㅗ", false), midiToHz(79)); // G5: F1 ~ 863 -> F2 table 1029 too close
    expect(high.f[1]).toBeCloseTo(high.f[0] + MIN_F1_F2_GAP);
    expect(high.f[2]).toBeGreaterThanOrEqual(high.f[1] + MIN_F1_F2_GAP);
  });
  it("widens the bandwidths as F0 rises", () => {
    const lo = tuneFormants(female, midiToHz(60));
    const hi = tuneFormants(female, midiToHz(79));
    hi.bw.forEach((b, k) => expect(b).toBeGreaterThan(lo.bw[k]));
    expect(lo.bw[0]).toBe(CHOIR.bandwidth[0]);
  });
  it("keeps the estimated loudness within +-3 dB from G3 to G5 for every vowel and both sexes", () => {
    const db: number[] = [];
    for (const male of [false, true]) {
      for (const v of ["ㅏ", "ㅔ", "ㅗ", "ㅣ"] as const) {
        for (let m = 55; m <= 79; m++) {
          const f0 = midiToHz(m);
          const t = tuneFormants(formantsFor(v, male), f0);
          db.push(20 * Math.log10(estimatedLevel(t, f0) * loudnessComp(t, f0)));
        }
      }
    }
    const mid = (Math.max(...db) + Math.min(...db)) / 2;
    expect(Math.max(...db) - mid).toBeLessThanOrEqual(3);
    expect(mid - Math.min(...db)).toBeLessThanOrEqual(3);
  });
});
