import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseSettings, pickQuick, showPerson } from './settings.ts';

test('inställningar: bara giltiga fält, snabbval i vald ordning, närvaro på förnamn', () => {
  const s = parseSettings({ quick: ['Städ', 'Städ', ' Släck alla lampor ', 3], nameDays: false, colors: 'lila', fixedPriceOre: 171.6, greetName: '  Fredrik ', okänd: 1 });
  assert.deepEqual(s, { quick: ['Städ', 'Släck alla lampor'], nameDays: false, fixedPriceOre: 172, greetName: 'Fredrik' });
  assert.deepEqual(parseSettings(null), {});
  const all = [{ name: 'Släck alla lampor' }, { name: 'Städ' }, { name: 'Jul' }];
  assert.deepEqual(pickQuick(all, ['städ', 'Borttagen', 'Släck alla lampor'])?.map((a) => a.name), ['Städ', 'Släck alla lampor']);
  assert.equal(pickQuick(all, []), null);
  assert.equal(showPerson('Molly Svensson', ['molly']), true);
  assert.equal(showPerson('Wilmer', ['molly']), false);
  assert.equal(showPerson('Wilmer', undefined), true);
});
