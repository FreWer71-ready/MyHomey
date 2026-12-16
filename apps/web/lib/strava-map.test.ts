import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mapStrava, syncDue } from './strava-map.ts';

test('mapStrava: pass med distans, puls och höjd', () => {
  const r = mapStrava([
    { id: 987654321, name: ' Morgonrunda ', sport_type: 'Run', type: 'Run', start_date: '2026-12-15T05:00:00Z', moving_time: 3010, elapsed_time: 3100,
      distance: 10234.5, total_elevation_gain: 62, average_heartrate: 151.2, max_heartrate: 174 },
  ]);
  assert.deepEqual(r, [{
    source: 'strava', external_id: '987654321', sport: 'Run', name: 'Morgonrunda', started_at: '2026-12-15T05:00:00.000Z',
    duration_s: 3010, distance_m: 10234.5, elevation_m: 62, avg_hr: 151.2, max_hr: 174, calories: null,
  }]);
});

test('mapStrava: reserver och hopp över trasiga poster', () => {
  const r = mapStrava([
    { id: 1, type: 'Ride', start_date: '2026-12-14T10:00:00Z', elapsed_time: 600, distance: 0 },
    { id: 2, start_date: 'inte ett datum' },
    { start_date: '2026-12-14T10:00:00Z' },
    'skräp', null,
  ]);
  assert.equal(r.length, 1);
  assert.deepEqual([r[0].sport, r[0].duration_s, r[0].distance_m, r[0].name], ['Ride', 600, null, null]);
});

test('mapStrava: tom eller fel indata', () => {
  assert.deepEqual(mapStrava(undefined), []);
  assert.deepEqual(mapStrava({ message: 'Rate Limit Exceeded' }), []);
});

test('syncDue: efter 20 min eller aldrig', () => {
  const now = Date.parse('2026-12-16T12:00:00Z');
  assert.equal(syncDue(null, now), true);
  assert.equal(syncDue('2026-12-16T11:45:00Z', now), false);
  assert.equal(syncDue('2026-12-16T11:40:00Z', now), true);
  assert.equal(syncDue('skräp', now), true);
});
