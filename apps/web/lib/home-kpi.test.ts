import { test } from 'node:test';
import assert from 'node:assert/strict';
import { activePick, countdownText, kpiKeys, legCountdown, legText, shortLine, shortStop, suggestTrain, trainArrival } from './home-kpi.ts';
import type { Train } from './commute.ts';

const min = 60_000, t0 = 1_800_000_000_000;
const tr = (o: Partial<Train>): Train => ({ id: 'x', ident: '914', dep: t0, est: null, delay: 0, canceled: false, track: null, dest: 'Eskilstuna C', arr: t0 + 60 * min, notes: [], product: null, ...o });

test('rutorna efter läget: klocka, ute och sedan lägets två', () => {
  assert.deepEqual(kpiKeys('hemma'), ['ute', 'inne', 'ljud']);
  assert.deepEqual(kpiKeys(null), ['ute', 'inne', 'ljud']);
  assert.deepEqual(kpiKeys('resa'), ['ute', 'nedrakning', 'eta']);
  assert.deepEqual(kpiKeys('jobb'), ['ute', 'mote', 'tag']);
});

test('vald avgång gäller tills tåget är framme', () => {
  const trains = [tr({}), tr({ ident: '916', dep: t0 + 30 * min })];
  assert.equal(activePick(null, trains, t0), null);
  assert.equal(activePick({ ident: '914', dep: t0 }, trains, t0 - 5 * min)?.ident, '914');
  assert.equal(activePick({ ident: '914', dep: t0 }, trains, t0 + 30 * min)?.ident, '914'); // på tåget
  assert.equal(activePick({ ident: '914', dep: t0 }, trains, t0 + 61 * min), null); // framme
  assert.equal(activePick({ ident: '914', dep: t0 }, [tr({ delay: 10 })], t0 + 65 * min)?.ident, '914'); // försenat
  assert.equal(activePick({ ident: '914', dep: t0 }, [tr({ canceled: true })], t0), null);
  assert.equal(activePick({ ident: '999', dep: t0 }, trains, t0), null);
  assert.equal(trainArrival(tr({ homeAt: t0 + 75 * min })), t0 + 75 * min);
});

test('förslag: första tåget som inte gått eller är inställt', () => {
  const trains = [tr({ dep: t0 - 5 * min }), tr({ ident: '916', canceled: true }), tr({ ident: '918', dep: t0 + 10 * min })];
  assert.equal(suggestTrain(trains, t0)?.ident, '918');
  assert.equal(suggestTrain([tr({ dep: t0 - 5 * min, est: t0 + 2 * min })], t0)?.ident, '914'); // försenat, inte gått
  assert.equal(suggestTrain([], t0), null);
});

test('nedräkning: minuter, timmar, nu och sen', () => {
  assert.deepEqual(countdownText(12), { num: '12', unit: 'min', late: false });
  assert.deepEqual(countdownText(65), { num: '1:05', unit: 'h', late: false });
  assert.deepEqual(countdownText(0), { num: 'Nu', unit: '', late: false });
  assert.deepEqual(countdownText(-3), { num: '−3', unit: 'min', late: true });
});

test('nedräkning i resplanen: nästa avgång, pågående sträcka till ankomsten', () => {
  const legs = [
    { kind: 'walk', to: 'Eskilstuna C', label: null, dep: t0, arr: t0 + 10 * min },
    { kind: 'train', to: 'Stockholm C', label: 'Regionaltåg 914', dep: t0 + 15 * min, arr: t0 + 75 * min },
  ];
  assert.deepEqual(legCountdown(legs, 0, t0 - 5 * min), { at: t0, label: 'Gå till Eskilst. C', late: false });
  assert.deepEqual(legCountdown(legs, 0, t0 + 3 * min), { at: t0, label: 'Gå till Eskilst. C', late: true });
  assert.deepEqual(legCountdown(legs, 1, t0 + 20 * min), { at: t0 + 75 * min, label: 'Framme Sthlm C', late: false });
  assert.deepEqual(legCountdown(legs, 1, t0 + 12 * min), { at: t0 + 15 * min, label: 'Tåg 914 → Sthlm C', late: false });
  assert.equal(legCountdown(legs, 5, t0), null);
});

test('nedräkning: bil och promenad som pågår räknar till ankomsten', () => {
  const car = [{ kind: 'car', to: 'Västerås', label: 'Bil', dep: t0, arr: t0 + 40 * min }];
  assert.deepEqual(legCountdown(car, 0, t0 - 10 * min), { at: t0, label: 'Åk till Västerås', late: false });
  assert.deepEqual(legCountdown(car, 0, t0 + 5 * min), { at: t0 + 40 * min, label: 'Framme Västerås', late: false });
  const walk = [{ kind: 'walk', to: 'Eskilstuna C', label: null, dep: t0, arr: t0 + 10 * min }];
  assert.equal(legCountdown(walk, 0, t0 + 3 * min, { known: true, waiting: false })?.label, 'Framme Eskilst. C');
  assert.equal(legCountdown(walk, 0, t0 + 3 * min, { known: true, waiting: true })?.late, true);
});

test('korta ortnamn och linjer', () => {
  assert.equal(shortStop('Stockholm C'), 'Sthlm C');
  assert.equal(shortStop('Eskilstuna Centralstation'), 'Eskilst. C');
  assert.equal(shortStop('Köpenhamn H (Danmark)'), 'Köpenhamn H');
  assert.equal(shortStop('Arboga'), 'Arboga');
  assert.equal(shortStop('Stockholms central'), 'Sthlm C');
  assert.equal(shortLine('Regionaltåg 914'), 'Tåg 914');
  assert.equal(shortLine('Pendeltåg 41'), 'Pendeltåg 41');
  assert.equal(legText({ kind: 'train', to: 'Stockholm C', label: 'Snabbtåg 552', dep: 0, arr: 1 }), 'Tåg 552 → Sthlm C');
});
