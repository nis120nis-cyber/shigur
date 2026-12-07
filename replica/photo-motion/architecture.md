# Architecture: Mix (photo + motion clip → video)

Reads `recon.md` and `features.csv`. Date: 2026-12-07.
Scope chosen by the user: **Mix first** (S09, S10, S11, S15, flow F01).

## Decision in one line

**Changed 2026-12-07 (user's choice: free, in the browser).** No model
provider and no server: the video is made on the device. A static Preact app
on its own Cloudflare Worker (static assets only), like `game/`. The first
version, with Replicate behind a Worker, is in git history (commit 7f1da85).

## How a video is made (`mix/src/engine/`)

1. `pose.ts`: MediaPipe Pose Landmarker (full model, self-hosted WASM) with
   person masks. The photo once (IMAGE mode); the clip sampled at 15 fps
   (VIDEO mode), keeping a 256 px mask per sample, and the frame's pixels when
   the background comes from the clip.
2. `rig.ts`: the photo's pose must be upright and full body (else a clear
   error); crossed legs are swapped back. A grid mesh over the cut-out,
   skinned to 10 bones (torso, head, 2×upper arm, 2×forearm, 2×thigh, 2×shin)
   by distance measured along the body (steps across background cost 25×),
   and legs only take vertices from their own side.
   Each frame: torso = least-squares affine of shoulders + hips with squash
   limited to 70% (a flat cut-out can't turn sideways); limbs = rotate and
   stretch along the bone; joints the camera lost keep their rest direction;
   depth from MediaPipe z decides what is in front.
3. `fill.ts` + `index.ts`: the original person is painted out (push-pull
   fill). From the clip: a clean background plate from all frames where the
   spot was free, used under each frame's dilated mask plus a circle around
   the head (hair is often missed). From the photo: the same fill under the
   photo's mask. Landmarks are filled across missed frames and smoothed 1-2-1.
4. `gl.ts`: WebGL2 draws the background and the skinned mesh with a depth
   test; the clip plays in real time while `MediaRecorder` records the canvas
   plus the clip's sound (MP4 where the browser can, else WebM).

Takes about the clip's length to analyse plus its length to record (a 6 s
clip took ~40 s in headless Chromium with software WebGL). The tab must stay
in front: hidden tabs stop drawing frames, and the job fails with a clear
message after 15 s without one.

## Stack

| layer | choice | why |
| --- | --- | --- |
| UI | Vite + Preact + TypeScript, plain CSS with tokens | same as `game/`, small bundle |
| pose + masks | `@mediapipe/tasks-vision` PoseLandmarker full, GPU with CPU fallback | free, on device, already used in `game/` |
| render | WebGL2 | a skinned mesh needs triangles and a depth test |
| record | `MediaRecorder` on `canvas.captureStream()` + Web Audio for the clip's sound | built in to every current browser |
| library | IndexedDB on the device | no accounts |
| hosting | Cloudflare Workers static assets | free, same account as shigur |

## Limits, honestly

- It is a moving cut-out, not photoreal video: no new pixels are invented, so
  turning around, hidden body parts and clothes that move do not look right.
- Works best with a full-body photo facing the camera, arms a little away
  from the body, legs a little apart, and a clip with one person seen whole.
- Slow phones take longer; very long clips are capped at 30 s.

## Build order (next)

1. Real-device check on phones (speed, Safari MP4 recording).
2. A sticker outline and a light shadow under the feet (hides edge errors).
3. Then the feed (S02, S05) with Remix, if wanted.
