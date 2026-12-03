# ADR 0001: Melody extraction runs in the browser

- Status: Accepted (feat/audio, 2026-12-03)
- Owner: feat/audio workstream
- Related: `docs/ARCHITECTURE.md` (open items: hosting, upload storage, max size/duration)

## Context

Uploaded audio must become a `Melody` (`src/lib/types.ts`) for the harmony engine. Two options:

| | In-browser (chosen) | Server (`/api/extract`) |
|---|---|---|
| Upload / storage | None. File never leaves the device. | Upload required; temporary storage decision (확인 필요 in ARCHITECTURE.md). |
| Copyright exposure | User audio is processed locally, never redistributed or retained. | Server receives and holds user audio, even briefly. |
| Hosting limits | Not affected by serverless body-size / execution-time limits. | Bound by host request-size and function-duration limits (hosting target: 확인 필요). |
| Algorithm ceiling | Plain-TS DSP (YIN). No source separation. | Could run Python/ML pitch trackers or source separation. |
| Client cost | CPU on the user's device; mitigated with a Web Worker. | None. |

## Decision

1. Extract in the browser. `extractMelody(file, onProgress)` in `src/lib/audio/index.ts` decodes with Web Audio, then analyses in a Web Worker. No `/api/extract` route is created on this branch.
2. Pipeline: `decodeAudioData` on an `OfflineAudioContext` at `ANALYSIS_SAMPLE_RATE` (resamples) → downmix to mono → YIN pitch tracking (absolute threshold + parabolic interpolation) → voicing gate (YIN aperiodicity and RMS relative to the loudest frame) → median smoothing within voiced runs → MIDI note segmentation (absorb sub-minimum runs into touching neighbours, merge same-pitch runs across short gaps, drop leftovers) → key (Krumhansl–Schmuckler, Krumhansl–Kessler profiles, spelled with `tonal`) and BPM (inter-onset-interval histogram folded into one octave).
3. The DSP core (`dsp/`, `analysis/`, `analyze.ts`) is pure: `Float32Array` + `sampleRate` in, `Note[]` / key / BPM out. It has no DOM or Web Audio dependency and is unit-tested in Node with synthetic signals.
4. Responsiveness: `new Worker(new URL("./melody.worker.ts", import.meta.url), { type: "module" })`. A production build with Next.js 16.5.0 / Turbopack (2026-12-03, `next build` output inspected locally) emitted the worker as a separate chunk loaded via Turbopack's worker bootstrap. If the worker cannot be created or crashes, `analyzeSamplesChunked` runs on the main thread and yields to the event loop between frame chunks. Decoding itself stays on the main thread because `OfflineAudioContext` is not available in workers in all browsers (확인 필요 per target browser), but `decodeAudioData` is asynchronous.
5. Key and BPM are labelled approximate in code and JSDoc. BPM is octave-ambiguous by construction (range `[80, 160)` by default).

## Limits (provisional)

`MAX_FILE_BYTES` and `MAX_DURATION_SEC` live in `src/lib/audio/constants.ts`. The current values are placeholders set by this workstream, not product decisions; owner confirmation is 확인 필요. Size is checked before decoding, duration after decoding.

## Consequences

- Works best on a solo voice or solo instrument. Mixed tracks with accompaniment will produce unreliable notes because YIN is monophonic; accuracy on real recordings is 확인 필요 (no real-audio test set exists yet).
- No server cost or upload storage for extraction; the ARCHITECTURE.md storage item can be answered "none" for extraction if this ADR stands.
- Error surface for the UI: `AudioExtractionError` with `code` in `file-too-large | too-long | decode-failed | no-melody` and a user-presentable `message`.
- Analysis runtime on user devices: 확인 필요. A Node run in the development container measured about 1.8 s for 120 s of synthetic audio at 16 kHz (2026-12-03, Vitest probe, not committed); browser and low-end mobile timings are not measured.
- Browser support for `OfflineAudioContext` at a 16 kHz sample rate: 확인 필요 for Safari. `decode.ts` falls back to 44.1 kHz if construction throws.

## Revisit when

- Accuracy on real a cappella recordings is unacceptable, or users mainly upload full mixes. Then evaluate a server route (`src/app/api/extract/`) with source separation, which needs the hosting and storage decisions first.
