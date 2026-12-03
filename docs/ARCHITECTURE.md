# Harmony Guide – Architecture

Purpose: help 2+ people singing together find harmony parts. The user either picks a song from a built-in library or uploads an audio file; the site extracts the melody, generates one harmony line per extra singer, and plays/shows each part as a guide.

Stack (from `package.json`, 2026-12-03): Next.js 16.5.0 (App Router), React 19.3.1, TypeScript, Tailwind 4.3.3, `tonal` for music theory, Vitest for tests.

## Data flow

```
[Song library]  ─┐
                 ├─> Melody (src/lib/types.ts) ─> harmonize() ─> HarmonyResult ─> Guide UI (piano roll + per-part playback)
[Audio upload] ──┘   (via /api/extract or in-browser pitch detection)
```

`src/lib/types.ts` is the only shared contract. Each workstream codes against it and owns its own folders.

## Workstreams (three parallel sessions)

| Branch | Owns | Delivers |
|---|---|---|
| `feat/ui` | `src/app/**` (pages, layout), `src/components/**`, `src/data/songs/**` | App shell, song picker with a small seed library (public-domain songs only), singer-count selector, upload form UI, harmony guide view (piano roll, mute/solo per part, Web Audio playback). Uses `harmonize()` and `extractMelody()` stubs until the others merge. |
| `feat/audio` | `src/lib/audio/**`, `src/app/api/extract/**` | `extractMelody(file): Promise<Melody>` – upload handling, decode, monophonic pitch tracking, note segmentation, key/BPM estimate. Decide in-browser vs. server extraction and record it in `docs/adr/`. |
| `feat/harmony-engine` | `src/lib/harmony/**`, `.github/workflows/**`, `vercel.json` | `harmonize(req: HarmonyRequest): HarmonyResult` – key detection, diatonic 3rd/6th/5th harmonies, voice assignment by singer count and range. Unit tests. CI (lint, typecheck, test, build) and deploy config. |

Rules:
- Do not edit another workstream's folders. If you need a change in `src/lib/types.ts`, open a small PR to `main` first.
- Open a PR to `main` when your branch builds and tests pass; rebase on `main` before merging.
- Copyrighted songs are never bundled in `src/data/songs`; user uploads are processed, not redistributed.

## Open items (확인 필요)
- Hosting target and plan limits: 확인 필요
- Storage for uploaded files (none vs. temporary blob storage): 확인 필요
- Max upload size / duration: 확인 필요
