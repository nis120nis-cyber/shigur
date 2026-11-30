// The real runner: a Mixamo character (downloaded by the user from their own Mixamo account),
// converted to an optimised GLB (public/models/runner.glb: meshopt + WebP, ~1.2 MB).
// It plugs into the same Human interface as the procedural runner, which stays as the fallback.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import type { Human } from './scenery';

export const RUNNER_URL = import.meta.env.BASE_URL + 'models/runner.glb';
const HEIGHT = 1.85;

export async function loadRunner(): Promise<Human> {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const gltf = await loader.loadAsync(RUNNER_URL);
  const model = gltf.scene;

  // stand on the ground, ~1.85 m tall
  const box = new THREE.Box3().setFromObject(model);
  const s = HEIGHT / (box.max.y - box.min.y);
  model.scale.setScalar(s);
  model.position.y = -box.min.y * s;
  model.traverse(o => {
    const m = o as THREE.Mesh;
    if (m.isMesh) { m.castShadow = true; m.receiveShadow = false; m.frustumCulled = false; }
  });

  const root = new THREE.Group();
  const body = new THREE.Group(); // duck pose lowers and tips this
  body.add(model); root.add(body);

  const mixer = new THREE.AnimationMixer(model);
  const clip = gltf.animations.find(a => a.name === 'run') ?? gltf.animations[0];
  const action = mixer.clipAction(clip);
  action.play();
  const dur = clip.duration;

  let duckBlend = 0;
  return {
    root,
    animate(ph: number, air: boolean, duck: number, dt: number) {
      duckBlend += (duck - duckBlend) * Math.min(1, dt * 16);
      // the clip is one stride: drive it by the game's stride phase, so the feet match the speed
      const cyc = ((ph / (Math.PI * 2)) % 1 + 1) % 1;
      // in the air, hold the frame with one knee driven up: reads as a running leap
      mixer.setTime(air ? 0.3 * dur : cyc * dur);
      // duck: drop and lean forward into a low crouch under the log
      body.position.y = -0.55 * duckBlend;
      body.rotation.x = 0.55 * duckBlend;
      body.scale.y = 1 - 0.18 * duckBlend;
    },
  };
}
