import type { Note } from "@/lib/types";

/**
 * Test helper: turns a clean melody into one resembling pitch-tracker output.
 * Pitch error of 30-50 cents on every note, 5% semitone slips, ~4% dropped notes,
 * ~4% re-triggered duplicates (a 60 ms repeat of the same pitch), +-20 ms onset jitter.
 */
export function degradeMelody(notes: readonly Note[], seed: number): Note[] {
  let s = seed >>> 0 || 1;
  const rnd = (): number => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
  const out: Note[] = [];
  notes.forEach((n, i) => {
    const edge = i === 0 || i === notes.length - 1;
    if (!edge && rnd() < 0.04) return; // omission
    let midi = n.midi + (rnd() < 0.5 ? -1 : 1) * (0.3 + 0.2 * rnd());
    if (rnd() < 0.05) midi += rnd() < 0.5 ? -1 : 1; // semitone slip
    const jitter = i === 0 ? 0 : (rnd() * 2 - 1) * 0.02;
    const start = n.startSec + jitter;
    const dup = !edge && n.durationSec > 0.3 && rnd() < 0.04;
    const dur = dup ? n.durationSec - 0.1 : n.durationSec - jitter;
    out.push({ startSec: start, durationSec: dur, midi, lyric: n.lyric });
    if (dup) out.push({ startSec: start + dur + 0.02, durationSec: 0.06, midi });
  });
  return out;
}
