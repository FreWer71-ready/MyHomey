import { test } from 'node:test';
import assert from 'node:assert/strict';
import { describeExport, isoDate, mapHealthExport, mapMedications, isTestPayload } from './health-ingest.ts';

test('isoDate: Health Auto Export-format till ISO', () => {
  assert.equal(isoDate('2026-12-15 06:00:00 +0100'), '2026-12-15T06:00:00+01:00');
  assert.equal(isoDate('2026-12-15 06:00:00 Z'), '2026-12-15T06:00:00Z');
  assert.equal(isoDate('2026-12-15T06:00:00+01:00'), '2026-12-15T06:00:00+01:00');
  assert.equal(isoDate('2026-12-15 06:00'), '2026-12-15T06:00:00Z');
  assert.equal(isoDate('igår'), null);
  assert.equal(isoDate(5), null);
});

const body = {
  data: {
    metrics: [
      { name: 'step_count', units: 'count', data: [{ date: '2026-12-15 00:00:00 +0100', qty: 3000 }, { date: '2026-12-15 12:00:00 +0100', qty: 5123 }] },
      { name: 'resting_heart_rate', units: 'count/min', data: [{ date: '2026-12-15 00:00:00 +0100', qty: 52 }, { date: '2026-12-15 06:00:00 +0100', qty: 54 }] },
      { name: 'heart_rate_variability', data: [{ date: '2026-12-15 00:00:00 +0100', qty: 48.5 }] },
      { name: 'sleep_analysis', units: 'hr', data: [{ date: '2026-12-15 00:00:00 +0100', asleep: 7.25, inBed: 8 }] },
      { name: 'weight_body_mass', units: 'kg', data: [{ date: '2026-12-15 00:00:00 +0100', qty: 85 }] },
      { name: 'active_energy', units: 'kcal', data: [{ date: '2026-12-15 00:00:00 +0100', qty: 'skräp' }] },
    ],
    workouts: [
      { id: 'abc', name: 'Running', start: '2026-12-15 06:00:00 +0100', end: '2026-12-15 06:50:00 +0100', duration: 3000, distance: { qty: 10.2, units: 'km' },
        activeEnergyBurned: { qty: 640, units: 'kcal' }, avgHeartRate: { qty: 151, units: 'bpm' }, maxHeartRate: { qty: 172, units: 'bpm' }, elevationUp: { qty: 80, units: 'm' } },
      { name: 'Walking', start: '2026-12-14 17:00:00 +0100', end: '2026-12-14 17:30:00 +0100', distance: { qty: 1, units: 'mi' } },
      { name: 'Trasig', start: 'ingen tid' },
    ],
  },
};

test('mått: summeras (steg), medelvärde (vilopuls), sömn i timmar; okända och trasiga hoppas över', () => {
  const { daily } = mapHealthExport(body);
  const by = Object.fromEntries(daily.map((d) => [d.metric, d.value]));
  assert.deepEqual(by, { steps: 8123, resting_hr: 53, hrv: 48.5, sleep_h: 7.25, weight_kg: 85 });
  assert.ok(daily.every((d) => d.day === '2026-12-15' && d.source === 'apple'));
});

test('pass: id, tider, distans i meter, puls och höjd', () => {
  const { workouts } = mapHealthExport(body);
  assert.equal(workouts.length, 2);
  assert.deepEqual(workouts[0], {
    source: 'apple', external_id: 'abc', sport: 'Running', name: 'Running', started_at: '2026-12-15T06:00:00+01:00',
    duration_s: 3000, distance_m: 10200, elevation_m: 80, avg_hr: 151, max_hr: 172, calories: 640,
  });
  // Utan id: nyckel av start och typ; tid ur start/slut; engelska mil räknas om.
  assert.equal(workouts[1].external_id, '2026-12-14T17:00:00+01:00-Walking');
  assert.equal(workouts[1].duration_s, 1800);
  assert.equal(Math.round(workouts[1].distance_m!), 1609);
});

test('sömn i minuter, och sömnfaser när totalen saknas', () => {
  const r = mapHealthExport({ data: { metrics: [{ name: 'sleep_analysis', units: 'min', data: [{ date: '2026-12-15 00:00:00 +0100', core: 240, deep: 60, rem: 90 }] }] } });
  assert.equal(r.daily[0].value, 6.5);
});

