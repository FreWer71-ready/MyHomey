import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pageOn, parseSettings, pickQuick, showPerson } from './settings.ts';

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

test('inställningar: födelsedagar och mobiler valideras', () => {
  const s = parseSettings({
    birthdays: [{ name: 'Ulrika', date: '11-23', year: 1975 }, { name: 'X', date: '2024-11-23' }, { name: 'Molly', date: '04-02', year: 3 }],
    phones: [{ name: 'Molly', topic: 'myhomey-a1b2c3d4e5f6a7b8' }, { name: 'Kort', topic: 'abc' }],
    pingPeople: ['Molly'],
  });
  assert.deepEqual(s.birthdays, [{ name: 'Ulrika', date: '11-23', year: 1975 }, { name: 'Molly', date: '04-02' }]);
  assert.deepEqual(s.phones, [{ name: 'Molly', topic: 'myhomey-a1b2c3d4e5f6a7b8' }]);
  assert.deepEqual(s.pingPeople, ['Molly']);
});

test('inställningar: rumsknappar (högst tre, giltiga) och Spotify', () => {
  const s = parseSettings({
    roomButtons: { 'zon-1': [{ kind: 'scene', scene: 'mys' }, { kind: 'mood', id: 'm1', name: 'Kväll' }, { kind: 'scene', scene: 'disco' }, { kind: 'flow', id: 'f1', name: 'Film', advanced: true }, { kind: 'scene', scene: 'slack' }] },
    spotify: false,
  });
  assert.deepEqual(s.roomButtons?.['zon-1'], [{ kind: 'scene', scene: 'mys' }, { kind: 'mood', id: 'm1', name: 'Kväll' }, { kind: 'flow', id: 'f1', name: 'Film', advanced: true }]);
  assert.equal(s.spotify, false);
});

test('inställningar: avstängda sidor valideras, låsta sidor går inte att stänga av', () => {
  const s = parseSettings({ hiddenPages: ['/energi', '/energi', '/', '/favoriter', '/okänd', 4, '/halsa'] });
  assert.deepEqual(s.hiddenPages, ['/energi', '/halsa']);
  assert.equal(parseSettings({ hiddenPages: ['/'] }).hiddenPages, undefined);
  assert.equal(pageOn(['/energi'], '/energi'), false);
  assert.equal(pageOn(undefined, '/energi'), true);
});

test('inställningar: vatten och fett i kroppen (bodyFill) sparas bara som sant/falskt', () => {
  assert.equal(parseSettings({ bodyFill: false }).bodyFill, false);
  assert.equal(parseSettings({ bodyFill: true }).bodyFill, true);
  assert.equal(parseSettings({ bodyFill: 'nej' }).bodyFill, undefined);
  assert.equal(parseSettings({}).bodyFill, undefined);
});

test('inställningar: ljudnivå (soundMeter) sparas bara som sant/falskt', () => {
  assert.equal(parseSettings({ soundMeter: true }).soundMeter, true);
  assert.equal(parseSettings({ soundMeter: false }).soundMeter, false);
  assert.equal(parseSettings({ soundMeter: 1 }).soundMeter, undefined);
});
