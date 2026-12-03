/**
 * Limits and tuning defaults for in-browser melody extraction.
 *
 * PROVISIONAL: MAX_FILE_BYTES and MAX_DURATION_SEC are placeholders chosen by the
 * feat/audio workstream, not product decisions. docs/ARCHITECTURE.md lists
 * "Max upload size / duration" as 확인 필요; replace these once the owner confirms.
 */

/** Largest accepted upload, in bytes. PROVISIONAL (확인 필요): 25 MiB placeholder. */
export const MAX_FILE_BYTES = 25 * 1024 * 1024;

/** Longest accepted decoded audio, in seconds. PROVISIONAL (확인 필요): 10 min placeholder. */
export const MAX_DURATION_SEC = 10 * 60;

/**
 * Sample rate the browser decoder resamples to before analysis. Sung melodies
 * sit well below 8 kHz, so 16 kHz keeps the YIN cost low. Falls back to the
 * decoder's native rate if the browser rejects this value.
 */
export const ANALYSIS_SAMPLE_RATE = 16_000;
