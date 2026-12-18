import test from 'node:test';
import assert from 'node:assert/strict';
import { EKG_PAD, EKG_W, ekgPath, ekgRange, ekgT, ekgX, valueAt } from './ekg.ts';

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
