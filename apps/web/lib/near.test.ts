import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Train } from './commute.ts';
import { nearDepartures } from './near.ts';

const now = Date.parse('2026-12-08T07:30:00+01:00');
const m = (min: number) => now + min * 60_000;
const tr = (ident: string, dep: number, arr: number | null, extra: Partial<Train> = {}): Train =>
  ({ id: ident, ident, dep, est: null, delay: 0, canceled: false, track: null, dest: 'Stockholm C', arr, notes: [], product: 'Tåg', ...extra });

test('tidigare tåg som fortfarande är på väg kommer med', () => {
  const r = nearDepartures([[tr('A', m(-40), m(15)), tr('B', m(-10), m(45))], [tr('C', m(10), m(70)), tr('D', m(40), m(100))]], now);
  assert.deepEqual(r.map((t) => t.ident), ['A', 'B', 'C']);
});

test('framme, för gammalt, inställt och dubbletter tas bort', () => {
  const r = nearDepartures([[tr('A', m(-70), m(-5)), tr('E', m(-100), m(30)), tr('X', m(-5), m(50), { canceled: true }), tr('B', m(-10), m(45))], [tr('B', m(-10), m(45))]], now);
  assert.deepEqual(r.map((t) => t.ident), ['B']);
});

test('försening räknas in i ankomsten; utan ankomsttid högst 20 min bakåt', () => {
  const r = nearDepartures([[tr('A', m(-60), m(-3), { delay: 5 }), tr('N', m(-15), null), tr('O', m(-25), null)]], now);
  assert.deepEqual(r.map((t) => t.ident), ['A', 'N']);
});
