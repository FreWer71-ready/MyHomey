import { test } from 'node:test';
import assert from 'node:assert/strict';
import { wineGroups, wineLine, wineLink } from './wine.ts';

test('vinlistan: grupper i ordning, antal och rad', () => {
  const b = (id: string, color: string, name: string, year: number | null, q = 1) => ({ id, color, name, year, q, producer: 'P', grapes: ['Syrah'] });
  const g = wineGroups([b('1', 'white', 'Chablis', 2022), b('2', 'red', 'Barolo', 2019, 2), b('3', 'red', 'Amarone', 2020), b('4', 'okänd', 'X', null)]);
  assert.deepEqual(g.map((x) => [x.label, x.count]), [['Röda', 3], ['Vita', 1], ['Övriga', 1]]);
  assert.deepEqual(g[0].items.map((x) => x.name), ['Amarone', 'Barolo']);
  assert.equal(wineLine(b('5', 'red', 'Y', 2019)), '2019 · Syrah · P');
  assert.equal(wineLine({ id: '6', color: 'red', name: 'Z', year: null, q: 1, producer: null, grapes: null }), '');
  assert.equal(wineLink('a b'), 'https://wine.trand.se/bottle/a%20b');
});
