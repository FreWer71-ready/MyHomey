import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bestTrips, decodeEntities, doneLegs, earlierTrain, onPlan, fastest, fmtMeters, lineBadge, parseTrips, progress, stopName, walkMeters, withWalk, withWalkEnd } from './transit.ts';

test('kollektiv: ResRobot-resa tolkas till ben', () => {
  const raw = JSON.parse(readFileSync(new URL('./transit.fixture.json', import.meta.url), 'utf8'));
  const [t] = parseTrips(raw);
  assert.deepEqual(t.legs.map((l) => l.kind), ['walk', 'bus', 'train', 'train', 'walk']);
  assert.deepEqual(t.legs.map((l) => l.label), [null, 'Buss 3', 'Regionaltåg 914', 'Pendeltåg 41', null]);
  assert.equal(t.legs[2].num, '914');
  assert.equal(t.legs[0].from, 'Start');
  assert.equal(t.legs[3].to, 'Årstaberg');
  assert.equal(t.dep, Date.parse('2026-11-18T06:45:00+01:00'));
  assert.equal(t.arr, Date.parse('2026-11-18T08:35:00+01:00'));
  assert.equal(stopName('Eskilstuna Centralstation'), 'Eskilstuna C');
  assert.equal(stopName('Fredsborgsgatan 24, Liljeholmen'), 'Fredsborgsgatan 24');
});

test('kollektiv: dubbletter och sämre resor rensas, promenad läggs till', () => {
  const leg = (kind: 'walk' | 'train', dep: number, arr: number, label: string | null) =>
    ({ kind, from: 'A', to: 'B', dep, arr, minutes: (arr - dep) / 60_000, label, num: null, dir: null, track: null });
  const m = (h: number, mi = 0) => Date.UTC(2026, 10, 18, h, mi);
  const t = (dep: number, arr: number, label: string, extra = 0) => ({ dep, arr: arr + extra, legs: [leg('train', dep, arr + extra, label)], startAt: null, endAt: null });
  const best = bestTrips([t(m(7, 4), m(8, 35), 'Regionaltåg 914'), t(m(7, 4), m(8, 35), 'Regionaltåg 914', 2 * 60_000), t(m(6, 15), m(9, 50), 'Tåg 48'), t(m(8, 2), m(9, 35), 'Regionaltåg 918')]);
  assert.deepEqual(best.map((x) => x.legs[0].label), ['Regionaltåg 914', 'Regionaltåg 918']);
  const w = withWalk(best[0], 0.7);
  assert.equal(w.legs[0].kind, 'walk');
  assert.equal(w.legs[0].minutes, 11);
  assert.equal(w.dep, m(7, 4) - 13 * 60_000);
});

test('kollektiv: promenad hem läggs efter sista hållplatsen', () => {
  const dep = Date.UTC(2026, 10, 18, 16, 0), arr = Date.UTC(2026, 10, 18, 17, 30);
  const t = { dep, arr, startAt: null, endAt: null, legs: [{ kind: 'train' as const, from: 'Stockholm C', to: 'Eskilstuna C', dep, arr, minutes: 90, label: 'Regionaltåg 949', num: '949', dir: null, track: null }] };
  const w = withWalkEnd(t, 0.7);
  assert.equal(w.legs.at(-1)!.to, 'Hemma');
  assert.equal(w.arr, arr + 11 * 60_000);
});

