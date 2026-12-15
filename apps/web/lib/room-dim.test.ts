import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dimLabel, dimTargets, roomDimState, type DimLight } from './room-dim.ts';

const L = (id: string, on: boolean, dim: number | null, canDim = dim != null): DimLight => ({ id, on, dim, canDim });

test('släckt rum: av, nivå 100', () => {
  const s = roomDimState([L('a', false, 40), L('b', false, null)]);
  assert.deepEqual(s, { on: false, level: 100, lit: 0, total: 2 });
  assert.equal(dimLabel(s), 'Av');
});

test('nivån är snittet av tända lampor med dimmer', () => {
  const s = roomDimState([L('a', true, 80), L('b', true, 40), L('c', false, 10), L('d', true, null)]);
  assert.equal(s.level, 60);
  assert.equal(s.lit, 3);
  assert.equal(dimLabel(s), '3/4 · 60 %');
  assert.equal(dimLabel(s, true), '60 %');
});

test('alla tända visar bara procent; nivån hålls inom 1–100', () => {
  assert.equal(dimLabel(roomDimState([L('a', true, 72)])), '72 %');
  assert.equal(roomDimState([L('a', true, 0)]).level, 1);
});

test('tända lampor utan dimmer ger nivå 100', () => {
  assert.equal(roomDimState([L('a', true, null)]).level, 100);
});

test('mål: bara tända lampor med dimmer, eller alla med dimmer efter tändning', () => {
  const lights = [L('a', true, 80), L('b', false, 50), L('c', true, null)];
  assert.deepEqual(dimTargets(lights), ['a']);
  assert.deepEqual(dimTargets(lights, true), ['a', 'b']);
});
