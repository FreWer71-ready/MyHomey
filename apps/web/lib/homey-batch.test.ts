import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BATCH, plan, pool, type Item } from './homey-batch.ts';

const light = (id: string, on = 'false'): Item => ({ tag: { device: id, on }, log: {} });

test('homey: utan batch blir det ett anrop per kommando', () => {
  const u = plan([light('a'), light('b')], false);
  assert.equal(u.length, 2);
});

test('homey: batch slår ihop lampor med samma värden, högst BATCH per anrop', () => {
  const items = Array.from({ length: 25 }, (_, i) => light(`d${i}`));
  const u = plan(items, true);
  assert.equal(u.length, Math.ceil(25 / BATCH));
  assert.equal(u[0].tag.devices.split(',').length, BATCH);
  assert.equal(u[0].tag.on, 'false');
  assert.equal(u.reduce((n, x) => n + x.idx.length, 0), 25);
});

test('homey: batch skiljer på olika värden och rör inte scener/fjärrkontroll', () => {
  const items: Item[] = [light('a', 'true'), light('b', 'false'), light('c', 'false'), { tag: { zone: 'z', scene: 'slack' }, log: {} }, { tag: { device: 'tv', cap: 'onoff', value: 'true' }, log: {} }];
  const u = plan(items, true);
  assert.equal(u.length, 4);
  assert.ok(u.some((x) => x.tag.devices === 'b,c'));
  assert.ok(u.some((x) => x.tag.device === 'a')); // ensam lampa skickas som vanligt
});

test('homey: pool håller sig till högst conc samtidiga och behåller ordningen', async () => {
  let cur = 0, max = 0;
  const r = await pool([1, 2, 3, 4, 5, 6, 7], 3, 0, async (x) => { cur++; max = Math.max(max, cur); await new Promise((s) => setTimeout(s, 5)); cur--; return x * 2; });
  assert.deepEqual(r, [2, 4, 6, 8, 10, 12, 14]);
  assert.ok(max <= 3);
});
