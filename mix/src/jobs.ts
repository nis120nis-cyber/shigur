// Makes videos one at a time on this device, and picks up again after a reload.

import { Job, MixSettings, getAsset, getJob, listJobs, newId, putJob } from './db';
import { MakeError, makeVideo } from './engine';

const queue: string[] = [];
let busy = false;

async function update(id: string, patch: Partial<Job>) {
  const j = await getJob(id);
  if (!j) return null; // deleted meanwhile
  const next = { ...j, ...patch };
  await putJob(next);
  return next;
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
    await update(id, { status: 'processing', progress: 0, error: undefined });
    let shown = 0;
    const output = await makeVideo(motion.blob, character.blob, job.settings, (p) => {
      const r = Math.floor(p);
      if (r !== shown) { shown = r; void update(id, { progress: r }); }
    });
    await update(id, { status: 'done', progress: 100, output });
  } catch (e) {
    console.warn('make failed', e);
    await update(id, { status: 'failed', error: e instanceof MakeError || (e instanceof Error && /^[a-z_]+$/.test(e.message)) ? e.message : 'unknown' });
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