test('kollektiv: HTML-kodade namn avkodas, gångmeter och linjebrickor som i SL', () => {
  assert.equal(stopName('M&aring;l'), 'Mål');
  assert.equal(stopName('Olof Palmes gata 9'), 'Olof Palmes gata 9');
  assert.equal(decodeEntities('&Ouml;rebro &#229; &#xE4;'), 'Örebro å ä');
  assert.equal(decodeEntities('&okänd;'), '&okänd;');
  assert.equal(walkMeters(0.2), 250);
  assert.equal(fmtMeters(280), '280 m');
  assert.equal(fmtMeters(1240), '1,2 km');
  const leg = (kind: 'metro' | 'tram' | 'train' | 'bus' | 'walk', label: string | null, num: string | null = null) => ({ kind, label, num });
  assert.deepEqual(lineBadge(leg('metro', 'Tunnelbana 13')), { text: '13', color: '#C8282A' });
  assert.equal(lineBadge(leg('metro', 'Tunnelbana 17'))?.color, '#1F7A33');
  assert.equal(lineBadge(leg('metro', 'Tunnelbana 10'))?.color, '#0B6BAE');
  assert.equal(lineBadge(leg('tram', 'Tvärbana 30'))?.color, '#9A5B16');
  assert.equal(lineBadge(leg('train', 'Pendeltåg 41'))?.color, '#C93D7B');
  assert.equal(lineBadge(leg('train', 'Regionaltåg 914')), null);
  assert.equal(lineBadge(leg('bus', 'Buss 3'))?.text, '3');
  assert.equal(lineBadge(leg('walk', null)), null);
  // Nummer saknas i namnet: tågnumret används om det är siffror.
  assert.equal(lineBadge(leg('metro', 'Tunnelbana', '14'))?.text, '14');
});

test('kollektiv: läge i planen styrs av positionen (inget ✓ utan position, "har inte gått än" vid startpunkten)', () => {
  const m = (h: number, mi = 0) => Date.UTC(2026, 10, 23, h, mi);
  const HOME = { lat: 59.4003, lon: 16.4769 }, ST = { lat: 59.3695, lon: 16.5052 }, STH = { lat: 59.3301, lon: 18.0582 };
  const legs = [
    { kind: 'walk' as const, from: 'Hemma', to: 'Eskilstuna C', dep: m(7, 0), arr: m(7, 20), minutes: 20, label: null, num: null, dir: null, track: null, toAt: ST },
    { kind: 'train' as const, from: 'Eskilstuna C', to: 'Stockholm C', dep: m(7, 22), arr: m(8, 12), minutes: 50, label: 'Tåg 540', num: '540', dir: null, track: null, fromAt: ST, toAt: STH },
  ];
  // 3. Ingen färsk position: ingenting markeras.
  assert.deepEqual(progress(legs, null, HOME, m(7, 30)), { known: false, done: 0, waiting: false });
  // 2. Tiden har gått (07:30) men positionen är kvar hemma: har inte gått än.
  assert.deepEqual(progress(legs, { at: HOME, ts: m(7, 29) }, HOME, m(7, 30)), { known: true, done: 0, waiting: true });
  // Före avgångstiden är man inte sen, även om man står hemma.
  assert.equal(progress(legs, { at: HOME, ts: m(6, 55) }, HOME, m(6, 56)).waiting, false);
  // 1. Vid stationen: gångbenet är bekräftat, tåget inte.
  assert.deepEqual(progress(legs, { at: ST, ts: m(7, 21) }, HOME, m(7, 21)), { known: true, done: 1, waiting: false });
  // Någon annanstans än vid startpunkten och hållplatserna: inget avklarat, men inte heller "inte gått".
  assert.deepEqual(progress(legs, { at: { lat: 59.38, lon: 16.49 }, ts: m(7, 10) }, HOME, m(7, 30)), { known: true, done: 0, waiting: false });
});

