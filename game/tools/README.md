# Gait capture

`src/game/gait.json` (the runner's run cycle) was captured from a running video:

1. `ffmpeg -i video.mp4 -vf "fps=24,scale=640:-1" public/mocap-tmp/f%03d.jpg`
2. Serve with `npx vite`. Copy `tools/mocap.html` to the app root, open `/mocap.html` with `window.N` set to the frame count,
   and save `window.RESULT` (MediaPipe world landmarks per frame) as `world.json`.
3. `python3 tools/gait_fit.py` (it loads `gait_capture.py`): joint angles in the body's side plane,
   a 3-harmonic fit on the clean side-view frames, both legs averaged half a cycle apart → `gait.json`.

The source video and frames are not kept in the repo.
