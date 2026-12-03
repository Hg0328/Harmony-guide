import type { HarmonyPart, HarmonyRequest, HarmonyResult, Note, VoiceRole } from "@/lib/types";
import { CHORDS, detectKey, formatKey, midiToStep, parseKey, stepToMidi } from "./theory";

type Range = [number, number] | null | undefined;
type Side = "above" | "below" | "any";

const ROLE_TEXT: Record<VoiceRole, string> = {
  melody: "Melody",
  "third-above": "3rd above",
  "third-below": "3rd below",
  "fifth-below": "5th below",
  "sixth-below": "6th below",
  bass: "Bass",
};

/** Diatonic step offset from the melody; null = bass (derived from chord roots). */
const OFFSETS: Record<VoiceRole, number | null> = {
  melody: 0,
  "third-above": 2,
  "third-below": -2,
  "fifth-below": -4,
  "sixth-below": -5,
  bass: null,
};

const SIDE: Record<VoiceRole, Side> = {
  melody: "any",
  "third-above": "above",
  "third-below": "below",
  "fifth-below": "below",
  "sixth-below": "below",
  bass: "below",
};

function roleSequence(singers: number, preset: "below" | "around"): VoiceRole[] {
  if (singers === 2) return ["melody", "third-above"];
  const trio: VoiceRole[] =
    preset === "around"
      ? ["melody", "third-above", "third-below"]
      : ["melody", "third-below", "fifth-below"];
  return singers === 3 ? trio : [...trio, "bass"];
}

function label(index: number, role: VoiceRole): string {
  return `Singer ${index + 1} – ${ROLE_TEXT[role]}`;
}

const OCTAVE_SHIFTS = [-4, -3, -2, -1, 0, 1, 2, 3, 4];

function rangeDistance(midi: number, range: Range): number {
  if (!range) return 0;
  if (midi < range[0]) return range[0] - midi;
  if (midi > range[1]) return midi - range[1];
  return 0;
}

function lexLess(a: readonly number[], b: readonly number[]): boolean {
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return a[i] < b[i];
  }
  return false;
}

/**
 * Chooses an octave of `base` that (1) stays on the correct side of the melody,
 * (2) fits the range, (3) avoids leaps over an octave from the previous note,
 * (4) stays closest to `base`. The lower candidate wins remaining ties.
 */
function place(base: number, range: Range, side: Side, melodyMidi: number, prev: number | undefined): number {
  let best = base;
  let bestKey: number[] | null = null;
  for (const k of OCTAVE_SHIFTS) {
    const c = base + 12 * k;
    const violates = side === "above" ? c <= melodyMidi : side === "below" ? c >= melodyMidi : false;
    const key = [
      violates ? 1 : 0,
      rangeDistance(c, range),
      prev !== undefined && Math.abs(c - prev) > 12 ? 1 : 0,
      Math.abs(c - base),
      c,
    ];
    if (bestKey === null || lexLess(key, bestKey)) {
      bestKey = key;
      best = c;
    }
  }
  return best;
}

const withMidi = (n: Note, midi: number): Note => ({ ...n, midi });

/** Pure, deterministic diatonic harmonizer. Throws RangeError unless singers is an integer in 2..4. */
export function harmonize(req: HarmonyRequest): HarmonyResult {
  const { melody, singers } = req;
  if (!Number.isInteger(singers) || singers < 2 || singers > 4) {
    throw new RangeError(`singers must be an integer in 2..4, got ${singers}`);
  }
  const declared = parseKey(melody.key);
  const parsed = declared ?? detectKey(melody.notes);
  const keyName = declared ? (melody.key as string) : formatKey(parsed);

  const notes = melody.notes;
  const ranges = req.ranges ?? [];

  // Melody steps (chromatic tones snapped to the nearest scale tone).
  const steps: number[] = [];
  notes.forEach((n, i) => steps.push(midiToStep(parsed, n.midi, i > 0 ? steps[i - 1] : undefined)));

  // Melody part: original pitches, octave-shifted into singer 1's range if given.
  const melodyRange = ranges[0] ?? null;
  const melodyMidis: number[] = [];
  notes.forEach((n, i) => {
    melodyMidis.push(melodyRange ? place(n.midi, melodyRange, "any", 0, melodyMidis[i - 1]) : n.midi);
  });

  const roles = roleSequence(singers, req.threeVoicePreset ?? "below");
  const lowestOffset = Math.min(...roles.map((r) => OFFSETS[r] ?? 0));

  // Chord per note: keep the previous chord when it contains the melody degree.
  const chordRoots: number[] = [];
  let prevChord = -1;
  for (const s of steps) {
    const deg = ((s % 7) + 7) % 7;
    let idx =
      prevChord >= 0 && CHORDS[prevChord].tones.includes(deg)
        ? prevChord
        : CHORDS.findIndex((c) => c.tones.includes(deg));
    if (idx < 0) idx = 0;
    prevChord = idx;
    chordRoots.push(CHORDS[idx].root);
  }

  const buildPart = (role: VoiceRole, singerIndex: number): HarmonyPart => {
    if (role === "melody") {
      return { role, label: label(singerIndex, role), notes: notes.map((n, i) => withMidi(n, melodyMidis[i])) };
    }
    const range = ranges[singerIndex] ?? null;
    const offset = OFFSETS[role];
    const out: Note[] = [];
    notes.forEach((n, i) => {
      let step: number;
      if (offset === null) {
        // Highest chord root strictly below the lowest upper voice.
        step = steps[i] + lowestOffset - 1;
        while ((((step % 7) + 7) % 7) !== chordRoots[i]) step -= 1;
      } else {
        step = steps[i] + offset;
      }
      const base = stepToMidi(parsed, step);
      const prev = out.length ? out[out.length - 1].midi : undefined;
      out.push(withMidi(n, place(base, range, SIDE[role], melodyMidis[i], prev)));
    });
    return { role, label: label(singerIndex, role), notes: out };
  };

  if (singers === 2) {
    // 3rd above, unless that leaves the range more often than 3rd below does.
    const range = ranges[1] ?? null;
    let part = buildPart("third-above", 1);
    if (range) {
      const miss = (p: HarmonyPart) => p.notes.filter((n) => rangeDistance(n.midi, range) > 0).length;
      const below = buildPart("third-below", 1);
      if (miss(part) > 0 && miss(below) < miss(part)) part = below;
    }
    return { key: keyName, parts: [buildPart("melody", 0), part] };
  }

  return { key: keyName, parts: roles.map((role, i) => buildPart(role, i)) };
}
