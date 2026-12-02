import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildLocate, shortName, streetTown, whereText, type LocCap } from './locate.ts';

const c = (device_id: string, capability_id: string, v: number | boolean | string): LocCap => ({
  device_id, capability_id, last_updated: '2026-11-15T18:00:00Z',
  value_num: typeof v === 'number' ? v : null, value_bool: typeof v === 'boolean' ? v : null, value_text: typeof v === 'string' ? v : null,
});

test('namn på Hitta-prylar', () => {
  assert.equal(shortName('Apple Watch Series 11 - Apple Watch för Fredrik'), 'Apple Watch för Fredrik');
  assert.equal(shortName('AirPods Pro (3rd generation) - Fredrik’s AirPods'), "Fredrik's AirPods");
});

test('Life360 och Hitta tolkas', () => {
  const { members, items } = buildLocate(
    [
      { id: 'u', name: 'Ulrika Svensson', driver_id: 'homey:app:com.lrvdlinden.life360:member' },
      { id: 'f', name: 'Fredrik W', driver_id: 'homey:app:com.lrvdlinden.life360:member' },
      { id: 'w', name: 'X - Klocka', driver_id: 'homey:app:com.apple.findmy:apple-device' },
      { id: 'a', name: 'X - Lurar', driver_id: 'homey:app:com.apple.findmy:apple-device' },
    ],
    [
      c('u', 'life360_place', 'Hem'), c('u', 'measure_battery', 73),
      c('f', 'life360_place', ''), c('f', 'life360_address', 'Kungsgatan 1, Stockholm'), c('f', 'life360_driving', true), c('f', 'life360_speed', 82.4),
      c('w', 'alarm_is_home', true), c('w', 'measure_battery', 3), c('w', 'alarm_battery', true), c('w', 'send_sound', false),
      c('a', 'alarm_is_home', false), c('a', 'measure_distance', 16.05),
    ],
  );
  assert.deepEqual(members.map((m) => [m.first, m.home]), [['Fredrik', false], ['Ulrika', true]]);
  assert.equal(whereText(members[0]), 'kör 82 km/h');
  assert.equal(whereText(members[1]), null);
  assert.deepEqual(items.map((i) => [i.name, i.lowBattery, i.canSound]), [['Klocka', true, true], ['Lurar', false, false]]);
  assert.equal(items[1].km, 16.05);
});

test('hemma = nära dashboardens hem, inte särbons "Hem" i Life360', () => {
  const dev = [{ id: 'u', name: 'Ulrika S', driver_id: 'homey:app:com.lrvdlinden.life360:member' }];
  const cap = (capability_id: string, v: number | string) => ({ device_id: 'u', capability_id, last_updated: '2026-11-19T10:00:00Z',
    value_num: typeof v === 'number' ? v : null, value_bool: null, value_text: typeof v === 'string' ? v : null });
  const caps = [cap('life360_place', 'Hem'), cap('life360_latitude', 59.6), cap('life360_longitude', 16.55)];
  assert.equal(buildLocate(dev, caps, { lat: 59.37, lon: 16.51 }).members[0].home, false);
  assert.equal(buildLocate(dev, caps, { lat: 59.6005, lon: 16.5502 }).members[0].home, true);
  assert.equal(buildLocate(dev, caps).members[0].home, true);
});

test('gata, ort', () => {
  assert.equal(streetTown('Fredsborgsgatan 24, 117 43 Stockholm, Sverige'), 'Fredsborgsgatan 24, Stockholm');
  assert.equal(streetTown('Faktorigatan, Eskilstuna'), 'Faktorigatan, Eskilstuna');
  assert.equal(streetTown('Kungsgatan 3'), 'Kungsgatan 3');
  assert.equal(streetTown(null), null);
  assert.equal(streetTown('Øresundsmotorvejen, Tårnby Kommune'), 'Øresundsmotorvejen, Tårnby');
  assert.equal(streetTown('Faktorigatan 1, Eskilstuna kommun, Södermanlands län, Sverige'), 'Faktorigatan 1, Eskilstuna');
  assert.equal(streetTown('Drottninggatan 5, Stockholms kommun'), 'Drottninggatan 5, Stockholm');
  assert.equal(streetTown('Stora torget, Västerås kommun'), 'Stora torget, Västerås');
});

test('Life360: positionen räknas som färsk när Life360 bekräftat den, även utan förflyttning', () => {
  const at = (cap: string, v: number | string, t: string): LocCap => ({ ...c('f', cap, v), last_updated: t });
  const { members } = buildLocate(
    [{ id: 'f', name: 'Fredrik W', driver_id: 'homey:app:com.lrvdlinden.life360:member' }],
    [at('life360_latitude', 59.37, '2026-12-02T16:00:00Z'), at('life360_longitude', 16.51, '2026-12-02T16:00:00Z'), at('life360_last_update', 'x', '2026-12-02T21:43:00Z'), at('measure_battery', 50, '2026-12-02T21:50:00Z')],
  );
  assert.equal(members[0].posUpdated, '2026-12-02T21:43:00Z'); // inte batteriets tid, inte positionsändringens
});
