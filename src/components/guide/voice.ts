import type { HarmonyPart, Melody, Note } from "@/lib/types";

export type Vowel = "a" | "e" | "i" | "o" | "u";

/**
 * Approximate first three formant frequencies (Hz) per vowel, for a synthetic "sung" vowel.
 * Rounded values of the kind commonly quoted for adult voices; they are a rendering choice, not
 * measured data (출처 미확인).
 */
export const FORMANTS: Record<Vowel, readonly [number, number, number]> = {
  a: [800, 1150, 2900],
  e: [400, 1700, 2600],
  i: [270, 2140, 2950],
  o: [450, 800, 2830],
  u: [325, 700, 2530],
};

/** Hangul medial vowels (jungseong) in Unicode order, mapped to the nearest of the five vowels. */
const HANGUL_MEDIAL: Vowel[] = [
  "a", // ㅏ
  "e", // ㅐ
  "a", // ㅑ
  "e", // ㅒ
  "o", // ㅓ
  "e", // ㅔ
  "o", // ㅕ
  "e", // ㅖ
  "o", // ㅗ
  "a", // ㅘ
  "e", // ㅙ
  "e", // ㅚ
  "o", // ㅛ
  "u", // ㅜ
  "o", // ㅝ
  "e", // ㅞ
  "i", // ㅟ
  "u", // ㅠ
  "u", // ㅡ
  "i", // ㅢ
  "i", // ㅣ
];

/** Vowel to sing for one syllable. Hangul uses its medial vowel, Latin text its first vowel letter. Default "a". */
export function vowelFor(syllable: string | undefined): Vowel {
  if (!syllable) return "a";
  for (const ch of syllable) {
    const code = ch.codePointAt(0)!;
    if (code >= 0xac00 && code <= 0xd7a3) return HANGUL_MEDIAL[Math.floor(((code - 0xac00) % 588) / 28)];
    const l = ch.toLowerCase();
    if (l === "a" || l === "e" || l === "i" || l === "o" || l === "u") return l;
    if (l === "y") return "i";
  }
  return "a";
}

/**
 * Split pasted lyrics into one syllable per note. Hangul characters are one syllable each; other
 * text is split on whitespace and hyphens. Line breaks and punctuation are ignored.
 */
export function splitLyrics(text: string): string[] {
  const out: string[] = [];
  for (const token of text.split(/[\s\-–]+/)) {
    const word = token.replace(/[.,!?;:"'()[\]{}~…]/g, "");
    if (!word) continue;
    let latin = "";
    for (const ch of word) {
      const code = ch.codePointAt(0)!;
      if (code >= 0xac00 && code <= 0xd7a3) {
        if (latin) {
          out.push(latin);
          latin = "";
        }
        out.push(ch);
      } else latin += ch;
    }
    if (latin) out.push(latin);
  }
  return out;
}

/** Copy of `notes` with syllables assigned in order; notes beyond the lyrics keep their own lyric. */
export function assignLyrics(notes: readonly Note[], syllables: readonly string[]): Note[] {
  return notes.map((n, i) => (i < syllables.length ? { ...n, lyric: syllables[i] } : n));
}

/** Apply melody syllables to every part (parts share the melody's note index). */
export function applyLyricsToParts(
  parts: readonly HarmonyPart[],
  melody: Melody,
  syllables: readonly string[],
): HarmonyPart[] {
  if (syllables.length === 0) return [...parts];
  const startToLyric = new Map<number, string>();
  assignLyrics(melody.notes, syllables).forEach((n) => n.lyric && startToLyric.set(n.startSec, n.lyric));
  return parts.map((p) => ({
    ...p,
    notes: p.notes.map((n, i) => {
      const byIndex = p.notes.length === melody.notes.length && i < syllables.length ? syllables[i] : undefined;
      const lyric = byIndex ?? startToLyric.get(n.startSec) ?? n.lyric;
      return lyric ? { ...n, lyric } : n;
    }),
  }));
}
