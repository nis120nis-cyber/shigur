# Architecture: camera workout-games app (web)

Reads `recon.md` and `features.csv`. Date: 2026-11-30.

## Decision in one line

A static, installable web app (PWA). Pose detection runs fully on the device,
data lives on the device, and there is no server in v1. It is hosted as its own
Cloudflare Worker with static assets, on the same Cloudflare account as shigur.

## Why not host it inside shigur

Tested 2026-11-30 with Chromium: a page served with shigur's
`content-security-policy: sandbox …` header gets
`SecurityError: Invalid security origin` from `getUserMedia`. The sandbox gives
the page an opaque origin, and browsers refuse camera access there.
localStorage is also unavailable inside the sandbox. Loosening shigur's
sandbox would weaken isolation for every hosted site, so the game gets its
own Worker instead. shigur can still link to it.

## Stack

| layer | choice | why |
| --- | --- | --- |
| build | Vite + TypeScript | fast, static output, no server needed |
| UI screens | Preact + plain CSS with tokens from replica-design | about 4 KB, enough for 11 screens; React-like if we grow |
| game rendering | Canvas 2D (pseudo-3D lanes) | runs on any phone with no WebGL quirks; Three.js later if a game needs it |
| pose detection | `@mediapipe/tasks-vision` PoseLandmarker (lite model), GPU delegate, WASM and model self-hosted | official, free, on-device, 30+ fps on mid-range phones; nothing leaves the device |
| storage | localStorage, versioned JSON (`v1`) behind a small `store.ts` | tiny data; swap for IndexedDB only if it grows |
| i18n | own `t()` with `he.json` / `en.json`, `dir="rtl"` for Hebrew | Hebrew plus English is a gap the original leaves open |
| offline and install | web manifest + service worker (Workbox) | "Add to home screen", works offline after the first load |
| audio | Web Audio API, our own short SFX | low latency for hit and jump feedback |
| hosting | Cloudflare Workers static assets (`wrangler deploy`) | already in use for shigur, free tier, own domain later |
| later: accounts and paid plan | Worker + D1 (SQLite) + Stripe Checkout/Billing + Google sign-in (same pattern as shigur) | one database, one Worker, no App Store cut |
| later: TV second screen | Durable Object for signalling + WebRTC data channel (phone sends game state, TV renders) | only if screen mirroring is not good enough |

One app, one bundle, no microservices.

## Data model

### v1 (on device, `store.ts`)

```ts
type Medal = 'none' | 'bronze' | 'silver' | 'gold';
interface Profile { name: string; dailyGoalS: number /*300*/; reminderTime?: string /*"07:30"*/;
                    mode: 'phone' | 'tv'; lang: 'he' | 'en'; heightCm?: number; onboarded: boolean }
interface Round   { id: string; gameId: string; startedAt: string /*ISO UTC*/; durationS: number;
                    activeS: number; score: number; medal: Medal; newRecord: boolean }
interface Day     { date: string /*YYYY-MM-DD, local*/; activeS: number }   // stamped = activeS >= goal
interface Best    { gameId: string; score: number; medal: Medal }
interface Store   { v: 1; profile: Profile; rounds: Round[] /*last 200*/; days: Record<string, Day>;
                    bests: Record<string, Best> }
```

Streak is derived: consecutive stamped local dates ending today, or ending
yesterday if today is not stamped yet. Games are static config
(`games.ts`: id, kind, lengthS, medal thresholds).

### Later (server, D1): `replica/schema.sql`

The server copy exists only for sync across devices and for the subscription.
It is SQLite, so ids are text UUIDs and times are ISO-8601 UTC text. Every
row has an owner `user_id`, and every query in the Worker filters on the
signed-in user, with one check in the data layer. D1 has no row-level
security.

## API

v1 has no API. Everything is static files.

Later, on the same Worker:

