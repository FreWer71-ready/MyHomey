import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bucketSound, dbMean } from './sound.ts';

test('ljud: energimedel väger tunga värden mer än vanligt medel', () => {
  assert.equal(Math.round(dbMean([40, 40])), 40);
  assert.ok(dbMean([40, 70]) > 55);
  assert.equal(dbMean([]), 0);
});

test('ljud: buntar per fack med medel och högsta, sorterat', () => {
  const rows = [
    { at: '2026-12-20T10:07:00Z', avg_db: 40, max_db: 55 },
    { at: '2026-12-20T10:12:00Z', avg_db: 40, max_db: 70 },
    { at: '2026-12-20T09:01:00Z', avg_db: 30, max_db: 35 },
  ];
  const b = bucketSound(rows, 3600);
  assert.equal(b.length, 2);
  assert.ok(b[0][0] < b[1][0]);
  assert.deepEqual([b[1][1], b[1][2]], [40, 70]);
});
