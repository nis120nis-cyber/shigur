# Recon map: Viggle AI (iOS) → our own photo-to-motion video app (web first)

Scope: the core loop: pick a motion video (a template or your own clip) and a
character photo, generate, get a video of that character doing the motion,
then watch, share and remix it in a feed. Multi-character, talking/singing
(Mic, Rap), Live (webcam) and Look Lab come after the core loop works.
For: to confirm with the user (Hebrew-first creators? a product to sell?).
Our own name, palette, templates and characters: a product in the same genre,
not a recreation of Viggle.
Date: 2026-12-07

## Sources

| # | source | URL | notes |
| --- | --- | --- | --- |
| 1 | App Store listing (IL) | https://apps.apple.com/il/app/viggle-ai-meme-dance-maker/id6503272013 | via the public iTunes lookup API: v2.1.1, iOS 16+, English only, 12+, 4.5★ (541 ratings, IL), free with in-app purchases |
| 2 | App Store screenshots ×8 | is1-ssl.mzstatic.com | saved to `replica/screens/viggle/` (gitignored, reference only, never shipped) |
| 3 | Marketing site, pricing, terms | https://www.viggle.ai/ | **not read**: the host is blocked by this session's network. Pricing, limits and the terms check are still open (see below) |

**Terms check: open.** The terms page could not be loaded. AI-video services
often forbid using the service or its outputs to build a competing product
or train models. We have not used an account or the app, only the store
listing and screenshots, and we rebuild features and patterns, not its code,
model, art, text, templates or characters. Keep it that way: nobody on this
project uses a Viggle account to study it until someone has read those terms.

## What the public sources say

- Built on its own "video-3D foundation model". **This is the product.** We
  cannot clone it; we call a third-party model through its official API
  (see Hard parts).
- Tools: **Mix** (photo + motion video → you in the scene; 8,000+ templates
  or your own clip), **Multi / Editor** (swap several people in one video),
  **Mic** (photo talks or sings with lip-sync: type text, record, or pick
  music), **Rap** (custom or AI lyrics), **Live** (real-time character swap
  on the webcam, stream to Twitch / YouTube / OBS), **Look Lab** (photo
  transformations: muscles, bald, gold...), **content feed** (remix, comment,
  follow).
- Free: up to 5 generations a day. Credits (⚡) shown top right of the
  creation screens ("80 ⚡"), a generation costs 2 ⚡. Paid unlocks Fast mode
  (no watermark) and "Remove watermark". Model picker ("V3, our latest model").
- Community: 40M+ users claimed; Discord.

## Core loop

One photo + one motion clip → tap Generate → a short video of your character
doing that move, watermarked on free, posted to a feed where others remix it.

## Screens

