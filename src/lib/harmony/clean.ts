import type { Note } from "@/lib/types";
import { SCALES, type ParsedKey } from "./theory";

/** A note that pre-processing changed. `index` refers to the cleaned note list. */
export interface Adjustment {
  index: number;
  kind: "snapped" | "extended";
  /** Pitch the tracker reported (rounded to a semitone) before it was moved to the scale; snapped notes only. */
  originalMidi?: number;
}

export interface CleanResult {
  notes: Note[];
  /** Notes moved to the nearest scale tone. */
  snapped: number;
  /** Very short notes absorbed into a neighbour or dropped. */
  merged: number;
  adjustments: Adjustment[];
}

const MIN_NOTE_SEC = 0.1;
const CONTIGUOUS_SEC = 0.1;

export function scalePcs(key: ParsedKey): Set<number> {
  const s = new Set((SCALES[key.mode] as readonly number[]).map((x) => (x + key.tonic) % 12));
  if (key.mode === "minor") s.add((11 + key.tonic) % 12); // raised 7th (harmonic minor)
  return s;
}

/**
 * Pre-processing for melodies that may come from audio: round to semitones, move off-scale notes to the
 * nearest scale tone (ties: nearer the unrounded pitch, then nearer the previous note, then lower),
 * and absorb notes shorter than 0.1 s into a contiguous neighbour. Clean input passes through unchanged.
 */
export function cleanMelody(input: readonly Note[], key: ParsedKey, minNoteSec = MIN_NOTE_SEC): CleanResult {
  const scale = scalePcs(key);
  const sorted = input.map((n, i) => ({ n, i })).sort((a, b) => a.n.startSec - b.n.startSec || a.i - b.i).map((x) => x.n);

  // 1. merge very short notes
  let merged = 0;
  const kept: Note[] = [];
  const extended = new Set<number>();
  for (const n of sorted) {
    if (n.durationSec < minNoteSec - 1e-9) {
      merged++;
      const prev = kept[kept.length - 1];
      if (prev && n.startSec - (prev.startSec + prev.durationSec) < CONTIGUOUS_SEC) {
        prev.durationSec = Math.max(prev.durationSec, n.startSec + n.durationSec - prev.startSec);
        extended.add(kept.length - 1);
      }
      continue;
    }
    kept.push({ ...n });
  }

  // 2. snap to the scale
  let snapped = 0;
  let prevMidi: number | null = null;
  const adjustments: Adjustment[] = [];
  const out = kept.map((n, idx) => {
    const raw = n.midi;
    let m = Math.round(raw);
    if (!scale.has(((m % 12) + 12) % 12)) {
      let best = m;
      let bestKey: [number, number, number] | null = null;
      for (let c = m - 2; c <= m + 2; c++) {
        if (!scale.has(((c % 12) + 12) % 12)) continue;
        const key3: [number, number, number] = [Math.abs(c - raw), prevMidi === null ? 0 : Math.abs(c - prevMidi), c];
        if (
          bestKey === null ||
          key3[0] < bestKey[0] - 1e-9 ||
          (Math.abs(key3[0] - bestKey[0]) <= 1e-9 && (key3[1] < bestKey[1] || (key3[1] === bestKey[1] && key3[2] < bestKey[2])))
        ) {
          bestKey = key3;
          best = c;
        }
      }
      adjustments.push({ index: idx, kind: "snapped", originalMidi: Math.round(raw) });
      m = best;
      snapped++;
    }
    prevMidi = m;
    return { ...n, midi: m };
  });
  for (const idx of extended) if (!adjustments.some((a) => a.index === idx)) adjustments.push({ index: idx, kind: "extended" });
  adjustments.sort((a, b) => a.index - b.index);
  return { notes: out, snapped, merged, adjustments };
}