test('kollektiv: avklarade sträckor utifrån positionen, tider bakåt om man hann före', () => {
  const m = (h: number, mi = 0) => Date.UTC(2026, 10, 23, h, mi);
  const C = { lat: 59.3303, lon: 18.0586 }, LH = { lat: 59.3112, lon: 18.0247 }, JOB = { lat: 59.3121, lon: 18.0151 };
  const legs = [
    { kind: 'metro' as const, from: 'T-Centralen', to: 'Liljeholmen', dep: m(8, 10), arr: m(8, 20), minutes: 10, label: 'Tunnelbana 14', num: '14', dir: null, track: null, fromAt: C, toAt: LH },
    { kind: 'walk' as const, from: 'Liljeholmen', to: 'Jobbet', dep: m(8, 20), arr: m(8, 30), minutes: 10, label: null, num: null, dir: null, track: null, toAt: JOB },
  ];
  // Sågs vid Liljeholmen 08:14: tunnelbanan avklarad, tidigare än planen.
  const d = doneLegs(legs, { at: { lat: 59.3114, lon: 18.0250 }, ts: m(8, 14) });
  assert.equal(d.length, 1);
  assert.equal(d[0].arr, m(8, 14));
  assert.equal(d[0].dep, m(8, 4));
  // Positionen vid ingen hållplats i planen: inget avklarat.
  assert.equal(doneLegs(legs, { at: { lat: 59.32, lon: 18.07 }, ts: m(8, 14) }).length, 0);
  // Snabbaste planen vinner.
  const slow = [{ ...legs[1], arr: m(8, 40) }];
  assert.equal(fastest([slow, legs, []]), legs);
});

test('onPlan: i tid, efter planen och utanför planen', () => {
  const t0 = Date.UTC(2026, 11, 1, 14, 0);
  const A = { lat: 59.30, lon: 18.00 }, B = { lat: 59.31, lon: 18.02 }, C = { lat: 59.40, lon: 18.20 };
  const leg = (from: typeof A, to: typeof A, dep: number, arr: number) => ({ kind: 'train' as const, from: 'x', to: 'y', dep: t0 + dep * 60_000, arr: t0 + arr * 60_000, minutes: arr - dep, label: 'Tåg', num: '1', dir: null, track: null, fromAt: from, toAt: to });
  const legs = [leg(A, B, 0, 10), leg(B, C, 15, 45)];
  // Vid bytet B 3 min före avgång: i tid med 3 min marginal.
  assert.deepEqual(onPlan(legs, { at: B, ts: t0 + 12 * 60_000 }, t0 + 12 * 60_000), { status: 'ok', minutes: 3, leg: 1, stop: true });
  // Halvvägs B–C vid planerad tid: i tid. Samma punkt 8 min senare: efter planen.
  const mid = { lat: (B.lat + C.lat) / 2, lon: (B.lon + C.lon) / 2 };
  assert.equal(onPlan(legs, { at: mid, ts: t0 + 30 * 60_000 }, t0 + 30 * 60_000)?.status, 'ok');
  assert.deepEqual(onPlan(legs, { at: mid, ts: t0 + 38 * 60_000 }, t0 + 38 * 60_000), { status: 'late', minutes: 8, leg: 1, stop: false });
  // Hemma vid start, utanför planen eller gammal position: ingen bedömning.
  assert.equal(onPlan(legs, { at: A, ts: t0 }, t0), null);
  assert.equal(onPlan(legs, { at: { lat: 60, lon: 15 }, ts: t0 }, t0), null);
  assert.equal(onPlan(legs, { at: mid, ts: t0 }, t0 + 11 * 60_000), null);
  // Före planen: halvvägs 6 min tidigt, vid bytet 12 min före avgång.
  assert.deepEqual(onPlan(legs, { at: mid, ts: t0 + 24 * 60_000 }, t0 + 24 * 60_000), { status: 'early', minutes: 6, leg: 1, stop: false });
  assert.deepEqual(onPlan(legs, { at: B, ts: t0 + 3 * 60_000 }, t0 + 3 * 60_000), { status: 'early', minutes: 12, leg: 1, stop: true });
  // Tidigare tåg som hinns: minst 2 min efter positionen och före planens tåg.
  const tr = (ident: string, dep: number) => ({ ident, dep: t0 + dep * 60_000, est: null, canceled: false });
  assert.equal(earlierTrain(legs[1], [tr('9', 4), tr('7', 8), tr('1', 15)], t0 + 3 * 60_000)?.ident, '7');
  assert.equal(earlierTrain(legs[1], [tr('1', 15)], t0 + 3 * 60_000), null);
});
