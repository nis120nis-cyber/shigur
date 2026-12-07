# Build log: Mix

| ID | date | status | missing | harder than expected |
| --- | --- | --- | --- | --- |
| Worker API | 2026-12-07 | done, provider mocked in tests | real call never made from here (Replicate blocked by this environment's network) | — |
| S09 Mix | 2026-12-07 | done | templates, model picker, lip sync, watermark/Fast mode | Generate sat below the fold at 390px: made it sticky above the tab bar |
| S10 pick clip | 2026-12-07 | partial | template library, trim | — |
| S11 pick photo | 2026-12-07 | partial | full-body check, camera capture | — |
| S15 queue / result / library | 2026-12-07 | done | public link, post to feed | — |

Verification: `npm test` (16 Worker checks with the provider mocked: upload,
type and URL checks, model choice and inputs, quota, progress, the video
proxy only from replicate.delivery, access code, demo mode) and
`npm run e2e` against `wrangler dev` (9 checks: empty state, 30 s cap,
consent gate, generate → progress → done, survives reload, library, "another
one like this" keeps the inputs, no sideways scroll at 390px, no console
errors). Screens in `clone-screens/`.
