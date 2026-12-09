import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matchRide, rideFrom, ridesBetween } from './ride.ts';
import type { Pos } from './onboard.ts';

const cst = { lat: 59.330136, lon: 18.058151 }, et = { lat: 59.369482, lon: 16.505193 };
const t0 = Date.parse('2026-12-08T15:00:00+01:00'), m = (min: number) => t0 + min * 60_000;
const p = (min: number, lat: number, lon: number): Pos => ({ at: { lat, lon }, ts: m(min), speed: null, src: 'watch' });
// 8 dec: vid Stockholm C 15:40–15:58, iväg 15:59, framme Eskilstuna C 16:55.
const pos = [p(27, 59.311, 18.024), p(40, 59.332, 18.062), p(47, 59.330, 18.057), p(58, 59.328, 18.060), p(59, 59.309, 18.042),
  p(61, 59.281, 18.015), p(110, 59.352, 16.538), p(115, 59.370, 16.506), p(129, 59.376, 16.5096)];

test('resan ur positionerna: avfärd och framme', () => {
  assert.deepEqual(rideFrom(pos, cst, et), { lastNear: m(58), firstAway: m(59), arrivedAt: m(115) });
});

test('rätt tåg: avgång vid avfärden och ankomst som stämmer, inte de gissade senare tågen', () => {
  const r = rideFrom(pos, cst, et)!;
  const t = (ident: string, dep: number, arr: number) => ({ ident, dep: m(dep), actual: m(dep), arr: m(arr) });
  assert.equal(matchRide(r, [t('A', 28, 98), t('B', 57, 115), t('10923', 88, 159), t('955', 111, 176)])?.ident, 'B');
  assert.equal(matchRide(r, [t('C', 57, 140)]), null); // ankomsten stämmer inte
});

test('ingen avfärd: står kvar vid stationen eller rör sig åt fel håll', () => {
  assert.equal(rideFrom([p(0, 59.330, 18.058), p(10, 59.331, 18.059)], cst, et), null);
  assert.equal(rideFrom([p(0, 59.330, 18.058), p(10, 59.40, 18.10)], cst, et), null);
});

test('ridesBetween: morgon och kväll samma dag, bara resorna åt rätt håll', () => {
  // Morgon Eskilstuna C → Stockholm C (06:55–07:52), kväll tillbaka (pos ovan).
  const morning = [p(-500, 59.370, 16.506), p(-488, 59.36, 16.55), p(-430, 59.330, 18.058)];
  const all = [...morning, ...pos];
  assert.deepEqual(ridesBetween(all, cst, et), [{ lastNear: m(58), firstAway: m(59), arrivedAt: m(115) }]);
  assert.deepEqual(ridesBetween(all, et, cst), [{ lastNear: m(-500), firstAway: m(-488), arrivedAt: m(-430) }]);
});
