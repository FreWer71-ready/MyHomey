import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FAST_MS, SLOW_MS, isLive, refreshDelay, refreshOnArrival } from './live.ts';

test('tysta värden hämtar inte om sidan, mätvärden sällan, lampor och dörrar snabbt', () => {
  for (const c of ['life360_last_update', 'rssi', 'button.migrate_v3', 'nh_measure_weight', 'musicMode.light', 'speaker_next']) assert.equal(refreshDelay(c), null, c);
  for (const c of ['measure_temperature', 'measure_power.homey', 'meter_power', 'light_hue']) assert.equal(refreshDelay(c), SLOW_MS, c);
  for (const c of ['onoff', 'dim', 'alarm_contact', 'alarm_motion', 'presence', 'life360_address']) assert.equal(refreshDelay(c), FAST_MS, c);
});

test('livesidor', () => {
  for (const p of ['/', '/favoriter', '/larm', '/rum/abc']) assert.ok(isLive(p), p);
  for (const p of ['/vader', '/kalender', '/historik', '/halsa', '/pendling', '/installningar']) assert.ok(!isLive(p), p);
});

test('omhämtning vid ankomst: bara när sidan i minnet är inaktuell', () => {
  const t = 1_000_000;
  assert.equal(refreshOnArrival('/favoriter', null, t, t), false); // hämtas ändå
  assert.equal(refreshOnArrival('/favoriter', t - 50_000, t - 70_000, t), false); // inget har ändrats
  assert.equal(refreshOnArrival('/', t - 90_000, 0, t), true); // mätvärdena är över en minut gamla
  assert.equal(refreshOnArrival('/favoriter', t - 60_000, t - 5_000, t), true); // en lampa har tänts
  assert.equal(refreshOnArrival('/vader', t - 60_000, t - 5_000, t), false);
  assert.equal(refreshOnArrival('/pendling', t - 60_000, 0, t), true); // klockslag
  assert.equal(refreshOnArrival('/pendling', t - 10_000, 0, t), false);
  assert.equal(refreshOnArrival('/', t - 200_000, t, t), false); // utgången ur minnet, hämtas ändå
});
