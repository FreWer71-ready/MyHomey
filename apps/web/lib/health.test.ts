import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dedupeWorkouts, doseState, asOfDaily, isSnapshot, medsToday, freshness, summarizeWorkouts, trendDir, trendLine, scaleTicks, summarizeMeds, withoutToday, mean, plausible, sanePass, fmtDelta, isoWeek, fmtDuration, fmtPace, movingAvg, parseRange, sportKind, sportName, spark, sv, trend, weekStart, weekly, type Pt, type Workout } from './health.ts';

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

const W = (startedAt: string, km: number, s: number): Workout => ({ id: startedAt, source: 'strava', sport: 'Run', name: null, startedAt, durationS: s, distanceM: km * 1000, elevationM: null, avgHr: null, maxHr: null, calories: null });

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

test('sportKind: grupperar träningsformer', () => {
  assert.equal(sportKind('Run'), 'run');
  assert.equal(sportKind('TrailRun'), 'run');
  assert.equal(sportKind('Ride'), 'ride');
  assert.equal(sportKind('Walk'), 'walk');
  assert.equal(sportKind('WeightTraining'), 'strength');
  assert.equal(sportKind('Golf'), 'other');
});

test('plausible: släpper orimliga värden (sömn 1 tim, puls 5), behåller övriga', () => {
  const pts = [{ t: 1, v: 1 }, { t: 2, v: 6.5 }, { t: 3, v: 20 }];
  assert.deepEqual(plausible('sleep_h', pts).map((p) => p.v), [6.5]);
  assert.equal(plausible('okänt', pts).length, 3);
  assert.equal(mean([{ t: 1, v: 2 }, { t: 2, v: 4 }]), 3);
  assert.equal(mean([]), null);
});

test('sanePass: kasserar 8-timmarspass och för korta pass, rensar orimlig puls och fart', () => {
  const base = W('2026-12-15T06:00:00Z', 10, 3000);
  assert.ok(sanePass(base));
  assert.equal(sanePass({ ...base, durationS: 8 * 3600 }), null);
  assert.equal(sanePass({ ...base, durationS: 60 }), null);
  const r = sanePass({ ...base, avgHr: 300, maxHr: 175, distanceM: 90_000 })!;
  assert.equal(r.avgHr, null); assert.equal(r.maxHr, 175); assert.equal(r.distanceM, null);
});

test('läkemedel: dosstatus och sjudagarssammanfattning', () => {
  assert.equal(doseState('taken'), 'taken'); assert.equal(doseState('Skipped'), 'skipped'); assert.equal(doseState('scheduled'), 'open'); assert.equal(doseState('Tagen'), 'taken'); assert.equal(doseState('Hoppad'), 'skipped'); assert.equal(doseState('Ej Interagerat'), 'open');
  const now = Date.parse('2026-12-16T12:00:00Z');
  const d = (name: string, at: string, status: string, archived = false) => ({ name, dose: 1, unit: 'tablett', status, at, archived });
  const r = summarizeMeds([
    d('Alvedon', '2026-12-16T07:00:00Z', 'taken'), d('Alvedon', '2026-12-15T07:00:00Z', 'taken'), d('Alvedon', '2026-12-14T07:00:00Z', 'skipped'),
    d('Alvedon', '2026-12-16T19:00:00Z', 'scheduled'), d('Gammal', '2026-12-16T07:00:00Z', 'taken', true),
  ], now);
  assert.equal(r.length, 1);
  assert.deepEqual(r[0].dots.slice(-3), ['miss', 'ok', 'part']);
  assert.equal(r[0].today, 'part'); assert.equal(r[0].taken, 2); assert.equal(r[0].planned, 3); assert.equal(r[0].label, '1 tablett');
});

test('withoutToday: idag tas bort utom sömn', () => {
  const now = Date.parse('2026-12-16T12:00:00Z'), pt = (day: string, v: number) => ({ t: Date.parse(`${day}T12:00:00Z`), v });
  const r = withoutToday({ steps: [pt('2026-12-15', 9000), pt('2026-12-16', 800)], sleep_h: [pt('2026-12-16', 7)] }, now);
  assert.deepEqual(r.steps.map((p) => p.v), [9000]); assert.deepEqual(r.sleep_h.map((p) => p.v), [7]);
});


test('trendDir: tredjedelssnitt, jämnt och med tröskel', () => {
  const p = (vs: number[]) => vs.map((v, i) => ({ t: i * 86_400_000, v }));
  assert.equal(trendDir(p([1]), 0), null);
  assert.deepEqual(trendDir(p([80, 81]), 0.5), { dir: 'up', delta: 1 });
  assert.equal(trendDir(p([90, 70, 80, 81, 80, 79, 78, 79, 70]), 0)!.dir, 'down');
  assert.equal(trendDir(p([80, 80.2, 80, 80.1, 80.2, 80]), 0.5)!.dir, 'flat');
});

test('summarizeWorkouts: pass, min/dag och kcal', () => {
  const w = (durationS: number, calories: number | null, distanceM: number | null) => ({ id: 'x', source: 'strava', sport: 'Run', name: null, startedAt: '2026-12-01T08:00:00Z', durationS, distanceM, elevationM: null, avgHr: null, maxHr: null, calories });
  const r = summarizeWorkouts([w(1800, 300, 5000), w(3600, null, null), w(600, 0.4, 1000)], 10);
  assert.deepEqual(r, { count: 3, minPerDay: 10, kcal: 300, km: 6 });
  assert.equal(summarizeWorkouts([], 7).count, 0);
});

