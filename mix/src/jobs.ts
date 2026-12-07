// Makes videos one at a time on this device, and picks up again after a reload.

import { Job, MixSettings, getAsset, getJob, listJobs, newId, putJob } from './db';
import { MakeError, makeVideo } from './engine';

const queue: string[] = [];
let busy = false;

// One write at a time, so a late progress write can't undo 'done'.
let writes: Promise<unknown> = Promise.resolve();
function update(id: string, patch: Partial<Job>) {
  const w = writes.then(async () => {
    const j = await getJob(id);
    if (!j) return null; // deleted meanwhile
    const next = { ...j, ...patch };
    await putJob(next);
    return next;
  });
  writes = w.catch(() => {});
  return w;
}

export async function createJob(motionId: string, characterId: string, settings: MixSettings) {
  const character = await getAsset(characterId);
  if (!character) throw new Error('missing');
  const job: Job = { id: newId(), createdAt: Date.now(), status: 'queued', progress: null, motionId, characterId, thumb: character.thumb, settings };
  await putJob(job);
  enqueue(job.id);
  return job.id;
}

function enqueue(id: string) {
  if (!queue.includes(id)) queue.push(id);
  void pump();
}

async function pump() {
  if (busy) return;
  busy = true;
  try {
    for (let id = queue.shift(); id; id = queue.shift()) await run(id);
  } finally {
    busy = false;
  }
}

async function run(id: string) {
  const job = await getJob(id);
  if (!job || job.status === 'done') return;
  try {
    const [motion, character] = await Promise.all([getAsset(job.motionId), getAsset(job.characterId)]);
    if (!motion || !character) throw new MakeError('missing');
    await update(id, { status: 'processing', progress: 0, stage: 'model', etaS: null, error: undefined });
    let shown = -1, shownStage = '', at = 0, moved = performance.now();
    // Whatever happens inside, the job never hangs: 90 s without any progress ends it.
    let watch = 0;
    const stuck = new Promise<never>((_, no) => {
      watch = window.setInterval(() => performance.now() - moved > 90000 && no(new MakeError('stalled')), 2000);
    });
    const making = makeVideo(motion.blob, character.blob, job.settings, (p, stage, eta) => {
      moved = performance.now();
      const r = Math.floor(p), now = performance.now();
      // At most about once a second, unless the percent or the stage changed.
      if (r === shown && stage === shownStage && now - at < 1000) return;
      shown = r; shownStage = stage; at = now;
      void update(id, { progress: r, stage, etaS: eta == null ? null : Math.round(eta) });
    });
    const output = await Promise.race([making, stuck]).finally(() => clearInterval(watch));
    await update(id, { status: 'done', progress: 100, stage: undefined, etaS: undefined, output });
  } catch (e) {
    console.warn('make failed', e);
    await update(id, { status: 'failed', stage: undefined, etaS: undefined, error: e instanceof MakeError || (e instanceof Error && /^[a-z_]+$/.test(e.message)) ? e.message : 'unknown' });
  }
}

export async function retry(id: string) {
  await update(id, { status: 'queued', progress: null, error: undefined });
  enqueue(id);
}

export async function resumeJobs() {
  const open = (await listJobs()).filter((j) => j.status === 'queued' || j.status === 'processing').reverse();
  for (const j of open) {
    await update(j.id, { status: 'queued', progress: null });
    enqueue(j.id);
  }
}
