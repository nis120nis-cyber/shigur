# Recon map: Immersive Workout (iOS) → our own camera workout-games app (web)

Scope: the core loop — setup, a home hub with a daily 5-minute goal and
streak, one pose-controlled game (lane runner) end to end, results. More
games, reminders and the subscription come after.
For: short daily home workouts for adults and families (to confirm). Our own
name, world, characters and art: a product in the same genre, not a recreation.
Date: 2026-11-30

## Sources

| # | source | URL | notes |
| --- | --- | --- | --- |
| 1 | App Store listing (IL) | https://apps.apple.com/il/app/immersive-workout/id6755501310 | via the public iTunes lookup API |
| 2 | App Store screenshots ×6 | is1-ssl.mzstatic.com | saved to `replica/screens/` (gitignored, reference only) |
| 3 | Marketing site | https://immersiveworkouts.com | how it works, games, FAQ, price |
| 4 | Terms of Use | https://immersiveworkouts.com/terms | §licence forbids copying, derivative works and reverse engineering by users |
| 5 | Privacy Policy | https://immersiveworkouts.com/privacy | camera processed on device |

**Terms check:** the terms bind people who use the app. We did not use an
account or the app, only public pages and store screenshots, and we rebuild
features and patterns, not its code, art, text or content. Keep it that way:
nobody on this project installs it to study it.

What the public sources say: iPhone only, English only, iOS 16.4+. Prop the
phone up a few steps back, play on the TV via AirPlay / Apple TV / Chromecast /
Google TV, or on the phone alone. Moves are read on the phone, nothing is
recorded or sent. Five games, each a different workout, rounds of 1–3
minutes, built as "a few minutes a day". Free 3 days, then $19.99/year. Site
claims 36,301 rounds by 5,764 players in 151 countries and 4.6★ on the US
store (4 Nov 2026). Kids can play with an adult around; terms say 13+.

## Core loop

Each morning, play a couple of 1–3 minute movement games until the 5-minute
ring fills, the day gets stamped, and the streak grows.

## Screens

| ID | screen | how to reach | purpose | key components | states |
| --- | --- | --- | --- | --- | --- |
| S01 | Welcome | first open | pitch, start | hero, primary button | — |
| S02 | Plan setup | after S01 | pick a daily time, show first week | time picker, week dots, plan card | — |
| S03 | Camera permission | before first round | explain, request | explainer, button | prompt, granted, denied, no camera |
| S04 | Home hub | app open | today's goal, pick a game, start | progress ring (x:xx of 5:00), streak chip, mode toggle (phone/TV), game cards with length, medal dots, "today not stamped" nudge, Start | not played, partial, stamped |
| S05 | Setup / placement | Start | prop phone, step back | live preview, body outline, tips | no person, partial body, too close, ready |
| S06 | Game intro | after S05 | big title + one-word cue | countdown, cue word | — |
| S07 | Play (runner) | after S06 | the round | scene, HUD (score, time left), camera PiP | running, hit, paused (out of frame) |
| S08 | Results | round ends | show score, medal, minutes added | score, medal, today x:xx of 5:00, "hands up to play again" | normal, new record |
| S09 | Calendar | from S04 | month of stamped days | calendar grid, streak, bests per game | — |
| S10 | TV help | mode toggle | cast instructions | per-device steps | — |
| S11 | Paywall | after trial (later) | subscribe | plan, trial note | trial, expired |

## Flows

```
F01 First day
    S01 -> S02 -> S04 -> S03 -> S05 -> S06 -> S07 -> S08 -> S04
    taps: ~4, then hands-free in the round
    edge: camera denied, low light, two people in frame, phone falls over,
          too close, player walks away mid-round, slow device

F02 Daily habit
    (reminder) -> S04 -> Start -> S05 -> S06 -> S07 -> S08
    -> hands up -> S06 -> S07 -> S08 ... until 5:00 -> day stamped
    taps: 1, then hands-up gestures only

F03 Play on TV
    S04 mode toggle -> S10 -> cast -> F02
    edge: lag between phone camera and TV picture
```

## Components