| method path | what | who | input → output | flow |
| --- | --- | --- | --- | --- |
| POST /api/auth/google | verify Google ID token, set signed cookie | anyone | credential → user | sign-in |
| GET /api/me | profile + subscription status | user | → profile, status | F01, F02 |
| PUT /api/me | update profile | user | profile → ok | F01 |
| POST /api/sync | merge rounds and days (idempotent by round id) | user | rounds[], days[] → merged | F02 |
| POST /api/billing/checkout | Stripe Checkout session (yearly, trial) | user | → url | paywall |
| POST /api/billing/portal | Stripe customer portal | user | → url | paywall |
| POST /api/stripe/webhook | subscription events | Stripe (signature checked) | event → 200 | paywall |

Jobs: daily reminders through Web Push from a Cron Trigger, matched to each
user's reminder time in their time zone. These come later.

Only official public APIs (MediaPipe, Stripe, Google). Nothing from the
original app.

## Motion signals (the core of the product)

Landmarks come from PoseLandmarker in normalised image coordinates. Every
value is relative to the player's torso length `T` (shoulder midpoint to hip
midpoint), so it works at any distance from the camera.

| signal | rule (first version, tuned in replica-test) |
| --- | --- |
| calibrated | 33 landmarks visible above 0.6 for 1 s, full body in frame, torso height 15–45 % of the frame; record baseline hip y `H0` and `T` |
| jump | hip y rises above `H0 − 0.25·T` (image y goes up = smaller), then returns. Edge-triggered with a 400 ms refractory period |
| squat / duck | hip y drops below `H0 + 0.35·T` for at least 120 ms |
| lean left / right | shoulder-midpoint x offset from baseline above `0.4·T`, with hysteresis at `0.25·T`. Mirrored, so it matches the player's view |
| hands up | both wrists above the nose for 600 ms. Starts a round and plays again |
| active seconds | smoothed landmark motion energy above a threshold, counted per second. This fills the 5:00 ring, so standing still earns nothing |
| out of frame | fewer than 50 % of landmarks visible for 1 s: pause |

Smoothing: a One-Euro filter on hips, shoulders and wrists. Input lag is about
1–2 camera frames plus inference, so the game shows obstacles about 1 s ahead
and uses generous hitboxes.

## The parts that bite

- **Performance:** target 30 fps inference plus 60 fps render on a mid-range
  Android phone. Run inference in its own `requestVideoFrameCallback` loop,
  decoupled from rendering, and fall back to the CPU delegate. Show a "slow
  device" hint below 15 fps.
- **Camera permission UX:** iOS Safari needs `playsinline` and a user tap
  before the stream starts. A denied state must explain how to re-enable the
  camera per browser.
- **Lighting and backgrounds:** a low-confidence warning during setup (S05).
- **Two people in frame:** `numPoses: 1` tracks the most prominent person. Say
  "one player at a time".
- **Safety:** a pause when the player leaves the frame, a "clear space"
  warning on setup, and no sudden speed spikes.
- **Time zones:** days are keyed by the device's local date, rounds stored in
  UTC. Crossing midnight mid-round counts the round on the day it started.
- **Privacy:** no frames leave the device and nothing is recorded. Say so in
  the UI. It is also a selling point.
- **Storage loss:** private mode or cleared data wipes progress. Accept this
  in v1; sync arrives with accounts.
- **Later webhooks:** Stripe events can arrive twice. Upsert by event id.
- **GDPR (later):** a "delete my account" route that deletes all rows for the
  user.

## Build order

1. **Vertical slice:** S05 setup → S06 intro → S07 runner → S08 results, with
   real pose input, ugly. This proves MediaPipe in the browser and the game
   feel. No hub yet.
2. **Must-haves:** S04 hub (goal ring, streak, game card, phone/TV toggle), S03
   permission states, hands-up replay, out-of-frame pause, store and day
   stamping, Hebrew/English.
3. **Should-haves:** S01 and S02 onboarding plus plan, S09 calendar, medals and
   new-record screen, SFX and music, PWA install, TV help (S10), game 2
   (rhythm).
4. **Later:** accounts, sync, trial and subscription (S11), web-push reminders,
   games 3–5, second-screen TV.
5. **Fixes from replica-entrepreneur.**

Repo layout: a new top-level `game/` folder in this repo (Vite app, its own
`wrangler.jsonc`), kept apart from shigur's `src/`.
