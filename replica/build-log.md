# Build log

| ID | date | status | missing | harder than expected |
| --- | --- | --- | --- | --- |
| design | 2026-11-30 | done | — | — |
| S07 runner (3D) | 2026-11-30 | done | timed rounds, power-ups, sound | flat SVG art looked amateur; moved to Three.js with low-poly models built in code |
| S03 camera permission | 2026-11-30 | done | per-browser re-enable illustrations | — |
| S05 setup + calibration | 2026-11-30 | done | low-light warning | — |
| S06 cue | 2026-11-30 | done | — | — |
| S07 pose control | 2026-11-30 | done, untested on a real body | threshold tuning on real phones | can't test a real body in CI: added `?sim` mode (synthetic landmarks through the same pipeline) + 10 unit tests on the signal logic |
| S08 results | 2026-11-30 | done | separate new-record screen | — |
| S04 home hub | 2026-11-30 | done | phone/TV mode toggle | grid + carousel overflowed at 390px; fixed with min-width: 0 |
| data layer | 2026-11-30 | done | server sync (replica-backend) | — |
| S09 calendar, S01/S02 onboarding, S10 TV help | — | not started | — | — |

Verification: `npm test` (10 signal tests) and the Playwright e2e run, which
covers 13 checks: the real MediaPipe pipeline on Chrome's fake camera, the
camera-error state, and the sim flow (no person → too close → calibrate →
hands up → play → lean → leave frame pauses → return resumes). Software WebGL
in CI runs at about 10 fps, so it says nothing about real-device speed.

Update: 17 unit tests (signals and store) and 29 e2e checks, all passing. Home at 390px and 1440px: no sideways scroll, Start reachable by keyboard.