| component | variants | states | used on |
| --- | --- | --- | --- |
| Button | primary, secondary, ghost | default, focus, disabled | all |
| Progress ring | daily goal | empty, partial, full | S04 S08 |
| Streak chip | — | 0, active, broken | S04 S09 |
| Game card | per game, with length + medal dots | locked, played, selected | S04 |
| Medal | bronze, silver, gold, none | — | S04 S08 S09 |
| Calendar grid | month | stamped, today, future | S09 |
| Mode toggle | phone / TV | — | S04 |
| Camera preview | full, PiP | live, no signal | S05 S07 |
| Body outline / skeleton overlay | guide, live | ok, warning | S05 |
| Countdown + cue word | — | — | S06 |
| HUD | score, time left | normal, hit flash | S07 |
| Toast / hint | info, warning | — | S05 S07 |

Design note: read from 2–3 m away — huge type, high contrast, bright flat
colours. The original uses saturated orange / green / blue panels and a
friendly white mascot; ours needs its own palette and mascot (replica-brand).

## Inferred data model

```
Profile    id, name, daily_goal_s (300), reminder_time, mode (phone|tv),
           lang (he|en)
           evidence: S02 plan, S04 toggle          confidence: high
Round      id, profile_id, game_id, started_at, duration_s, active_s,
           score, medal (none|bronze|silver|gold), new_record
           evidence: S04 "adds 2 min", S08          confidence: high
DayStamp   profile_id, date, active_s, stamped (active_s >= goal)
           evidence: S04 "today isn't stamped", S09 confidence: high
Best       profile_id, game_id, score, medal         confidence: high
Game       id, name, kind (cardio|rhythm|agility|arcade), length_s,
           medal_thresholds                          confidence: medium
Subscription  status (trial|active|expired), trial_ends_at  confidence: high
```

Relationships: Profile 1-n Round, Profile 1-n DayStamp, Profile 1-n Best,
Game 1-n Round. Streak = consecutive stamped days, derived. All of it can live
on the device for v1.

## Feature matrix

See `features.csv`. Must: 13, should: 12, could: 3, skip: 2.

## Out of scope (cannot or should not be cloned)

- Its name, mascot, art, game names, levels, music and copy. Several of its
  games also borrow the look of other famous games; we take only the movement
  mechanic and design our own worlds.
- Its player base.
- Native AirPlay from a camera app: on the web we use browser casting or a
  second-screen link.

## Size

Screens 11, flows 3, entities 6. Hard parts:
1. Pose detection in the browser (MediaPipe Pose Landmarker) fast enough on
   mid-range phones, and clean jump / squat / lean / hands-up signals without
   false triggers.
2. Game feel with ~100–200 ms of camera latency.
3. TV mode: camera on the phone, picture on the TV, low lag.

Size: M overall. The scoped v1 (hub + daily goal + one game) is S–M: a
playable prototype in days.

Hosting note: shigur's hosted sites run in a CSP sandbox with an opaque
origin; camera access there must be tested before choosing it as the host.

## Addendum 2026-11-30: screens shared by the user

Three screenshots the user sent from their own phone (not saved to the repo).
Patterns observed, not assets:

- **Paywall (S11) as the home screen once the trial ends:** session-length
  picker ("20 min" dropdown), settings button, a horizontal carousel of
  full-bleed game cards with page dots, a badge on the card for the day's
  format ("First and last": play one run now, beat it at the end), local
  price in shekels (3 days free, then ₪59.90 a year), a primary CTA
  ("Unlock every morning") and "Restore purchases".
- **TV home (S04 on the TV):** the game scene fills the screen as the
  background, the title and category plus length chip sit top-left, a
  daily-goal card sits top-right (ring, "x:xx to go today", "<game> adds n
  min"), and a bottom bar holds the streak chip, game thumbnails with
  lengths, and "Press Start on your phone". The phone acts as the remote and
  the TV shows the picture.
- **Day 1 goal is 3:00, not 5:00:** the goal ramps up.

New features: session-length setting, a "first and last" benchmark format,
a ramping daily goal, phone-as-remote on the TV, and local-currency pricing.

Terms note: these come from the user's own install, and the app's terms
forbid users from making derivative works. We keep using only general UX
patterns (also visible in the public store screenshots) and build our own
art, world, names and copy.