| ID | screen | how to reach | purpose | key components | states |
| --- | --- | --- | --- | --- | --- |
| S01 | Sign in | first open / any write | account | Apple / Google / email buttons | — |
| S02 | Feed: Explore | tab 1 (▶) | discover videos | top tabs Follow / Explore / Category, search, 2-col masonry cards (thumb, title, author avatar+name, remix count) | loading, filled, empty (Follow with no follows) |
| S03 | Feed: Category | top tab | browse by theme | category chips + grid | — |
| S04 | Search | 🔍 | find videos, characters, users | input, results tabs | empty, no results |
| S05 | Video player | tap a card | watch, engage | full-screen vertical video, side rail (like + count, comments + count, share, **Remix** + count), author row + Follow, title, date, "Add comment…" bar, swipe to next | playing, paused, own video |
| S06 | Comments sheet | 💬 | read / write | list, input | empty, filled |
| S07 | Characters | tab 2 (mask) | pick a character to use | Follow / Explore / Category tabs, 2-col grid (image, name, remix count), filter | — |
| S08 | Create menu | tab 3 (+) | pick a tool | Mix, Multi, Mic, Rap, Live, Look Lab tiles | — |
| S09 | Mix | Create → Mix, or Remix on S05 | make a video | title bar with credits (80 ⚡), Motion slot (video, swap ⇄), Character slot (photo, swap), Background slot (From video / custom), Audio slot (play, Lip sync toggle, delete), Model slot (V3), Fast mode (no watermark) toggle, **Generate 2 ⚡** | empty slots, filled, not enough credits, uploading |
| S10 | Pick motion | Motion slot | choose a clip | template grid by category, upload from camera roll, trim | — |
| S11 | Pick character | Character slot | choose a photo | my uploads, characters library, camera | photo rejected (no full body / face) |
| S12 | Multi | Create → Multi | several people in one clip | Motion preview with a coloured box per detected person, Character row (one photo per person, ✕ to clear), Model, Background, Fast mode, Generate | 1..n people detected, none detected |
| S13 | Mic | Create → Mic | photo talks / sings | Character, Audio ("my character's voice": text-to-speech, record, music library), Background, Remove watermark toggle, Generate, **Upgrade** chip | — |
| S14 | Rap | Create → Rap | photo raps | Character, lyrics (type or AI-write), beat, Generate | — |
| S15 | Generating / Library | after Generate | wait, then see result | queue list with progress, result player, save to camera roll, share, post / keep private | queued, processing, done, failed |
| S16 | Live | Create → Live | real-time swap on the webcam | full-screen camera with the character applied, power, flip camera, mic, mute, character carousel, Background, "Create my avatar", Library | permission prompt, denied, running |
| S17 | Look Lab | Create → Look Lab | photo transformations | photo, effect grid, Generate | — |
| S18 | Leaderboard / challenges | tab 4 (trophy) | trends, contests | ranked list (guess: not in the screenshots) | — |
| S19 | Profile | tab 5 | my stuff and stats | Upgrade chip, bell, menu, avatar, @handle + edit, bio, stats (Remix, Likes, Followers, Following), tabs Video / Character, filters All / public / private / liked, 3-col grid with remix counts and lock icons | own, someone else's (Follow button), empty |
| S20 | Paywall | Upgrade, or out of credits | subscribe / buy credits | plans, credits, perks (fast, no watermark) | — |
| S21 | Notifications | 🔔 | likes, remixes, follows | list | empty |
| S22 | Settings | ☰ | account | edit profile, language, privacy, delete account, sign out | — |

## Flows

```
F01 Make my first video (the core loop)
    S02 -> S08 -> S09 -> S10 (pick a template) -> S11 (upload photo) -> Generate -> S15 -> share
    taps: ~6 + one photo upload; then waits for the model
    edge: no sign-in yet, photo has no full body, clip has 2 people, out of
          credits, generation fails or times out, user leaves while waiting

F02 Remix from the feed
    S02 -> S05 -> Remix -> S09 (motion pre-filled) -> S11 -> Generate -> S15
    taps: ~4

F03 Several people
    S08 -> S12 -> pick clip -> one photo per detected box -> Generate -> S15
    edge: a person not detected, people cross each other

F04 Make my photo sing
    S08 -> S13 -> character -> audio (text / record / music) -> Generate -> S15

F05 Engage
    S05 -> like / comment / follow / share -> S19 of the author

F06 Upgrade
    out of credits or Fast mode toggle -> S20 -> pay -> back where you were
```

## Components

| component | variants | states | used on |
| --- | --- | --- | --- |
| Bottom tab bar (5) | feed, characters, + (lime), trophy, profile | active | S02 S07 S18 S19 |
| Top text tabs | Follow / Explore / Category | active underline | S02 S07 |
| Video card | feed, character, profile grid | private lock, remix count | S02 S07 S19 |
| Slot tile | Motion, Character, Background, Audio, Model | empty, filled, swap ⇄, delete | S09 S12 S13 |
| Primary button | Generate with cost ⚡ | default, disabled, loading | S09 S12 S13 |
| Toggle | Fast mode, Lip sync, Remove watermark | on, off, locked (paid) | S09 S13 |
| Credits chip | 80 ⚡ / Upgrade | low | S09 S13 S19 |
| Side action rail | like, comment, share, remix | active | S05 |
| Person box overlay | one colour per person | selected | S12 |
| Character carousel | avatars, selected ring | — | S16 |
| Bottom sheet | comments, share, pickers | — | S05 S10 S11 |
| Progress / queue item | queued, processing %, done, failed | — | S15 |

