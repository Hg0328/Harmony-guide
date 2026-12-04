import type { PolyNote } from "./melodyLine";

/** Where the Basic Pitch graph model (model.json + weight shard) is served from (public/models/basic-pitch). */
export const BASIC_PITCH_MODEL_URL = "/models/basic-pitch/model.json";
/** Basic Pitch is trained for 22.05 kHz mono input. */
export const BASIC_PITCH_SAMPLE_RATE = 22050;

const ONSET_THRESHOLD = 0.5;
const FRAME_THRESHOLD = 0.3;
const MIN_NOTE_FRAMES = 5;

/**
 * Polyphonic note transcription with Spotify's Basic Pitch (Apache-2.0) running on TensorFlow.js in
 * the browser. TensorFlow.js and the model are loaded lazily, so pages that never upload audio do
 * not download them. Uses WebGL when available, otherwise the (slow) CPU backend.
 * Throws if the model cannot be loaded or run; callers fall back to the YIN path.
 */
export async function transcribePoly(
  mono: Float32Array,
  onProgress: (p: number) => void,
): Promise<PolyNote[]> {
  const [tf, bp] = await Promise.all([import("@tensorflow/tfjs"), import("@spotify/basic-pitch")]);
  try {
    await tf.setBackend("webgl");
  } catch {
    await tf.setBackend("cpu");
  }
  await tf.ready();

  const model = new bp.BasicPitch(tf.loadGraphModel(BASIC_PITCH_MODEL_URL));
  const frames: number[][] = [];
  const onsets: number[][] = [];
  const contours: number[][] = [];
  await model.evaluateModel(
    mono,
    (f, o, c) => {
      frames.push(...f);
      onsets.push(...o);
      contours.push(...c);
    },
    onProgress,
  );
  const events = bp.noteFramesToTime(
    bp.outputToNotesPoly(frames, onsets, ONSET_THRESHOLD, FRAME_THRESHOLD, MIN_NOTE_FRAMES),
  );
  return events.map((e) => ({
    startSec: e.startTimeSeconds,
    durationSec: e.durationSeconds,
    midi: e.pitchMidi,
    amplitude: e.amplitude,
  }));
}
