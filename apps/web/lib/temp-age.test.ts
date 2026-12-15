import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tempAge } from './temp-age.ts';

const now = Date.parse('2026-12-15T12:00:00Z');
const ago = (h: number) => new Date(now - h * 3_600_000).toISOString();

test('färskt värde: visas utan markering', () => {
  assert.deepEqual(tempAge(ago(0.5), now), { show: true, dim: false, label: null });
  assert.deepEqual(tempAge(ago(1.9), now), { show: true, dim: false, label: null });
});

test('från 2 h: dämpat med ålder', () => {
  assert.deepEqual(tempAge(ago(2), now), { show: true, dim: true, label: '2 h' });
  assert.deepEqual(tempAge(ago(5.9), now), { show: true, dim: true, label: '5 h' });
});

test('äldre än 6 h: visas inte; exakt 6 h visas', () => {
  assert.equal(tempAge(ago(6), now).show, true);
  assert.equal(tempAge(ago(6.1), now).show, false);
});

test('saknad eller ogiltig tidsstämpel räknas som färsk; framtida tid ger 0 h', () => {
  assert.deepEqual(tempAge(null, now), { show: true, dim: false, label: null });
  assert.deepEqual(tempAge('skräp', now), { show: true, dim: false, label: null });
  assert.equal(tempAge(ago(-1), now).dim, false);
});
