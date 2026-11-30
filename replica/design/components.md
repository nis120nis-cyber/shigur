# Components

Stack: Preact and plain CSS, using the custom properties from `tokens.css`.
There is no Tailwind (see architecture.md), so components use `var(--c-*)`
and never raw hex. Icons come from Lucide (ISC licence). All illustrations,
the scene art and the mascot are our own.

Global rules:
- `dir` follows the language: `rtl` for Hebrew, `ltr` for English. Use logical
  properties (`margin-inline-start`, `inset-inline-end`) only, so components
  never need flipping.
- Touch targets are at least 48 px. Focus-visible is a 3 px `--c-focus` ring
  with a 2 px offset. On a TV every control must be reachable by arrow keys
  and Enter, for remotes and keyboards.
- `prefers-reduced-motion`: drop the bounce and scale, keep the fades.
- Distance rule: anything shown during play is at least `--fs-xl` on a phone
  and `--fs-tv-title` on a TV.

```
Button
  variants  primary (accent), secondary (surface + border), ghost, danger
  sizes     md 48px, lg 64px (CTA, with a round icon disc at the inline end)
  states    default, hover (accent-hover), active (scale .97), focus-visible, disabled (40% opacity), loading (spinner, label kept for screen readers)
  tokens    radius pill, font lg/700, on-accent text
  a11y      real <button>; an icon-only button needs aria-label
  used on   S01 S02 S03 S04 S06 S08 S11

IconButton
  variants  surface (white disc, shadow card)
  size      56px
  states    as Button
  a11y      aria-label required
  used on   S04 (settings), S07 (pause)

Chip
  variants  neutral (surface), category (accent-2), badge (badge / on-badge), streak (surface + flame icon)
  states    default, selected (for the session-length picker)
  tokens    radius pill, font sm/600, padding 8/16
  used on   S04 S06 S08 S09

Select (session length)
  pattern   a chip with a chevron that opens a bottom sheet of options (5 / 10 / 20 min)
  a11y      a native <select> on desktop; the sheet is role=dialog with focus trap, and Esc closes it
  used on   S04 S11

GameCard
  variants  large (carousel, full-bleed scene art, title display/800, one-line pitch), thumb (TV bar: art + length chip)
  states    default, selected (4px badge-coloured border, glow), locked (scrim + lock icon), played-today (check)
  tokens    radius xl (large) / lg (thumb), shadow pop when selected
  a11y      a button with the name, length and medal in its accessible name
  used on   S04 S11 (and the TV bar)

Carousel
  pattern   horizontal scroll-snap with a peek of the next card, page dots underneath
  a11y      arrow keys move between cards; dots are buttons with aria-current; respects RTL scroll direction
  used on   S04 S11

ProgressRing (daily goal)
  content   'm:ss' big in the middle, 'of m:ss' small underneath
  states    empty, partial, full (success colour + check, the day is stamped)
  tokens    track border, fill success, text text/xl
  a11y      role=progressbar with aria-valuenow, aria-valuemax and aria-valuetext ("1 minute 20 of 5 minutes")
  used on   S04 S08

GoalCard
  pattern   ProgressRing plus a greeting line (accent, 'Good morning · day n'), the remaining time (xl/700) and what the selected game adds (muted)
  used on   S04 (phone and TV), S08

StreakCalendar
  pattern   7-column month grid, weekday initials localised, Sunday first for he and Monday first for en
  states    per day: future, missed, stamped (success disc + check), today (focus ring)
  a11y      a table with an accessible name; each cell has a full date label
  used on   S09; a one-week strip on S02 and S04

Medal
  variants  none, bronze, silver, gold (our own flat disc design with a star)
  used on   S04 S08 S09

CameraPreview
  variants  full (setup), pip (corner during play, 22% width, radius md)
  states    live, no-signal, low-light warning
  note      mirrored horizontally so it behaves like a mirror
  used on   S05 S07

BodyGuide
  pattern   a dashed silhouette outline over the preview, which turns solid and green when the full body is inside; a live skeleton is drawn as dots and lines
  states    no person, partial, too close, ready
  a11y      a status line below, which is also announced (aria-live polite)
  used on   S05

Countdown / Cue
  pattern   3-2-1 then the cue word ('Run!' or 'Jump!'); tv-cue size, rotates in with a bounce, white with a thick rock-dark stroke
  used on   S06 S07

HUD
  content   score (top inline-start), time left (top inline-end), hit flash (red vignette, 150 ms)
  used on   S07

Overlay (pause / out of frame)
  pattern   scrim at 70%, title, a hint ('step back into the frame'), Resume / Quit
  a11y      role=dialog, focus on Resume
  used on   S07

Toast
  variants  info, warning
  pattern   top centre, 3 s, aria-live
  used on   S05 S07

Sheet (bottom)
  pattern   slides up, scrim, drag handle, Esc and scrim tap close it
  used on   S04 (session length, settings), S10
```
