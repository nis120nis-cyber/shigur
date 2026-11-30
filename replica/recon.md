# Recon map: Immersive Workout (iOS) → our own camera-controlled workout game (web)

Scope: the core loop only — camera setup, a pose-controlled endless run
(run / jump / duck), and the results screen. Subscription comes later.
For: home fitness for families and individuals (to confirm). Our own world,
name and art; this is a game in the same genre, not a recreation.
Date: 2026-11-30

## Sources

| # | source | URL | notes |
| --- | --- | --- | --- |
| 1 | App Store listing (IL) | https://apps.apple.com/il/app/immersive-workout/id6755501310 | read via the public iTunes lookup API |
| 2 | Developer site | https://immersiveworkouts.com | not read yet (host not allowed) |
| 3 | Terms of Use | https://immersiveworkouts.com/terms | not read yet; check before using an account |
| 4 | Privacy Policy | https://immersiveworkouts.com/privacy | not read yet |
| 5 | App Store screenshots (6 iPhone, 6 iPad) | is1-ssl.mzstatic.com | not viewed yet (host not allowed) |

What the listing says (paraphrased): Games / Family / Health & Fitness, free
download with a 3-day free trial and then a subscription, English only, iOS
16.4+, 97 MB, version 2.3.8 (2026-11-24), first released 2025-12-11, one
rating (5★). Play: cast to the TV or play on the phone, prop the phone up so
the camera sees you, then run, jump and duck — the body is the controller.

Confidence: the listing is thin. Screens below are inferred from the
description and the genre; they get confirmed once the screenshots are read.

## Core loop

Stand in front of the phone, move your body to dodge obstacles in a running
game, and get a workout without noticing.

## Screens

| ID | screen | how to reach | purpose | key components | states |
| --- | --- | --- | --- | --- | --- |
| S01 | Welcome | first open | pitch + start | hero, primary button | first run, returning |
| S02 | Camera permission | from S01 | explain and request camera | explainer, button | prompt, granted, denied, no camera |
| S03 | Setup / placement | after S02 | prop phone, step back | live camera preview, body outline, tips | no person, partial body, too close, ready |
| S04 | Calibration | after S03 | read stance and height | skeleton overlay, countdown | detecting, locked, lost |
| S05 | Play | after S04 | the run | 3D/2D runner scene, HUD (score, distance, lives), small camera PiP | running, hit, paused (player out of frame), speed-up |
| S06 | Pause | player leaves frame or taps | stop safely | overlay, resume / quit | — |
| S07 | Results | game over | show the workout | score, time, est. calories, jumps/ducks count, best | new best, normal |
| S08 | Cast / TV help | from S01 or S05 | show on the big screen | instructions per device | — |
| S09 | Paywall | after trial (later) | subscribe | plans, trial note | trial active, expired |

## Flows

```
F01 First workout
    S01 -> S02 -> S03 -> S04 -> S05 -> S07
    happy path taps: 2 (start, allow camera), then hands-free
    edge: camera denied, low light, two people in frame, phone falls,
          player too close, player leaves mid-run, slow device (low FPS)

F02 Play again
    S07 -> S04 (quick re-lock) -> S05 -> S07
    happy path taps: 1

F03 Play on TV
    S01 -> S08 -> (cast) -> S03 ...
    edge: cast latency vs. camera on the phone
```

## Components

| component | variants | states | used on |
| --- | --- | --- | --- |
| Button | primary, secondary, ghost | default, focus, disabled | S01 S02 S06 S07 S09 |
| Camera preview | full, picture-in-picture | live, no signal | S03 S04 S05 |
| Body outline / skeleton overlay | guide, live | ok, warning | S03 S04 |
| Countdown | 3-2-1-Go | — | S04 |
| HUD | score, distance, lives, speed | normal, hit flash | S05 |
| Big readable text for distance viewing | — | — | S03–S07 |
| Toast / hint | info, warning | — | S03 S05 |

Design note: everything is read from 2–3 m away, so huge type and high contrast.

## Inferred data model

```
Session   id, started_at, ended_at, score, distance, duration_s,
          jumps, ducks, hits, est_calories, world_id
          evidence: Health & Fitness category, game loop   confidence: medium
Profile   id, name, height_cm (for calibration), weight_kg (optional, calories)
          evidence: calorie estimates need it             confidence: guess
Best      profile_id, world_id, best_score
          confidence: guess
Subscription  user_id, status (trial | active | expired), trial_ends_at
          evidence: "3-day free trial, then a subscription" confidence: high
```

Relationships: Profile 1-n Session; Profile 1-n Best; User 1-1 Subscription.
For the first version all of this can live on the device; no server needed.

## Feature matrix

See `features.csv`. Must: 13, should: 8, could: 5, skip: 2.

## Out of scope (cannot or should not be cloned)

- The original's name, characters, art, levels, music and look — we design
  our own world.
- Its viral social audience.
- Native iOS casting APIs — on the web we use browser casting or a
  second-screen link instead.

## Size

Screens 9, flows 3, entities 4. Hard parts:
1. Reliable pose detection in the browser (MediaPipe Pose) at a playable
   frame rate on mid-range phones, and turning landmarks into clean
   jump / duck / run signals without false triggers.
2. A runner that feels good with ~100–200 ms of camera latency (generous
   hitboxes, telegraphed obstacles).
3. TV play: camera on the phone, picture on the TV, without lag.

Size: M (a few weeks for a polished version; a playable prototype is days).

Hosting note: shigur's hosted sites run in a CSP sandbox with an opaque
origin; camera access from that sandbox must be tested before choosing it
as the host (replica-architect).
