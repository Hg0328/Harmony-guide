/**
 * Normalise a progress report to 0..1. The scale feat/audio will report is
 * not yet fixed (확인 필요), so values above 1 are treated as percentages.
 */
export function normalizeProgress(p: number): number {
  if (!Number.isFinite(p)) return 0;
  const v = p > 1 ? p / 100 : p;
  return Math.max(0, Math.min(1, v));
}

export function isAudioFile(file: { type: string; name: string }): boolean {
  if (file.type) return file.type.startsWith("audio/");
  // Some browsers leave `type` empty; fall back to common audio extensions.
  return /\.(mp3|wav|m4a|aac|ogg|oga|opus|flac|webm|aiff?)$/i.test(file.name);
}
