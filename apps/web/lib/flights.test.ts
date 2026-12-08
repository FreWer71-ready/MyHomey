import { test } from 'node:test';
import assert from 'node:assert/strict';
import { detectFlights, eu261, flightStats, mergeFlight, parseFlightEvent, sameFlight, swedaviaLookup, type Flight } from './flights.ts';
import type { Pos } from './onboard.ts';

const T = Date.parse('2026-12-01T08:00:00Z'), H = 3600_000;
const p = (lat: number, lon: number, h: number, src: Pos['src'] = 'watch'): Pos => ({ at: { lat, lon }, ts: T + h * H, speed: null, src });

test('detectFlights: Arlanda → Málaga', () => {
  const f = detectFlights([p(59.36, 16.5, -3), p(59.65, 17.92, 0), p(36.68, -4.5, 4.5), p(36.7, -4.45, 5)]);
  assert.equal(f.length, 1);
  assert.equal(f[0].from, 'ARN'); assert.equal(f[0].to, 'AGP');
  assert.ok(f[0].km > 2500 && f[0].km < 3200);
  assert.equal(f[0].dep, T);
});

test('detectFlights: tåg och bil räknas inte, enstaka felvärde ignoreras', () => {
  // Eskilstuna → Stockholm på en timme (100 km/h), och en lös punkt i Spanien som hoppar tillbaka.
  assert.equal(detectFlights([p(59.37, 16.5, 0), p(59.33, 18.06, 1)]).length, 0);
  assert.equal(detectFlights([p(59.37, 16.5, 0), p(36.7, -4.45, 0.2), p(59.37, 16.5, 0.4)]).length, 0);
});

test('detectFlights: samma flyg från två källor blir ett', () => {
  const f = detectFlights([p(59.65, 17.92, 0), p(55.62, 12.65, 1.5), p(59.65, 17.92, 0.1, 'life360'), p(55.62, 12.65, 1.4, 'life360')]);
  assert.equal(f.length, 1);
  assert.equal(f[0].to, 'CPH');
});

test('parseFlightEvent: Googles bokningar och kodpar', () => {
  const a = parseFlightEvent({ title: 'Flyg till Köpenhamn (SK 1417)', location: 'Stockholm ARN', start: T, end: T + 75 * 60_000 })!;
  assert.deepEqual([a.no, a.from, a.to], ['SK1417', 'ARN', 'CPH']);
  const b = parseFlightEvent({ title: 'Flight to Málaga (DY 1802)', location: 'Arlanda', start: T, end: T + 4 * H })!;
  assert.deepEqual([b.no, b.from, b.to], ['DY1802', 'ARN', 'AGP']);
  const c = parseFlightEvent({ title: 'ARN–LHR BA777', location: null, start: T, end: null })!;
  assert.deepEqual([c.no, c.from, c.to, c.arr], ['BA777', 'ARN', 'LHR', T + 2 * H]);
  assert.equal(parseFlightEvent({ title: 'Möte med SK 1417-gruppen', location: 'Kontoret', start: T, end: T + H }), null);
  assert.equal(parseFlightEvent({ title: 'Flyg till Köpenhamn', location: null, start: null, end: null }), null);
});

test('sameFlight och mergeFlight: kalendern går före positionen', () => {
  const pos = { no: null, dep: T, arr: T + 2 * H, from: 'ARN', to: 'CPH', km: 520, source: 'position' as const };
  const cal = { no: 'SK1417', dep: T + 20 * 60_000, arr: T + 95 * 60_000, from: null, to: 'CPH', km: 0, source: 'calendar' as const };
  assert.ok(sameFlight(pos, cal));
  assert.ok(!sameFlight(pos, { ...cal, to: 'OSL' }));
  assert.deepEqual(mergeFlight(pos, cal), { no: 'SK1417', dep: cal.dep, arr: cal.arr, from: 'ARN', to: 'CPH', km: 520, source: 'calendar' });
  assert.deepEqual(mergeFlight(cal, pos), { from: 'ARN', km: 520 });
  assert.equal(mergeFlight(pos, pos), null);
});

test('eu261: belopp efter sträcka', () => {
  const f = { km: 520, delay: 200, canceled: false, from: 'ARN', to: 'CPH' };
  assert.equal(eu261(f), 250);
  assert.equal(eu261({ ...f, delay: 170 }), null);
  assert.equal(eu261({ ...f, km: 2900, to: 'AGP' }), 400);
  assert.equal(eu261({ ...f, km: 4900, to: 'DXB' }), 600);
  assert.equal(eu261({ ...f, from: 'DXB', to: 'BKK' }), null);
  assert.equal(eu261({ ...f, delay: null, canceled: true }), 250);
});

test('flightStats och swedaviaLookup', () => {
  const base: Flight = { id: '1', no: 'SK1417', dep: T, arr: T + 75 * 60_000, from: 'ARN', to: 'CPH', km: 520, source: 'calendar', delay: 20, canceled: false, settled: true };
  const s = flightStats([base, { ...base, id: '2', from: 'CPH', to: 'ARN', delay: 200 }]);
  assert.deepEqual([s.flights, s.km, s.airMin, s.late, s.known, s.eu261, s.countries, s.airports], [2, 1040, 150, 2, 2, 250, 2, 2]);
  assert.deepEqual(swedaviaLookup(base), { airport: 'ARN', kind: 'departures' });
  assert.deepEqual(swedaviaLookup({ ...base, from: 'CPH', to: 'ARN' }), { airport: 'ARN', kind: 'arrivals' });
  assert.equal(swedaviaLookup({ ...base, no: null }), null);
});
