# Build log: Mix

| ID | date | status | missing | harder than expected |
| --- | --- | --- | --- | --- |
| S09 Mix | 2026-12-07 | done | lip sync, watermark | Generate sat below the fold at 390px: made it sticky |
| S10 pick clip | 2026-12-07 | partial | trim | — |
| S11 pick photo | 2026-12-07 | done | camera capture | a faceless mannequin was detected upside down: added an upright full-body check with a clear message |
| S15 queue / result / library | 2026-12-07 | done | public link, post to feed | — |
| engine (on device) | 2026-12-07 | done, tested on rendered 3D characters only | real phones, real people | depth was in pixels, so the layering was random and the head vanished; legs held together in the photo got tied to each other (fixed with distances along the body and a side rule; crossed detections are swapped back); the original dancer's hair stayed in the background (now also erased around the head) |

Verification: `npm test` (10 checks on the rig math and the fill) and
`npm run e2e` (12 checks in Chromium with software WebGL: pickers, 30 s cap,
consent, a video really made on the device and playable, survives reload,
library, "another one like this", a clip with nobody in it fails with a clear
message, no sideways scroll at 390px, no page errors).
Test media are rendered three.js example characters (a dancer for the clip,
a standing figure for the photo). They are not in the repo, and so neither
are the screenshots made from them.
