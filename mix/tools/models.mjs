// Copies MediaPipe's WASM and downloads the pose model into public/mediapipe.
import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
const out = 'public/mediapipe/';
mkdirSync(out, { recursive: true });
cpSync('node_modules/@mediapipe/tasks-vision/wasm', out, { recursive: true });
const model = out + 'pose_landmarker_full.task';
if (!existsSync(model)) {
  const url = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/latest/pose_landmarker_full.task';
  const r = await fetch(url);
  if (!r.ok) throw new Error(`model download failed: ${r.status}`);
  writeFileSync(model, Buffer.from(await r.arrayBuffer()));
}
// Hosts that only serve known file types (claude.ai artifacts) get it as base64 text.
import { readFileSync } from 'node:fs';
writeFileSync(model + '.b64.txt', readFileSync(model).toString('base64'));
console.log('mediapipe ready');
