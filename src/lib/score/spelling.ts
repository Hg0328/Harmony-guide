import { Key, Note } from "tonal";

export interface Spelled {
  /** VexFlow key string, e.g. "f#/4". */
  key: string;
}

/** Key signature string accepted by VexFlow ("G", "Bb", "F#m"); falls back to C major. */
export function vexKeySignature(keyName: string | undefined): string {
  const [tonic, mode] = (keyName ?? "").trim().split(/\s+/);
  if (!tonic || !Note.get(tonic).name) return "C";
  const t = Note.get(tonic).name;
  return mode?.toLowerCase().startsWith("min") ? `${t}m` : t;
}

function scaleOf(sig: string): string[] {
  if (sig.endsWith("m")) return [...Key.minorKey(sig.slice(0, -1)).natural.scale];
  return [...Key.majorKey(sig).scale];
}

/** Spell a MIDI pitch in the given key: scale tones keep the key's spelling, others follow its flat/sharp side. */
export function spellMidi(midi: number, sig: string): Spelled {
  const scale = scaleOf(sig);
  const chroma = ((midi % 12) + 12) % 12;
  let pc = scale.find((n) => Note.get(n).chroma === chroma);
  if (!pc) {
    const usesFlats = scale.some((n) => n.includes("b"));
    pc = Note.pitchClass(usesFlats ? Note.fromMidi(midi) : Note.fromMidiSharps(midi));
  }
  const base = Note.midi(`${pc}0`) ?? 0;
  const octave = Math.round((midi - base) / 12);
  const n = Note.get(pc);
  return { key: `${n.letter.toLowerCase()}${n.acc}/${octave}` };
}
