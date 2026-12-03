# Harmony Guide – Architecture

Purpose: help 2–4 people singing together get a harmony part per singer. The user picks a song from a built-in library or uploads an audio file, chooses the number of singers, and receives a guide for each part.

## Installed versions

From `package-lock.json` (2026-12-03):

| Package | Version |
|---|---|
| next | 16.5.0 |
| react / react-dom | 19.3.1 |
| typescript | 5.9.3 |
| tailwindcss / @tailwindcss/turbopack | 4.3.3 |
| tonal | 6.19.1 |
| vitest | 5.1.2 |
| vite-tsconfig-paths | 6.1.1 |
| eslint | 10.16.0 |

## Data flow

```
[Song library]  ─┐
                 ├─> Melody (src/lib/types.ts) ─> harmonize() ─> HarmonyResult ─> Guide screen
[Audio upload] ──┘   (extractMelody())            (piano roll + per-part playback)
```

`src/lib/types.ts` is the only shared contract. `harmonize()` and `extractMelody()` are stubs that throw `"not implemented"` until their branches land.

## Folder ownership

| Branch | Owned folders |
|---|---|
| feat/ui | `src/app/**` (excluding `api`), `src/components/**`, `src/data/songs/**` |
| feat/audio | `src/lib/audio/**`, `src/app/api/extract/**`, `docs/adr/**` |
| feat/harmony-engine | `src/lib/harmony/**`, `vercel.json` |

## Rules

- Do not edit another branch's folders.
- Changes to `src/lib/types.ts` go to `main` as a separate PR.
- Copyrighted songs are never bundled. Only public-domain songs go in `src/data/songs`.
- Gate before every push: `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`. CI (`.github/workflows/ci.yml`) runs the same steps on every pull request and on pushes to `main`.

## Open items (확인 필요)

- Hosting target and plan limits: 확인 필요
- Whether uploaded files are stored: 확인 필요
- Maximum upload size and duration: 확인 필요
