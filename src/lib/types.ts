/**
 * Shared contract between the three workstreams. Changing this file requires
 * a PR to main that all branches rebase onto (see docs/ARCHITECTURE.md).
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
  bpm?: number;
  notes: Note[];
}

export type VoiceRole = "melody" | "third-above" | "third-below" | "sixth-below" | "fifth-below" | "bass";

export interface HarmonyPart {
  role: VoiceRole;
  /** Display label, e.g. "Singer 2 – 3rd above". */
  label: string;
  notes: Note[];
}

export interface HarmonyRequest {
  melody: Melody;
  /** Number of people singing together (>= 2). Singer 1 always takes the melody. */
  singers: number;
  /** Optional comfortable range per singer as [lowMidi, highMidi]. */
  ranges?: Array<[number, number]>;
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
