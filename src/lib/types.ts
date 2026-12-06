/**
 * The only contract shared by the three parallel workstreams.
 * Changing this file requires a separate PR to main (see docs/ARCHITECTURE.md).
 */

/** One sung note. Times in seconds from song start; pitch as MIDI number (60 = C4). */
export interface Note {
  startSec: number;
  durationSec: number;
  midi: number;
  /** Optional lyric syllable aligned to this note. */
  lyric?: string;
}

/** A monophonic melody line, the input to the harmony engine. */
export interface Melody {
  id: string;
  title: string;
  source: "library" | "upload";
  /** Tonic + mode, e.g. "G major". Undefined until detected. */
  key?: string;
  /** Key-detection confidence, 0..1 (approximate). */
  keyConfidence?: number;
  /** Estimated or declared tempo in beats per minute (approximate). */
  bpm?: number;
  notes: Note[];
}

export type VoiceRole =
  | "melody"
  | "third-above"
  | "fifth-above"
  | "third-below"
  | "sixth-below"
  | "fifth-below"
  | "bass";

export interface HarmonyPart {
  role: VoiceRole;
  /** Display label, e.g. "Singer 2 – 3rd below". */
  label: string;
  notes: Note[];
}

/**
 * Voice layout for three singers.
 * - "below"  = 3rd below + 5th below (default)
 * - "around" = 3rd above + 3rd below
 * The engine may also fall back to an "above" layout (3rd above + 5th above) when the ranges require it.
 * (3rd above + 6th below is not offered: it doubles the same pitch class an octave apart.)
 */
export type ThreeVoicePreset = "below" | "around";

export interface HarmonyRequest {
  melody: Melody;
  /** Number of people singing together (2..4). Singer 1 always takes the melody. */
  singers: number;
  /**
   * Comfortable range per singer as [lowMidi, highMidi].
   * Index 0 is the melody singer; null means no range specified.
   */
  ranges?: Array<[number, number] | null>;
  /** Only used when singers === 3. Defaults to "below". */
  threeVoicePreset?: ThreeVoicePreset;
}

export interface HarmonyResult {
  key: string;
  parts: HarmonyPart[];
}

/** Status of an uploaded audio file moving through melody extraction. */
export type UploadStatus =
  | { state: "uploading" }
  | { state: "extracting"; progress: number }
  | { state: "done"; melody: Melody }
  | { state: "error"; message: string };
