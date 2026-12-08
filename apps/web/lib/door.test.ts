import { test } from 'node:test';
import assert from 'node:assert/strict';
import { doorTimes } from './door.ts';
import type { Pos } from './onboard.ts';

const home = { lat: 59.37, lon: 16.51 }, work = { lat: 59.31, lon: 18.02 }, station = { lat: 59.3686, lon: 16.5077 + 0.02 };
const t0 = Date.parse('2026-12-08T06:00:00+01:00'), m = (min: number) => t0 + min * 60_000;
const p = (min: number, at: { lat: number; lon: number }): Pos => ({ at, ts: m(min), speed: null, src: 'watch' });

test('lämnade hemmet och framme på jobbet', () => {
  const pos = [p(-300, home), p(40, station), p(60, station), p(140, { lat: 59.33, lon: 18.06 }), p(150, work)];
  assert.deepEqual(doorTimes(pos, home, work, m(58)), { from: m(40), to: m(150) });
});

test('felgissat tåg: framme räknas från när man lämnade, inte från tågets ankomst', () => {
  const pos = [p(-300, home), p(10, station), p(70, work), p(200, work)];
  assert.deepEqual(doorTimes(pos, home, work, m(58)), { from: m(10), to: m(70) });
});

test('ingen position vid start, för tidigt lämnad eller aldrig framme ger null', () => {
  assert.equal(doorTimes([p(40, station), p(150, work)], home, work, m(58)), null);
  assert.equal(doorTimes([p(-200, home), p(-100, station), p(150, work)], home, work, m(58)), null);
  assert.equal(doorTimes([p(-10, home), p(40, station), p(300, work)], home, work, m(58)), null);
});
