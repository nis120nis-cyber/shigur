// Runs a generation from start to saved video, and resumes after a reload.

import * as api from './api';
import { Job, MixSettings, getAsset, getJob, listJobs, newId, putJob } from './db';

const running = new Set<string>();
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function update(id: string, patch: Partial<Job>) {
  const j = await getJob(id);
  if (!j) return null; // deleted while running
  const next = { ...j, ...patch };
  await putJob(next);
  return next;
}

export async function createJob(motionId: string, characterId: string, settings: MixSettings, live: boolean) {
  const character = await getAsset(characterId);
  if (!character) throw new Error('missing');
  const job: Job = {
    id: newId(),
    demo: !live,
    createdAt: Date.now(),
    status: live ? 'uploading' : 'queued',
    progress: null,
    motionId,
    characterId,
    thumb: character.thumb,
    settings,
  };
  await putJob(job);
  void run(job.id);
  return job.id;
}

async function run(id: string) {
  if (running.has(id)) return;
  running.add(id);
  try {
    let job = await getJob(id);
    if (!job) return;
    if (job.demo) return await runDemo(job);

    if (!job.remoteId) {
      const [motion, character] = await Promise.all([getAsset(job.motionId), getAsset(job.characterId)]);
      if (!motion || !character) throw new api.ApiError('missing');
      const [motionUrl, characterUrl] = await Promise.all([
        api.upload(motion.blob, motion.name),
        api.upload(character.blob, character.name),
      ]);
      const remoteId = await api.startMix({ motionUrl, characterUrl, ...job.settings });
      const next = await update(id, { remoteId, status: 'queued' });
      if (!next) return;
      job = next;
    }

    for (;;) {
      await sleep(3000);
      const r = await api.getMix(job.remoteId!);
      if (r.status === 'failed') throw new api.ApiError(r.error || 'model');
      if (r.status === 'done') break;
      if (!(await update(id, { status: r.status, progress: r.progress }))) return;
    }
    const output = await api.getVideo(job.remoteId!);
    await update(id, { status: 'done', progress: 100, output });
  } catch (e) {
    await update(id, { status: 'failed', error: e instanceof api.ApiError ? e.code : 'unknown' });
  } finally {
    running.delete(id);
  }
}

async function runDemo(job: Job) {
  for (;;) {
    await sleep(400);
    const r = api.demoStatus(job.createdAt);
    if (r.status === 'done') break;
    if (!(await update(job.id, { status: r.status, progress: r.progress }))) return;
  }
  // No model in demo mode: the "result" is the motion clip itself.
  const motion = await getAsset(job.motionId);
  await update(job.id, { status: 'done', progress: 100, output: motion?.blob });
}

export async function resumeJobs() {
  for (const j of await listJobs()) {
    if (j.status === 'uploading') await update(j.id, { status: 'failed', error: 'interrupted' });
    else if (j.status === 'queued' || j.status === 'processing') void run(j.id);
  }
}