test('okänd eller tom indata ger tomma listor', () => {
  assert.deepEqual(mapHealthExport(null), { daily: [], workouts: [] });
  assert.deepEqual(mapHealthExport({ data: { metrics: 'x', workouts: 5 } }), { daily: [], workouts: [] });
});

test('midja: tum och m räknas om till cm', () => {
  const r = mapHealthExport({ data: { metrics: [{ name: 'waist_circumference', units: 'in', data: [{ date: '2026-12-15 08:00:00 +0100', qty: 38.6 }] }, { name: 'waist_circumference', units: 'cm', data: [{ date: '2026-12-16 08:00:00 +0100', qty: 98 }] }] } });
  const w = r.daily.filter((d) => d.metric === 'waist_cm');
  assert.equal(w.length, 2);
  assert.equal(Math.round(w[0].value), 98);
  assert.equal(w[1].value, 98);
});

test('fler mått: sömnfaser, puls min/max, syremättnad, kJ→kcal, blodtryck, distans, temperatur', () => {
  const d = '2026-12-15 00:00:00 +0100';
  const { daily } = mapHealthExport({ data: { metrics: [
    { name: 'sleep_analysis', units: 'hr', data: [{ date: d, totalSleep: 7, deep: 1.2, rem: 1.6, core: 4.2, awake: 0.5 }] },
    { name: 'heart_rate', units: 'count/min', data: [{ date: d, Min: 48, Avg: 71, Max: 152 }] },
    { name: 'blood_oxygen_saturation', units: '%', data: [{ date: d, qty: 0.97 }, { date: '2026-12-15 12:00:00 +0100', qty: 0.95 }] },
    { name: 'active_energy', units: 'kJ', data: [{ date: d, qty: 2092 }] },
    { name: 'blood_pressure', units: 'mmHg', data: [{ date: d, systolic: 120, diastolic: 80 }] },
    { name: 'walking_running_distance', units: 'mi', data: [{ date: d, qty: 1 }] },
    { name: 'body_temperature', units: 'degF', data: [{ date: d, qty: 98.6 }] },
    { name: 'vo2_max', units: 'ml/(kg·min)', data: [{ date: d, qty: 44.2 }] },
  ] } });
  const by = Object.fromEntries(daily.map((r) => [r.metric, r.value]));
  assert.deepEqual(by, { sleep_h: 7, sleep_deep_h: 1.2, sleep_rem_h: 1.6, sleep_core_h: 4.2, sleep_awake_h: 0.5, hr_avg: 71, hr_max: 152,
    spo2: 96, active_kcal: 500, bp_sys: 120, bp_dia: 80, distance_km: 1.61, body_temp: 37, vo2max: 44.2 });
});

test('describeExport: okända avsnitt och mått visas som nycklar, aldrig värden', () => {
  const r = describeExport({ data: { metrics: [{ name: 'step_count' }, { name: 'okänt_mått' }], ecg: [{ name: 'Hemligt', dose: { qty: 5, units: 'mg' }, status: 'taken' }] } });
  assert.deepEqual(r.unknownMetrics, ['okänt_mått']);
  assert.equal(r.sections.ecg, '[{name,dose:{qty,units},status}]');
  assert.ok(!JSON.stringify(r).includes('Hemligt'));
  assert.deepEqual(describeExport({ data: { metrics: [{ name: 'step_count' }], workouts: [] } }), { unknownMetrics: [], sections: {} });
});

test('läkemedel: en rad per dos, smeknamn före visningsnamn, trasiga hoppas över', () => {
  const r = mapMedications({ data: { medications: [
    { displayText: 'Alvedon', nickname: '', status: 'taken', scheduledDate: '2026-12-16 08:00:00 +0100', start: '2026-12-16 08:05:00 +0100', end: '2026-12-16 08:05:00 +0100', dosage: 1, scheduledDosage: 1, units: 'tablett', isArchived: false, codings: [] },
    { displayText: 'D-vitamin', nickname: 'D3', status: 'skipped', scheduledDate: '2026-12-16 09:00:00 +0100', dosage: 0, scheduledDosage: 1, units: 'kapsel', isArchived: true },
    { displayText: 'Utan tid' }, { nickname: '', displayText: '' }, 'skräp',
  ] } });
  assert.equal(r.length, 2);
  assert.deepEqual(r[0], { external_id: 'Alvedon|2026-12-16T08:00:00+01:00', name: 'Alvedon', dose: 1, scheduled_dose: 1, unit: 'tablett', status: 'taken',
    scheduled_at: '2026-12-16T08:00:00+01:00', taken_at: '2026-12-16T08:05:00+01:00', archived: false });
  assert.equal(r[1].name, 'D3'); assert.equal(r[1].status, 'skipped'); assert.equal(r[1].taken_at, null); assert.equal(r[1].archived, true);
  assert.deepEqual(mapMedications(null), []);
  assert.deepEqual(describeExport({ data: { medications: [{ displayText: 'x' }] } }).sections, {});
});