test('medsToday: tagna av planerade idag', () => {
  const now = Date.parse('2026-12-16T12:00:00Z');
  const d = (at: string, status: string, archived = false) => ({ name: 'A', dose: 1, unit: 'st', status, at, archived });
  assert.deepEqual(medsToday([d('2026-12-16T06:00:00Z', 'Tagen'), d('2026-12-16T19:00:00Z', 'Ej Interagerat'), d('2026-12-15T06:00:00Z', 'Tagen'), d('2026-12-16T06:00:00Z', 'Tagen', true)], now), { taken: 1, planned: 2 });
});

test('ögonblicksbild: summamått sparade samma dygn tas ur diagram, färdiga dygn behålls', () => {
  const now = Date.parse('2026-12-17T06:00:00Z'), at = (d: string, h = 12) => Date.parse(`${d}T${String(h).padStart(2, '0')}:00:00Z`);
  const snap = { t: at('2026-12-16'), v: 5723, u: at('2026-12-16', 13) }, done = { t: at('2026-12-15'), v: 9398, u: at('2026-12-16', 14) };
  assert.equal(isSnapshot('steps', snap), true); assert.equal(isSnapshot('steps', done), false);
  assert.equal(isSnapshot('resting_hr', snap), false); assert.equal(isSnapshot('steps', { t: snap.t, v: 1 }), false);
  const r = withoutToday({ steps: [done, snap], resting_hr: [snap] }, now);
  assert.deepEqual(r.steps, [done]); assert.deepEqual(r.resting_hr, [snap]);
  assert.equal(asOfDaily(snap), snap.u); assert.equal(asOfDaily(done), Date.parse('2026-12-15T23:00:00Z'));
});

test('freshness: timgränser grönt/gult/orange/grått', () => {
  const now = Date.parse('2026-12-17T12:00:00Z'), ago = (h: number) => now - h * 3_600_000;
  assert.equal(freshness(ago(0.5), now).text, 'nyss'); assert.equal(freshness(ago(1.9), now).color, '#4ADE80');
  assert.equal(freshness(ago(2), now).color, '#FACC15'); assert.equal(freshness(ago(4.9), now).color, '#FACC15');
  assert.equal(freshness(ago(5), now).color, '#FF9A3C'); assert.equal(freshness(ago(7.9), now).color, '#FF9A3C');
  assert.equal(freshness(ago(8), now).color, '#7C7C7C'); assert.equal(freshness(ago(30), now).text, '1 d sedan'); assert.equal(freshness(ago(6), now).text, '6 tim sedan');
});

test('dedupeWorkouts: Apples svenska namn slås ihop med Strava och kalorier fylls i', () => {
  const base = { name: null, durationS: 1800, distanceM: 2000, elevationM: null, avgHr: 100, maxHr: 120 };
  const out = dedupeWorkouts([
    { ...base, id: 's', source: 'strava', sport: 'Walk', startedAt: '2026-12-12T10:00:00Z', calories: null },
    { ...base, id: 'a', source: 'apple', sport: 'Inomhus Gång', startedAt: '2026-12-12T10:02:00Z', calories: 140 },
    { ...base, id: 'b', source: 'apple', sport: 'Övrigt', startedAt: '2026-12-08T17:00:00Z', calories: 200 },
    { ...base, id: 'c', source: 'strava', sport: 'WeightTraining', startedAt: '2026-12-08T17:03:00Z', calories: null },
    { ...base, id: 'd', source: 'apple', sport: 'Inomhus Gång', startedAt: '2026-12-08T17:08:00Z', calories: 90 },
  ]);
  assert.equal(out.length, 3);
  assert.equal(out.find((w) => w.id === 's')?.calories, 140);
  assert.equal(out.find((w) => w.id === 'c')?.calories, 200);
  assert.equal(sportKind('Utomhus Gång'), 'walk');
  assert.equal(sportKind('Traditionell styrketräning'), 'strength');
});

test('trendLine: rät linje genom punkterna, enstaka toppar styr inte, minst fem punkter', () => {
  const p = (v: number[]): Pt[] => v.map((x, i) => ({ t: i * 86_400_000, v: x }));
  const l = trendLine(p([1, 2, 3, 4, 5]))!;
  assert.deepEqual(l.map((x) => Math.round(x.v * 1000) / 1000), [1, 5]);
  const flat = trendLine(p([5, 5, 9, 5, 5]))!; // topp i mitten: plan linje
  assert.ok(Math.abs(flat[1].v - flat[0].v) < 1e-9);
  assert.equal(trendLine(p([1, 2, 3, 4])), null);
});

test('scaleTicks: jämna steg inom skalan', () => {
  assert.deepEqual(scaleTicks(3732, 10997), [4000, 6000, 8000, 10000]);
  assert.deepEqual(scaleTicks(84.6, 86.2), [85, 85.5, 86]);
  assert.deepEqual(scaleTicks(6.1, 7.4, true), [6.5, 7]);
  assert.deepEqual(scaleTicks(5, 5), []);
  for (const [a, b] of [[0.3, 0.9], [51, 54], [96, 98], [1700, 1760]]) { const n = scaleTicks(a, b).length; assert.ok(n >= 2 && n <= 4, `${a}-${b}: ${n}`); }
});
