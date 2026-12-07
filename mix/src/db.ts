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

export type JobStatus = 'queued' | 'processing' | 'done' | 'failed';
export interface MixSettings {
  background: 'video' | 'photo';
  keepAudio: boolean;
  hd: boolean;
}
export interface Job {
  id: string;
  createdAt: number;
  status: JobStatus;
  progress: number | null;
  /** What it is doing now, and about how many seconds are left. */
  stage?: string;
  etaS?: number | null;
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
    if (typeof indexedDB === 'undefined') return no(new Error('no_idb'));
    const r = indexedDB.open('mix', 1);
    r.onupgradeneeded = () => {
      r.result.createObjectStore('assets', { keyPath: 'id' });
      r.result.createObjectStore('jobs', { keyPath: 'id' });
    };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  }));
}

// Where IndexedDB is not allowed, keep everything in memory for this visit.
const mem: Record<string, Map<string, any>> = { assets: new Map(), jobs: new Map() };
let memOnly = false;
function memReq(store: string, fn: (s: IDBObjectStore) => IDBRequest<any>): any {
  const m = mem[store];
  const fake = {
    put: (v: any) => (m.set(v.id, v), v.id),
    get: (k: string) => m.get(k),
    getAll: () => [...m.values()],
    delete: (k: string) => (m.delete(k), undefined),
  };
  return fn(fake as unknown as IDBObjectStore);
}

function tx<T>(store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  if (memOnly) return Promise.resolve(memReq(store, fn));
  return db().catch(() => { memOnly = true; return null; }).then((d) => (d ? run<T>(d, store, mode, fn) : (memReq(store, fn) as T)));
}
function run<T>(d: IDBDatabase, store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return Promise.resolve(d).then(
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
