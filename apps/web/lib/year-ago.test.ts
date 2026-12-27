import { test } from 'node:test';
import assert from 'node:assert/strict';
import { YEARS_AGO, parseYearAgo, wmoKind, yearAgoDate, yearAgoDiff, yearAgoText } from './year-ago.ts';

test('för ett år sedan: datum, tolkning och text', () => {
  assert.equal(yearAgoDate(Date.parse('2026-11-30T08:00:00+01:00')), '2025-11-30');
  assert.equal(yearAgoDate(Date.parse('2028-02-29T08:00:00+01:00')), '2027-02-28');
  assert.equal(yearAgoDate(Date.parse('2026-12-27T08:00:00+01:00'), 40), '1986-12-27');
  assert.deepEqual(YEARS_AGO.map((n) => yearAgoDate(Date.parse('2026-12-27T08:00:00+01:00'), n).slice(0, 4)), ['2025', '2016', '2006', '1996', '1986', '1976', '1966', '1956']);
  assert.equal(yearAgoDate(Date.parse('2028-02-29T08:00:00+01:00'), 20), '2008-02-29');
  assert.equal(yearAgoDate(Date.parse('2028-02-29T08:00:00+01:00'), 10), '2018-02-28');
  const raw = { daily: { time: ['2025-11-30'], temperature_2m_max: [3.4], temperature_2m_min: [-1.2], precipitation_sum: [4.2], snowfall_sum: [0], weather_code: [61] } };
  const y = parseYearAgo(raw, '2025-11-30')!;
  assert.equal(yearAgoText(y), 'regn, 3° / −1°, 4 mm nederbörd');
  assert.equal(yearAgoText({ ...y, snow: 6.3, code: 73 }), 'snö, 3° / −1°, 6 cm snö');
  assert.equal(parseYearAgo(raw, '2025-12-01'), null);
  assert.equal(parseYearAgo({ daily: { time: ['2025-11-30'], temperature_2m_max: [null], temperature_2m_min: [null] } }, '2025-11-30'), null);
});

test('för ett år sedan: samma timme och skillnad mot nu', () => {
  const raw = {
    daily: { time: ['2025-12-27'], temperature_2m_max: [1], temperature_2m_min: [-4] },
    hourly: { time: ['2025-12-27T09:00', '2025-12-27T10:00'], temperature_2m: [-4, -3.24], weather_code: [3, 73] },
  };
  const y = parseYearAgo(raw, '2025-12-27', 10)!;
  assert.deepEqual(y.hour, { h: 10, temp: -3.2, code: 73 });
  assert.deepEqual(yearAgoDiff(y, 2), { text: '5,2° varmare nu', dir: 'up' });
  assert.deepEqual(yearAgoDiff(y, -6.2), { text: '3° kallare nu', dir: 'down' });
  assert.equal(yearAgoDiff(y, -3)!.dir, 'same');
  assert.equal(yearAgoDiff(y, null), null);
  assert.equal(parseYearAgo(raw, '2025-12-27', 11)!.hour, null);
  assert.equal(yearAgoDiff(parseYearAgo(raw, '2025-12-27')!, 2), null);
  assert.equal(wmoKind(0, true), 'moon');
  assert.equal(wmoKind(61), 'rain');
  assert.equal(wmoKind(66), 'sleet');
  assert.equal(wmoKind(86), 'snow');
});

test('midnatt i Stockholm: vinter, sommar och dygnet då klockan ställs om', async () => {
  const { dayStart } = await import('./weather.ts');
  const iso = (d: string, a = 0) => new Date(dayStart(d, a)).toISOString();
  assert.equal(iso('2026-12-28'), '2026-12-27T23:00:00.000Z');
  assert.equal(iso('2026-07-01'), '2026-06-30T22:00:00.000Z');
  assert.equal(iso('2027-03-28'), '2027-03-27T23:00:00.000Z');
  assert.equal(iso('2027-03-28', 1), '2027-03-28T22:00:00.000Z');
});
