import { test } from 'node:test';
import assert from 'node:assert/strict';
import { arcPoint, dedupeWorkouts, gaugeFraction, fmtDelta, isoWeek, fmtDuration, fmtPace, movingAvg, parseRange, sportName, spark, sv, trend, weekStart, weekly, type Pt, type Workout } from './health.ts';

const D = 86_400_000;
const t0 = Date.parse('2026-12-01T12:00:00Z');
const pts = (...vs: number[]): Pt[] => vs.map((v, i) => ({ t: t0 + i * D, v }));

test('parseRange: giltiga perioder, annars 30', () => {
  assert.equal(parseRange('7'), 7);
  assert.equal(parseRange('365'), 365);
  assert.equal(parseRange('x'), 30);
  assert.equal(parseRange(undefined), 30);
});

test('trend: från första till sista, med känslighet', () => {
  assert.deepEqual(trend(pts(86, 85.5, 84.8)), { from: 86, to: 84.8, delta: 84.8 - 86, dir: 'down' });
  assert.equal(trend(pts(80, 80.2), 0.5)?.dir, 'flat');
  assert.equal(trend(pts(80)), null);
});

test('trend sorterar i tidsordning och hoppar över ogiltiga värden', () => {
  const p: Pt[] = [{ t: t0 + D, v: 3 }, { t: t0, v: 1 }, { t: t0 + 2 * D, v: NaN }];
  assert.equal(trend(p)?.delta, 2);
});

test('movingAvg: medel över fönstret bakåt', () => {
  const m = movingAvg(pts(10, 20, 30), 2);
  assert.deepEqual(m.map((p) => p.v), [10, 15, 25]);
});

test('spark: bana, minsta och största värde, rak linje vid lika värden', () => {
  const s = spark(pts(1, 3, 2), 100, 50, 0)!;
  assert.equal(s.min, 1);
  assert.equal(s.max, 3);
  assert.match(s.line, /^M0 50 L50 0 L100 25$/);
  assert.match(s.area, / L100 50 L0 50 Z$/);
  assert.match(spark(pts(5, 5), 100, 50, 0)!.line, /^M0 25 L100 25$/);
  assert.equal(spark(pts(1), 100, 50), null);
});

test('formatering: komma, tecken och minustecken', () => {
  assert.equal(sv(85.66, 1), '85,7');
  assert.equal(fmtDelta(-1.234, 1, 'kg'), '−1,2 kg');
  assert.equal(fmtDelta(0.4, 1, '%'), '+0,4 %');
  assert.equal(fmtDelta(0.02, 1, 'kg'), '±0 kg');
  assert.equal(fmtDelta(-3846, 0), '−3\u00A0846');
});

test('tid och tempo', () => {
  assert.equal(fmtDuration(2520), '42 min');
  assert.equal(fmtDuration(5000), '1:23');
  assert.equal(fmtPace(10000, 3120), '5:12');
  assert.equal(fmtPace(0, 100), null);
  assert.equal(fmtPace(1000, 359.7), '6:00');
});

test('veckostart är måndag i svensk tid', () => {
  assert.equal(weekStart(Date.parse('2026-12-16T10:00:00Z')), '2026-12-14'); // onsdag
  assert.equal(weekStart(Date.parse('2026-12-13T23:30:00Z')), '2026-12-14'); // söndag kväll UTC = måndag 00:30 svensk tid
  assert.equal(weekStart(Date.parse('2026-12-13T22:30:00Z')), '2026-12-07'); // fortfarande söndag 23:30 svensk tid
  assert.equal(weekStart(Date.parse('2026-12-14T00:10:00Z')), '2026-12-14');
});

const W = (startedAt: string, km: number, s: number): Workout => ({ id: startedAt, source: 'strava', sport: 'Run', name: null, startedAt, durationS: s, distanceM: km * 1000, elevationM: null, avgHr: null });

test('weekly: summerar per vecka och tar med tomma veckor', () => {
  const now = Date.parse('2026-12-16T10:00:00Z');
  const w = weekly([W('2026-12-15T07:00:00Z', 10, 3000), W('2026-12-14T17:00:00Z', 5, 1500), W('2026-12-02T07:00:00Z', 8, 2400), W('2026-01-01T07:00:00Z', 99, 1)], 3, now);
  assert.deepEqual(w.map((x) => [x.start, x.km, x.count]), [['2026-11-30', 8, 1], ['2026-12-07', 0, 0], ['2026-12-14', 15, 2]]);
  assert.equal(w[2].seconds, 4500);
});

test('sportName: svenska namn, okänt visas som det är', () => {
  assert.equal(sportName('Run'), 'Löpning');
  assert.equal(sportName('WeightTraining'), 'Styrka');
  assert.equal(sportName('Kitesurf'), 'Kitesurf');
  assert.equal(sportName(''), 'Träning');
});

test('dedupeWorkouts: Strava går före Apple för samma pass; olika pass behålls', () => {
  const mk = (id: string, source: string, startedAt: string, sport: string): Workout => ({ ...W(startedAt, 5, 1800), id, source, sport });
  const out = dedupeWorkouts([
    mk('a1', 'apple', '2026-12-15T06:03:00Z', 'Running'),
    mk('s1', 'strava', '2026-12-15T06:00:00Z', 'Run'),
    mk('a2', 'apple', '2026-12-15T17:00:00Z', 'Running'),
    mk('a3', 'apple', '2026-12-15T06:05:00Z', 'Traditional Strength Training'),
  ]);
  assert.deepEqual(out.map((w) => w.id), ['a2', 'a3', 's1']);
});

test('isoWeek: veckonummer, även vid årsskiften', () => {
  assert.equal(isoWeek('2026-12-14'), 51);
  assert.equal(isoWeek('2026-01-01'), 1);
  assert.equal(isoWeek('2026-12-31'), 53);
  assert.equal(isoWeek('2027-01-03'), 53);
  assert.equal(isoWeek('2027-01-04'), 1);
});

test('spark med gemensam skala', () => {
  const s = spark(pts(2, 2), 100, 50, 0, { min: 0, max: 4, t0: t0, t1: t0 + D })!;
  assert.match(s.line, /^M0 25 L100 25$/);
});

test('mätare: läge i perioden och punkt på bågen', () => {
  assert.equal(gaugeFraction(85, 84, 86), 0.5);
  assert.equal(gaugeFraction(90, 84, 86), 1);
  assert.equal(gaugeFraction(80, 84, 86), 0);
  assert.equal(gaugeFraction(5, 5, 5), 0.5);
  assert.deepEqual(arcPoint(0, 120, 120, 100), { x: 20, y: 120 });
  assert.deepEqual(arcPoint(1, 120, 120, 100), { x: 220, y: 120 });
  assert.deepEqual(arcPoint(0.5, 120, 120, 100), { x: 120, y: 20 });
});