test('nya mått: kg/lb, fett som procent, gånghastighet i km/h, steglängd i cm, dagsljus summeras', () => {
  const d = (name: string, units: string, ...q: number[]) => ({ name, units, data: q.map((v, i) => ({ date: `2026-12-15 0${i}:00:00 +0100`, qty: v })) });
  const { daily } = mapHealthExport({ data: { metrics: [
    d('weight_body_mass', 'lb', 187), d('body_fat_percentage', '%', 0.234), d('lean_body_mass', 'kg', 65),
    d('walking_speed', 'm/s', 1.4), d('walking_step_length', 'm', 0.7), d('time_in_daylight', 'min', 20, 25),
    d('walking_asymmetry_percentage', '%', 3), d('walking_double_support_percentage', '%', 28), d('breathing_disturbances', 'count', 2),
    d('headphone_audio_exposure', 'dBASPL', 70, 74),
  ] } });
  const by = Object.fromEntries(daily.map((x) => [x.metric, x.value]));
  assert.deepEqual(by, { weight_kg: 84.82, body_fat: 23.4, lean_kg: 65, walk_speed: 5.04, step_len_cm: 70, daylight_min: 45, walk_asym: 3, double_support: 28, breath_dist: 2, headphone_db: 72 });
});

test('löpmått och pulsåterhämtning: tempo i km/h, steg i cm, markkontakt i ms', () => {
  const d = (name: string, units: string, ...q: number[]) => ({ name, units, data: q.map((v, i) => ({ date: `2026-12-15 0${i}:00:00 +0100`, qty: v })) });
  const { daily } = mapHealthExport({ data: { metrics: [
    d('cardio_recovery', 'count/min', 24, 30), d('running_speed', 'm/s', 2.5), d('running_power', 'W', 230, 250),
    d('running_stride_length', 'm', 1.1), d('running_ground_contact_time', 'ms', 260), d('running_vertical_oscillation', 'mm', 84),
  ] } });
  const by = Object.fromEntries(daily.map((x) => [x.metric, x.value]));
  assert.deepEqual(by, { cardio_recovery: 27, run_speed: 9, run_power: 240, run_stride_cm: 110, run_gct_ms: 260, run_vert_cm: 8.4 });
});

// ---------- Android: HC Webhook (Health Connect) ----------
const hc = {
  timestamp: '2026-12-20T20:00:00.000+01:00', app_version: '2.1.0', timezone: 'Europe/Stockholm',
  steps: [
    { count: 900, start_time: '2026-12-18T20:00:00.000+01:00', end_time: '2026-12-18T21:00:00.000+01:00' }, // fönstrets början: delvis dygn
    { count: 3000, start_time: '2026-12-19T08:00:00.000+01:00', end_time: '2026-12-19T09:00:00.000+01:00' },
    { count: 5123, start_time: '2026-12-19T15:00:00.000+01:00', end_time: '2026-12-19T16:00:00.000+01:00' },
    { count: 200, start_time: '2026-12-19T23:30:00.000Z', end_time: '2026-12-19T23:45:00.000Z' }, // UTC: 00:30 den 20:e i Sverige
  ],
  heart_rate: [
    { time: '2026-12-19T08:15:00.000+01:00', avg: 70, min: 60, max: 90, bpm: 70 },
    { time: '2026-12-19T09:15:00.000+01:00', avg: 80, min: 75, max: 120, bpm: 80 },
  ],
  resting_heart_rate: [{ bpm: 58, time: '2026-12-18T22:00:00.000+01:00' }],
  weight: [{ kilograms: 64.5, time: '2026-12-18T21:30:00.000+01:00' }],
  oxygen_saturation: [{ percentage: 0.97, time: '2026-12-19T03:00:00.000+01:00' }],
  sleep: [{
    session_end_time: '2026-12-19T06:30:00.000+01:00', duration_seconds: 27000,
    stages: [
      { stage: 'light', start_time: '…', end_time: '…', duration_seconds: 10800 },
      { stage: 'deep', duration_seconds: 5400 }, { stage: 'rem', duration_seconds: 7200 }, { stage: 'awake', duration_seconds: 1800 }, { stage: 2, duration_seconds: 1800 },
    ],
  }],
  exercise: [{ type: 'EXERCISE_TYPE_RUNNING', start_time: '2026-12-19T17:00:00.000+01:00', end_time: '2026-12-19T17:30:00.000+01:00', duration_seconds: 1800, distance_meters: 5000, avg_heart_rate_bpm: 150, max_heart_rate_bpm: 172 }],
  nutrition: [{ energy_kcal: 600, time: '2026-12-19T12:00:00.000+01:00' }],
};
const val = (rows: { day: string; metric: string; value: number }[], day: string, metric: string) => rows.find((r) => r.day === day && r.metric === metric)?.value;

