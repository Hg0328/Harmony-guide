# ADR 0001: Melody extraction runs in the browser

- Status: Proposed
- Date: 2026-12-03
- Branch: feat/audio

## Context

`extractMelody(file, onProgress?)` must turn an uploaded audio file into a `Melody` (`src/lib/types.ts`). `docs/ARCHITECTURE.md` (2026-12-03) lists hosting target, plan limits, whether uploads are stored, and maximum upload size/duration as 확인 필요.

## Decision

1. Process entirely in the browser. No server upload, no storage, no `src/app/api/extract/` route.
2. Pipeline: decode (`OfflineAudioContext.decodeAudioData`, resampled to 22050 Hz) -> mono average -> box-average decimation to about 11025 Hz -> YIN pitch tracking with a CMND voicing threshold and an RMS gate -> median smoothing over voiced frames -> segmentation into MIDI notes (minimum note length, merge of same-pitch runs across short gaps).
3. Key: Krumhansl-Schmuckler on a duration-weighted pitch-class histogram. `keyConfidence` is the best Pearson correlation clamped to 0..1. BPM: inter-onset-interval voting folded into 70..160. Both are approximations and must be presented as such.
4. Run analysis in a Web Worker. If the Worker cannot be created or fails, fall back to chunked processing on the main thread that yields to the event loop between chunks. Progress is reported as 0..1 (decode takes the first 0.1).
5. Errors are thrown as `AudioError` with a `code` (`FILE_EMPTY`, `FILE_TOO_LARGE`, `DURATION_TOO_LONG`, `DECODE_FAILED`, `NO_MELODY_FOUND`, `UNSUPPORTED_ENVIRONMENT`).

## Reasons

- Storage of uploaded files is an open item (확인 필요); processing locally avoids needing an answer and avoids sending user audio to a server.
- Hosting plan limits are 확인 필요, so a design that depends on server request size or execution time cannot be validated yet.
- `decodeAudioData` and `Worker` are standard browser APIs; no new dependency is added (`package.json` unchanged).

## Consequences

- Analysis time and memory depend on the user's device; no measurement has been taken (확인 필요).
- Decoding happens on the main thread because `AudioContext` is unavailable inside workers; only the DSP runs in the worker.
- Supported codecs depend on the browser's decoder.
- YIN assumes a monophonic source. Polyphonic or accompanied recordings give unreliable notes. No vocal separation is attempted.
- `MAX_FILE_BYTES` (20 MiB) and `MAX_DURATION_SEC` (300 s) in `src/lib/audio/constants.ts` are temporary values pending owner confirmation (확인 필요).
- Analysis parameters (voicing threshold 0.15, window 512, hop 128, minimum note 0.08 s) are implementation choices verified only against synthetic signals in `src/lib/audio/audio.test.ts`; behaviour on real recordings is 확인 필요.

## Alternatives not chosen

- Server route `src/app/api/extract/`: needs upload size and storage decisions that are still 확인 필요.
- ML pitch models (for example CREPE): adds a dependency and model download; no evidence in the repository that it is needed.

## Addendum (2026-12-03): repeated same-pitch notes

The YIN window (512 samples at 11025 Hz, about 46 ms) is longer than a short re-articulation gap, so frames inside a 40 ms gap still report the same pitch and two notes were merged into one (8 notes instead of 14 on a synthetic Twinkle Twinkle). The segmenter now also receives a per-frame short-window RMS and treats frames below `energyDipRatio` (0.25) of the local peak as unvoiced. Same-pitch runs are bridged across a fully unvoiced gap only up to `maxUnvoicedGapSec` (0.02 s); gaps containing voiced frames still bridge up to `maxGapSec` (0.05 s). Both thresholds were tuned on synthetic signals only; behaviour on real recordings (확인 필요).

## Addendum (2026-12-04): Basic Pitch for recordings with accompaniment

YIN assumes one dominant pitch per frame. On a synthetic vocal plus chord-pad mix, the share of melody time tracked with the correct pitch was 98% without accompaniment and 0% once the accompaniment reached 0.3x the melody level (local Vitest run, synthetic signal).

`extractMelody` now tries Spotify Basic Pitch (`@spotify/basic-pitch` 1.0.1, Apache-2.0, polyphonic note transcription) first, on TensorFlow.js in the browser (WebGL backend, CPU as fallback):

- The model files (`model.json`, one weight shard, about 0.9 MB) are served from `public/models/basic-pitch/`. TensorFlow.js and the model are loaded lazily via dynamic import, so they are fetched only when a file is uploaded.
- `melodyLine.ts` reduces the overlapping transcribed notes to one line: notes inside MIDI 48–84, best score per 10 ms from amplitude, a bonus for continuing the same note and a penalty for large jumps. Same-pitch runs closer than 0.03 s are joined.
- If the model cannot load or run, or yields no notes, the previous YIN path runs unchanged.

Measured on synthetic signals only (headless Chromium, WebGL, 2026-12-04): on the same mix, the melody line had the correct pitch for 99% of the time at accompaniment levels 0 and 0.6, but 74% at 0.3 and at 1.0 (sustained chord tones sometimes win over the vocal). Accuracy on real songs is 확인 필요. Processing takes about 13 s for 7.5 s of audio in headless Chromium; time for long songs on user devices is 확인 필요.
