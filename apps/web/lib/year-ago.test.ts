import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseYearAgo, yearAgoDate, yearAgoText } from './year-ago.ts';

test('för ett år sedan: datum, tolkning och text', () => {
  assert.equal(yearAgoDate(Date.parse('2026-11-30T08:00:00+01:00')), '2025-11-30');
  assert.equal(yearAgoDate(Date.parse('2028-02-29T08:00:00+01:00')), '2027-02-28');
  const raw = { daily: { time: ['2025-11-30'], temperature_2m_max: [3.4], temperature_2m_min: [-1.2], precipitation_sum: [4.2], snowfall_sum: [0], weather_code: [61] } };
  const y = parseYearAgo(raw, '2025-11-30')!;
  assert.equal(yearAgoText(y), 'regn, 3° / −1°, 4 mm nederbörd');
  assert.equal(yearAgoText({ ...y, snow: 6.3, code: 73 }), 'snö, 3° / −1°, 6 cm snö');
  assert.equal(parseYearAgo(raw, '2025-12-01'), null);
  assert.equal(parseYearAgo({ daily: { time: ['2025-11-30'], temperature_2m_max: [null], temperature_2m_min: [null] } }, '2025-11-30'), null);
});
