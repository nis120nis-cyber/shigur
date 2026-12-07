# Architecture: Mix (photo + motion clip → video)

Reads `recon.md` and `features.csv`. Date: 2026-12-07.
Scope chosen by the user: **Mix first** (S09, S10, S11, S15, flow F01).

## Decision in one line

Its own Cloudflare Worker (`mix/`) with static assets, like `game/`: a
Preact app served by a small Worker that holds the model key and proxies the
three model calls. No accounts in the first slice; the library lives on the
device (IndexedDB).

## Stack

| layer | choice | why |
| --- | --- | --- |
| UI | Vite + Preact + TypeScript, plain CSS with tokens | same as `game/`, tiny bundle |
| API | Cloudflare Worker (`mix/worker/index.ts`), same deploy as the assets | key stays on the server, no CORS, free tier |
| model | Replicate, official HTTP API, **Wan 2.2 Animate** (open-weights). `wan-video/wan-2.2-animate-replace` when the background comes from the clip, `wan-video/wan-2.2-animate-animation` when it comes from the photo | official API, pay per second, the closest public model to the original's Mix. Swappable: one file (`worker/model.ts`) |
| files | Replicate Files API (temporary), result proxied through the Worker | no bucket needed for the slice; R2 when we keep videos server-side |
| quota | Workers KV counter per visitor IP per day (`DAILY_FREE`, default 5) + optional `ACCESS_CODE` | the key spends real money; nothing public without a cap |
| library | IndexedDB on the device (clips, photos, results as blobs) | no accounts yet |
| demo mode | when the Worker has no `REPLICATE_API_TOKEN`, the client fakes the job with the same function signatures | the whole flow works and is testable before there is a key |

## API

| method path | does | who | in | out | flow |
| --- | --- | --- | --- | --- | --- |
| GET /api/config | live or demo, quota left | anyone | — | `{live, dailyFree, left, needsCode}` | F01 |
| POST /api/files | upload a clip or photo to the model provider | anyone (size + type checked) | multipart `file` | `{url}` | F01 |
| POST /api/mix | start a generation, counts against the quota | anyone with quota (and code if set) | `{motionUrl, characterUrl, background, keepAudio, hd}` | `{id}` | F01 |
| GET /api/mix/:id | status and progress | anyone with the id | — | `{status, progress, error}` | F01 |
| GET /api/mix/:id/video | stream the result (only from `replicate.delivery`) | anyone with the id | — | mp4 | F01 |

## Parts that bite

- **Cost and abuse:** each video costs money on the owner's Replicate account.
  Quota per IP per day, an optional access code, size (50 MB) and length
  (30 s) caps on the clip.
- **Long jobs:** 1–5 minutes. The client polls every 3 s and survives a
  reload (jobs are in IndexedDB and resume polling).
- **Expiring outputs:** Replicate deletes outputs after about an hour, so the
  client downloads the result into IndexedDB as soon as it is done.
- **Model input names** were written from the provider's public model pages
  and could not be checked from this environment (network blocked). They are
  in one place, `worker/model.ts`.
- **Consent:** photos of real people. A checkbox on Generate; moderation later.

## Build order

1. Slice (this commit): S09 Mix, S10 pick clip, S11 pick photo, S15 library +
   result, demo mode, Worker with the real provider calls.
2. Templates (our own clips), watermark on free, accounts + credits + Stripe,
   then the feed (S02, S05) with Remix.