Design note: two worlds: the creation tools are dark (near-black) with one
neon-lime accent; the feed and profile are light. Ours needs its own palette
and name (replica-brand).

## Inferred data model

```
User         id, handle, name, avatar_url, bio, credits, plan (free|pro),
             daily_free_used, created_at
             evidence: S19 header, "80 ⚡", "5 free a day"    confidence: high
Asset        id, user_id, kind (photo|video|audio), url, width, height,
             duration_s, people (json: detected boxes)
             evidence: S09 slots, S12 boxes                   confidence: high
Character    id, user_id (null = library), name, image_url, is_public,
             remix_count                                       confidence: high (S07, S19 "Character" tab)
Template     id, name, category, video_asset_id, people_count, remix_count
             evidence: "8,000+ templates", S10                 confidence: medium
Job          id, user_id, tool (mix|multi|mic|rap|look), inputs (json: motion,
             characters[], background, audio, lip_sync, model),
             fast (bool), watermark (bool), cost, status (queued|processing|
             done|failed), progress, error, output_url, created_at
             evidence: Generate 2 ⚡, Fast mode, S15            confidence: high
Video (post) id, user_id, job_id, title, visibility (public|private),
             source_video_id (remix of), likes, comments, remixes, created_at
             evidence: S05 rail, S19 filters, lock icons        confidence: high
Like, Comment(id, video_id, user_id, text, created_at), Follow(follower, followee)
             confidence: high
CreditLedger id, user_id, delta, reason (daily|purchase|generate|refund)
             confidence: medium (guess)
Subscription user_id, plan, status, renews_at                    confidence: medium
```

Relationships: User 1-n Asset, Character, Job, Video; Job 1-1 Video when
posted; Video n-1 Video (remix chain); Template 1-n Job.

## Feature matrix

See `features.csv`. Must: 19, should: 14, could: 5, skip: 5.

## Out of scope (cannot or should not be cloned)

- **Its model.** Viggle's video-3D model is the product; we rent a similar
  model through an official API (character animation / motion transfer).
  Output quality will be that provider's, not Viggle's.
- Its name, logo, palette, copy, its 8,000+ templates and 1,000+ characters,
  and the famous characters and celebrities in its screenshots (Spider-Man,
  Homer Simpson, Harry Potter, footballers...). We ship our own templates
  (filmed or licensed) and no copyrighted characters; users bring their own
  photos.
- Its users, feed content and Discord community.
- Streaming integrations of Live (Twitch / OBS) need a real-time model: later,
  if at all.

## Size

Screens 22, flows 6, entities 10. Hard parts:
1. **The generation model**: choose a provider with an official API, cost
   per second of video (decides pricing and the free tier), queue + webhooks,
   1–5 minutes per video.
2. **Uploads and video storage**: large files, transcoding, thumbnails,
   watermarking, moderation (nudity, real people without consent, minors).
3. **Credits and payments**: daily free quota, credit ledger, subscriptions,
   refunds on failed jobs.
4. Multi-person detection (S12) and Live (S16) are each their own project.

Size: L for the whole app. The scoped v1 (sign in, Mix with templates +
own photo, queue, library, simple public feed with likes and remix) is M:
a few weeks, mostly backend.

## Still open

- Read viggle.ai pricing and terms (blocked host here; the user can paste
  them, or allow `www.viggle.ai` in the environment's network).
- Which model provider (needs an API key and a budget).
- Who it is for and the language (Hebrew/RTL like the rest of this repo?).
