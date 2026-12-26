import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dbMean, slotHours, soundSlots } from './sound.ts';

test('ljud: energimedel väger tunga värden mer än vanligt medel', () => {
  assert.equal(Math.round(dbMean([40, 40])), 40);
  assert.ok(dbMean([40, 70]) > 55);
  assert.equal(dbMean([]), 0);
});

test('ljud: lägsta och högsta per timme, tomma timmar utan värde', () => {
  const rows = [
    { at: '2026-12-20T10:07:00Z', avg_db: 40, max_db: 55 },
    { at: '2026-12-20T10:12:00Z', avg_db: 46, max_db: 70 },
    { at: '2026-12-20T08:01:00Z', avg_db: 30, max_db: 35 },
  ];
  const s = soundSlots(rows, 1, Date.parse('2026-12-20T08:00:00Z'), Date.parse('2026-12-20T10:30:00Z'));
  assert.deepEqual(s.map((x) => [x.low, x.high]), [[30, 35], [null, null], [40, 70]]);
});

test('ljud: dygnsstaplar följer svensk tid', () => {
  const rows = [
    { at: '2026-12-20T22:30:00Z', avg_db: 40, max_db: 50 }, // 23:30 den 20:e
    { at: '2026-12-20T23:30:00Z', avg_db: 50, max_db: 60 }, // 00:30 den 21:a
  ];
  const s = soundSlots(rows, 24, Date.parse('2026-12-20T12:00:00Z'), Date.parse('2026-12-21T12:00:00Z'));
  assert.deepEqual(s.map((x) => x.high), [50, 60]);
  assert.deepEqual([24, 168, 720].map(slotHours), [1, 6, 24]);
});
