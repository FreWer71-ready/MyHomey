import { test } from 'node:test';
import assert from 'node:assert/strict';
import { filterRooms, modeCounts, type RoomMeta } from './room-filter.ts';

const rooms: RoomMeta[] = [
  { id: 'a', name: 'Kök', lit: 2, total: 3 },
  { id: 'b', name: 'Sovrum', lit: 0, total: 2 },
  { id: 'c', name: 'Hall', lit: 1, total: 1 },
  { id: 'd', name: 'Garage', lit: 0, total: 0 },
];

test('alla: ordningen behålls', () => {
  assert.deepEqual(filterRooms(rooms, {}), ['a', 'b', 'c', 'd']);
});

test('tända och släckta (rum utan lampor räknas inte som släckta)', () => {
  assert.deepEqual(filterRooms(rooms, { mode: 'tanda' }), ['a', 'c']);
  assert.deepEqual(filterRooms(rooms, { mode: 'slackta' }), ['b']);
});

test('sök på namn, utan hänsyn till versaler', () => {
  assert.deepEqual(filterRooms(rooms, { query: ' KÖ ' }), ['a']);
  assert.deepEqual(filterRooms(rooms, { query: 'zzz' }), []);
});

test('tända först behåller ordningen inom grupperna', () => {
  assert.deepEqual(filterRooms(rooms, { litFirst: true }), ['a', 'c', 'b', 'd']);
});

test('sök och läge kombineras', () => {
  assert.deepEqual(filterRooms(rooms, { query: 'k', mode: 'tanda' }), ['a']);
});

test('antal per läge', () => {
  assert.deepEqual(modeCounts(rooms), { alla: 4, tanda: 2, slackta: 1 });
});
