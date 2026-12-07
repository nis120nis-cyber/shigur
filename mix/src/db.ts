// On-device storage: clips, photos and finished videos as blobs (IndexedDB).

export type AssetKind = 'clip' | 'photo';
export interface Asset {
  id: string;
  kind: AssetKind;
  blob: Blob;
  thumb: Blob;
  name: string;
  durationS?: number;
  createdAt: number;
}

export type JobStatus = 'uploading' | 'queued' | 'processing' | 'done' | 'failed';
export interface MixSettings {
  background: 'video' | 'photo';
  keepAudio: boolean;
  hd: boolean;
}
export interface Job {
  id: string;
  remoteId?: string;
  demo: boolean;
  createdAt: number;
  status: JobStatus;
  progress: number | null;
  error?: string;
  motionId: string;
  characterId: string;
  thumb: Blob;
  output?: Blob;
  settings: MixSettings;
}

let dbp: Promise<IDBDatabase> | null = null;
function db(): Promise<IDBDatabase> {
  return (dbp ??= new Promise((ok, no) => {
    const r = indexedDB.open('mix', 1);
    r.onupgradeneeded = () => {
      r.result.createObjectStore('assets', { keyPath: 'id' });
      r.result.createObjectStore('jobs', { keyPath: 'id' });
    };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  }));
}

function tx<T>(store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return db().then(
    (d) =>
      new Promise<T>((ok, no) => {
        const req = fn(d.transaction(store, mode).objectStore(store));
        req.onsuccess = () => ok(req.result);
        req.onerror = () => no(req.error);
      }),
  );
}

const listeners = new Set<() => void>();
export function onChange(fn: () => void) {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}
const changed = () => listeners.forEach((f) => f());

export const newId = () => crypto.randomUUID();

export async function putAsset(a: Asset) {
  await tx('assets', 'readwrite', (s) => s.put(a));
  changed();
}
export const getAsset = (id: string) => tx<Asset | undefined>('assets', 'readonly', (s) => s.get(id));
export async function listAssets(kind: AssetKind) {
  const all = await tx<Asset[]>('assets', 'readonly', (s) => s.getAll());
  return all.filter((a) => a.kind === kind).sort((a, b) => b.createdAt - a.createdAt);
}
export async function deleteAsset(id: string) {
  await tx('assets', 'readwrite', (s) => s.delete(id));
  changed();
}

export async function putJob(j: Job) {
  await tx('jobs', 'readwrite', (s) => s.put(j));
  changed();
}
export const getJob = (id: string) => tx<Job | undefined>('jobs', 'readonly', (s) => s.get(id));
export async function listJobs() {
  const all = await tx<Job[]>('jobs', 'readonly', (s) => s.getAll());
  return all.sort((a, b) => b.createdAt - a.createdAt);
}
export async function deleteJob(id: string) {
  await tx('jobs', 'readwrite', (s) => s.delete(id));
  changed();
}
