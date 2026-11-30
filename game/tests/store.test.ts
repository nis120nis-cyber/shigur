import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Store, GAMES, medalFor, type Storage } from '../src/data/store.ts';

const mem = (init: string | null = null): Storage & { v: string | null } => {
  const s = { v: init, get: () => s.v, set: (x: string) => { s.v = x; } };
  return s;
};
const round = (activeS: number, score = 100) => ({ gameId: 'canyon', startedAt: '', durationS: activeS, activeS, score });
const at = (ymd: string) => { const [y, m, d] = ymd.split('-').map(Number); return new Date(y, m - 1, d, 8); };

test('fresh store: day 1, 3-minute goal, no streak', () => {
  const s = new Store(mem());
  assert.equal(s.goalS(), 180);
  assert.equal(s.streak('2026-12-01'), 0);
  assert.equal(s.dayNumber('2026-12-01'), 1);
});

test('corrupt or foreign storage falls back to empty data', () => {
  assert.equal(new Store(mem('{nope')).data.rounds.length, 0);
  assert.equal(new Store(mem('{"v":9}')).data.rounds.length, 0);
});

test('rounds add active time to the day and persist', () => {
  const st = mem();
  const s = new Store(st);
  s.addRound(round(100), at('2026-12-01'));
  s.addRound(round(90), at('2026-12-01'));
  assert.equal(s.activeToday('2026-12-01'), 190);
  assert.equal(new Store(st).activeToday('2026-12-01'), 190);
});

test('streak counts consecutive stamped days and survives an unplayed today', () => {
  const s = new Store(mem());
  for (const d of ['2026-11-28', '2026-11-29', '2026-11-30']) s.addRound(round(200), at(d));
  assert.equal(s.streak('2026-11-30'), 3);
  assert.equal(s.streak('2026-12-01'), 3);  // today not played yet: streak still alive
  assert.equal(s.streak('2026-12-02'), 0);  // missed a day
});

test('a day below 3 minutes is not stamped and breaks the streak', () => {
  const s = new Store(mem());
  s.addRound(round(200), at('2026-11-28'));
  s.addRound(round(60), at('2026-11-29'));
  s.addRound(round(200), at('2026-11-30'));
  assert.equal(s.streak('2026-11-30'), 1);
});

test('goal ramps up a minute per stamped day, capped by the session length', () => {
  const s = new Store(mem());
  s.setSessionMin(5);
  for (const d of ['2026-11-28', '2026-11-29', '2026-11-30']) s.addRound(round(200), at(d));
  assert.equal(s.goalS(), 300);
  s.setSessionMin(10);
  assert.equal(s.goalS(), 360);
});

test('medals and new records', () => {
  const g = GAMES[0];
  assert.equal(medalFor(g, 10), 'none');
  assert.equal(medalFor(g, 300), 'bronze');
  assert.equal(medalFor(g, 900), 'silver');
  assert.equal(medalFor(g, 2000), 'gold');
  const s = new Store(mem());
  assert.equal(s.addRound(round(30, 500)).newRecord, true);
  assert.equal(s.addRound(round(30, 400)).newRecord, false);
  assert.equal(s.data.bests.canyon.score, 500);
});
