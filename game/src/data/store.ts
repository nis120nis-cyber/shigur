// On-device data layer (v1). Same shape the server sync will use later (see replica/schema.sql).
// Every storage access is guarded: private mode or blocked storage falls back to memory.

export type Medal = 'none' | 'bronze' | 'silver' | 'gold';
export interface Round { id: string; gameId: string; startedAt: string; localDate: string; durationS: number; activeS: number; score: number; medal: Medal }
export interface Profile { sessionMin: number; lang: 'he' | 'en' }
export interface Data { v: 1; profile: Profile; rounds: Round[]; days: Record<string, number>; bests: Record<string, { score: number; medal: Medal }> }

export interface GameDef { id: string; title: string; pitch: string; kind: string; lengthMin: number; medals: [number, number, number]; ready: boolean }
export const GAMES: GameDef[] = [
  { id: 'canyon', title: 'ריצת הקניון', pitch: 'קופצים, מתכופפים, נוטים. עד הזריחה.', kind: 'קרדיו', lengthMin: 2, medals: [300, 800, 1500], ready: true },
  { id: 'beach', title: 'ריצת החוף', pitch: 'שקיעה, דקלים וטירות חול. רצים לאורך הים.', kind: 'קרדיו', lengthMin: 2, medals: [300, 800, 1500], ready: true },
  { id: 'snow', title: 'ריצת השלג', pitch: 'הרים מושלגים, אורות צפון ואנשי שלג.', kind: 'קרדיו', lengthMin: 2, medals: [300, 800, 1500], ready: true },
  { id: 'city', title: 'ריצת הלילה', pitch: 'עיר נאון בלילה: מכוניות, מחסומים ושלטים.', kind: 'קרדיו', lengthMin: 2, medals: [300, 800, 1500], ready: true },
];

const KEY = 'cw:v1';
const empty = (): Data => ({ v: 1, profile: { sessionMin: 5, lang: 'he' }, rounds: [], days: {}, bests: {} });

export interface Storage { get(): string | null; set(v: string): void }
let memory: string | null = null;
const browserStorage: Storage = {
  get() { try { return localStorage.getItem(KEY); } catch { return memory; } },
  set(v) { try { localStorage.setItem(KEY, v); } catch { memory = v; } },
};

export const localDate = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const addDays = (ymd: string, n: number) => { const [y, m, d] = ymd.split('-').map(Number); return localDate(new Date(y, m - 1, d + n)); };

export function medalFor(game: GameDef, score: number): Medal {
  const [b, s, g] = game.medals;
  return score >= g ? 'gold' : score >= s ? 'silver' : score >= b ? 'bronze' : 'none';
}

export class Store {
  data: Data;
  private storage: Storage;
  constructor(storage: Storage = browserStorage) {
    this.storage = storage;
    let d: Data | null = null;
    try { d = JSON.parse(storage.get() ?? 'null'); } catch { d = null; }
    this.data = d && d.v === 1 ? { ...empty(), ...d, profile: { ...empty().profile, ...d.profile } } : empty();
  }
  private save() { this.storage.set(JSON.stringify(this.data)); }

  /** Daily goal in seconds: ramps from 3 minutes on the first days to the chosen session length. */
  goalS(): number {
    const stampedDays = Object.keys(this.data.days).filter(d => this.isStamped(d)).length;
    const target = this.data.profile.sessionMin * 60;
    return Math.min(target, 180 + stampedDays * 60);
  }
  activeToday(today = localDate()) { return this.data.days[today] ?? 0; }
  isStamped(date: string) {
    // a day counts when it reached the goal that applied then; v1 approximates with the 3-minute floor
    return (this.data.days[date] ?? 0) >= 180;
  }
  /** Consecutive stamped days ending today (or yesterday, if today isn't stamped yet). */
  streak(today = localDate()): number {
    let d = this.isStamped(today) ? today : addDays(today, -1), n = 0;
    while (this.isStamped(d)) { n++; d = addDays(d, -1); }
    return n;
  }
  dayNumber(today = localDate()) {
    const first = Object.keys(this.data.days).sort()[0];
    if (!first) return 1;
    const [y1, m1, d1] = first.split('-').map(Number), [y2, m2, d2] = today.split('-').map(Number);
    return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 864e5) + 1;
  }

  setSessionMin(m: number) { this.data.profile.sessionMin = m; this.save(); }

  addRound(r: Omit<Round, 'id' | 'medal' | 'localDate'>, now = new Date()): { round: Round; newRecord: boolean } {
    const game = GAMES.find(g => g.id === r.gameId)!;
    const round: Round = { ...r, id: crypto.randomUUID(), localDate: localDate(now), medal: medalFor(game, r.score) };
    this.data.rounds = [round, ...this.data.rounds].slice(0, 200);
    this.data.days[round.localDate] = (this.data.days[round.localDate] ?? 0) + round.activeS;
    const best = this.data.bests[r.gameId];
    const newRecord = !best || r.score > best.score;
    if (newRecord) this.data.bests[r.gameId] = { score: r.score, medal: round.medal };
    this.save();
    return { round, newRecord };
  }
}

let shared: Store | undefined;
export const store = () => (shared ??= new Store());
