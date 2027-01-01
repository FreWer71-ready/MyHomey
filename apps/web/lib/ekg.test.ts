import test from 'node:test';
import assert from 'node:assert/strict';
import { headDay, heldAt, EKG_PAD, EKG_W, ekgPath, ekgRange, ekgT, ekgX, valueAt } from './ekg.ts';

const D = 86_400_000;
const a = [{ t: 0, v: 10 }, { t: 2 * D, v: 20 }, { t: 4 * D, v: 15 }];

test('ekgRange: gemensamt intervall, null utan spann', () => {
  assert.deepEqual(ekgRange([a, [{ t: -D, v: 1 }]]), { t0: -D, t1: 4 * D });
  assert.equal(ekgRange([[{ t: 5, v: 1 }]]), null);
});
test('ekgX/ekgT är varandras invers och håller marginalen', () => {
  const r = { t0: 0, t1: 4 * D };
  assert.equal(ekgX(0, r), EKG_PAD);
  assert.equal(ekgX(4 * D, r), EKG_W - EKG_PAD);
  assert.equal(ekgT(ekgX(2 * D, r), r), 2 * D);
  assert.equal(ekgT(-50, r), 0);
});
test('ekgPath: eget min/max, platt mått mitt i', () => {
  const r = { t0: 0, t1: 4 * D };
  assert.match(ekgPath(a, r, 200, 10), /^M36\.0 190\.0L500\.0 10\.0L964.0 100.0$/);
  assert.match(ekgPath([{ t: 0, v: 5 }, { t: 4 * D, v: 5 }], r, 200, 10), /100\.0/);
  assert.equal(ekgPath([], r, 200, 10), '');
});
test('valueAt: närmaste värde, saknas om för långt bort', () => {
  assert.equal(valueAt(a, 2.2 * D), 20);
  assert.equal(valueAt(a, 3 * D), 20);
  assert.equal(valueAt([{ t: 0, v: 1 }], 9 * D), null);
});

import { beatSec, ecgPath, norm, smoothPath, toggleLane } from './ekg.ts';

test('norm: eget min/max, platt mått i mitten', () => {
  const n = norm(a);
  assert.equal(n(10), 0); assert.equal(n(20), 1); assert.equal(n(15), 0.5);
  assert.equal(norm([{ t: 0, v: 3 }, { t: 1, v: 3 }])(3), 0.5);
});

test('smoothPath: börjar i första punkten och slutar i sista', () => {
  const r = ekgRange([a])!;
  const d = smoothPath(a, r, 100, 10);
  assert.match(d, new RegExp(`^M${ekgX(0, r).toFixed(1)} 90\\.0C`));
  assert.ok(d.endsWith(`${ekgX(4 * D, r).toFixed(1)} 10.0`) === false); // sista punkten (15) ligger mitt i
  assert.ok(d.endsWith(`${ekgX(4 * D, r).toFixed(1)} 50.0`));
  assert.equal(smoothPath([], r, 100, 10), '');
});

test('ecgPath: ett slag per värde, högsta värdet ger högsta R-toppen, baslinjen gemensam', () => {
  const r = ekgRange([a])!;
  const { d, base, peaks } = ecgPath(a, r, 100);
  assert.equal(base, 70);
  assert.equal(peaks.length, 3);
  assert.ok(peaks[1] < peaks[2] && peaks[2] < peaks[0]); // 20 högst, sedan 15, sist 10 (lägst = minst 20 % höjd)
  assert.ok(Math.abs(peaks[0] - (70 - 62 * 0.2)) < 1e-9);
  assert.ok(d.startsWith(`M${(EKG_PAD / 2).toFixed(1)} 70.0`) && d.endsWith(`L${(EKG_W - EKG_PAD / 2).toFixed(1)} 70.0`));
  assert.equal((d.match(/Q/g) ?? []).length, 6); // P- och T-våg per slag
});

test('beatSec och toggleLane', () => {
  assert.equal(beatSec(60), 1); assert.equal(beatSec(null), 1); assert.equal(beatSec(300), 60 / 180); assert.equal(beatSec(10), 60 / 35);
  assert.deepEqual(toggleLane(['a', 'b'], 'c', 3), ['a', 'b', 'c']);
  assert.deepEqual(toggleLane(['a', 'b', 'c'], 'd', 3), ['b', 'c', 'd']);
  assert.deepEqual(toggleLane(['a', 'b', 'c', 'd'], 'e'), ['a', 'b', 'c', 'd', 'e']); // fem får plats
  assert.deepEqual(toggleLane(['a', 'b'], 'a'), ['b']);
  assert.deepEqual(toggleLane(['a'], 'a'), ['a']);
});

test('headDay och heldAt: värdet följer skrivhuvudet och hålls kvar tills nästa mätning', () => {
  const day = 86_400_000, r = { t0: 0, t1: 10 * day };
  const at = (d: number) => ekgX(d * day, r) / EKG_W;
  assert.equal(headDay(0, r), 0);
  assert.equal(headDay(at(3), r), 3 * day);
  assert.equal(headDay(at(3.8), r), 3 * day);
  assert.equal(headDay(1, r), 10 * day);
  const pts = [{ t: day, v: 60 }, { t: 2 * day, v: 55 }, { t: 6 * day, v: 70 }];
  assert.equal(heldAt(pts, 0), null);
  assert.deepEqual(heldAt(pts, 2 * day), { v: 55, old: false });
  assert.deepEqual(heldAt(pts, 5 * day), { v: 55, old: true });
  assert.deepEqual(heldAt(pts, 10 * day), { v: 70, old: true });
});