test('HC Webhook: summor per svenskt dygn, delvist första dygn hoppas över', () => {
  const { daily } = mapHealthExport(hc);
  assert.ok(daily.every((r) => r.source === 'android'));
  assert.equal(val(daily, '2026-12-19', 'steps'), 8123);
  assert.equal(val(daily, '2026-12-20', 'steps'), 200); // UTC 23:30 räknas till nästa dygn i Sverige
  assert.equal(val(daily, '2026-12-18', 'steps'), undefined); // fönstrets första dygn är bara delvis med
});

test('HC Webhook: enstaka mätningar tas med även första dygnet, puls snitt/max, syremättnad i procent', () => {
  const { daily } = mapHealthExport(hc);
  assert.equal(val(daily, '2026-12-18', 'weight_kg'), 64.5);
  assert.equal(val(daily, '2026-12-18', 'resting_hr'), 58);
  assert.equal(val(daily, '2026-12-19', 'hr_avg'), 75);
  assert.equal(val(daily, '2026-12-19', 'hr_max'), 120);
  assert.equal(val(daily, '2026-12-19', 'spo2'), 97);
});

test('HC Webhook: sömn per pass med faser, vaken räknas inte som sömn', () => {
  const { daily } = mapHealthExport(hc);
  assert.equal(val(daily, '2026-12-19', 'sleep_h'), 7); // 3 + 1,5 + 2 + 0,5 (fas 2 = sover)
  assert.equal(val(daily, '2026-12-19', 'sleep_deep_h'), 1.5);
  assert.equal(val(daily, '2026-12-19', 'sleep_rem_h'), 2);
  assert.equal(val(daily, '2026-12-19', 'sleep_core_h'), 3);
  assert.equal(val(daily, '2026-12-19', 'sleep_awake_h'), 0.5);
});

test('HC Webhook: träningspass och okända datatyper (bara fältnamn)', () => {
  const { workouts } = mapHealthExport(hc);
  assert.equal(workouts.length, 1);
  assert.deepEqual({ ...workouts[0] }, {
    source: 'android', external_id: 'hc:2026-12-19T17:00:00.000+01:00:running', sport: 'running', name: null, started_at: '2026-12-19T17:00:00.000+01:00',
    duration_s: 1800, distance_m: 5000, elevation_m: null, avg_hr: 150, max_hr: 172, calories: null,
  });
  const seen = describeExport(hc);
  assert.deepEqual(seen.unknownMetrics, []);
  assert.deepEqual(Object.keys(seen.sections), ['nutrition']);
  assert.ok(!seen.sections.nutrition.includes('600'));
  assert.deepEqual(mapMedications(hc), []);
});

test('HC Webhook: Apple-exporten tolkas inte som Android', () => {
  assert.ok(mapHealthExport(body).daily.every((r) => r.source === 'apple'));
});

test('Health Connect: testsändningen (påhittade värden) känns igen', () => {
  assert.equal(isTestPayload({ test: true, app_version: '1', steps: [] }), true);
  assert.equal(isTestPayload({ app_version: '1', steps: [] }), false);
  assert.equal(isTestPayload(null), false);
});
