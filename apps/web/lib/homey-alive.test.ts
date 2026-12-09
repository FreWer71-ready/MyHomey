import { test } from 'node:test';
import assert from 'node:assert/strict';
import { homeySilence, silentFor } from './homey-alive.ts';

test('homeySilence: tyst i 30 min eller mer', () => {
  const now = Date.parse('2026-12-09T10:00:00Z');
  assert.equal(homeySilence(null, now), null);
  assert.equal(homeySilence(now - 29 * 60_000, now), null);
  assert.deepEqual(homeySilence(now - 45 * 60_000, now), { since: now - 45 * 60_000, min: 45 });
  assert.deepEqual([silentFor(45), silentFor(15 * 60), silentFor(50 * 60)], ['45 min', '15 h', '2 dygn']);
});
