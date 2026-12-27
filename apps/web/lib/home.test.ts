import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildHome, iconFor, sameRoom, type Cap, type Device, type Zone } from './home.ts';
import { heatColor, fmtTemp } from './scale.ts';

const zones: Zone[] = [
  { id: 'root', name: 'Hem', parent_id: null },
  { id: 'v', name: 'Vardagsrum', parent_id: 'root' },
  { id: 'b', name: 'Badrum', parent_id: 'root' },
  { id: 'tom', name: 'Ute', parent_id: 'root' },
];
const devices: Device[] = [
  { id: 'wx', name: 'Eskilstuna Ö', zone_id: 'root', class: 'service', available: true },
  { id: 's1', name: 'Temp vardagsrum', zone_id: 'v', class: 'sensor', available: true },
  { id: 'p1', name: 'Växtlampa', zone_id: 'v', class: 'socket', available: true },
  { id: 'l1', name: 'Tak', zone_id: 'v', class: 'light', available: true },
  { id: 'l2', name: 'Golv', zone_id: 'v', class: 'light', available: true },
  { id: 'old', name: 'Gammal', zone_id: 'v', class: 'light', available: false },
  { id: 's2', name: 'Temp badrum', zone_id: 'b', class: 'sensor', available: true },
];
const c = (device_id: string, capability_id: string, v: number | boolean): Cap => ({
  device_id, capability_id,
  value_num: typeof v === 'number' ? v : null,
  value_bool: typeof v === 'boolean' ? v : null,
});
const caps: Cap[] = [
  c('wx', 'measure_temperature', 1.7),
  c('s1', 'measure_temperature', 22), c('s1', 'measure_humidity', 40), c('s1', 'alarm_contact', false),
  c('p1', 'measure_temperature', 35.5), c('p1', 'measure_power', 13.06),
  c('l1', 'onoff', true), c('l1', 'dim', 0.65), c('l2', 'onoff', false),
  c('old', 'onoff', true),
  c('s2', 'measure_temperature', 24.1), c('s2', 'measure_humidity', 36), c('s2', 'measure_battery', 12),
];

test('rumstemperatur räknas bara från sensorer', () => {
  const v = buildHome(zones, devices, caps).rooms.find((r) => r.id === 'v')!;
  assert.equal(v.temp, 22);
});

test('luftfuktighet bara i våtrum', () => {
  const rooms = buildHome(zones, devices, caps).rooms;
  assert.equal(rooms.find((r) => r.id === 'v')!.humidity, null);
  assert.equal(rooms.find((r) => r.id === 'b')!.humidity, 36);
});

test('översikt: ute, lampor, effekt, batteri, rum utan enheter döljs', () => {
  const h = buildHome(zones, devices, caps);
  assert.equal(h.outdoorTemp, 1.7);
  assert.equal(h.lightsOn, 1);
  assert.equal(h.lightsTotal, 2);
  assert.equal(h.powerW, 13.1);
  assert.equal(h.lowBattery, 1);
  assert.equal(h.doorsTotal, 1);
  assert.equal(h.online, 6);
  assert.deepEqual(h.rooms.map((r) => r.id), ['v', 'b']);
  assert.deepEqual(h.rooms[0].lights.map((l) => [l.name, l.on, l.dim]), [['Golv', false, null], ['Tak', true, 65]]);
});

test('moods per rum, sorterade', () => {
  const h = buildHome(zones, devices, caps, [
    { id: 'm2', name: 'Mys', zone_id: 'v' }, { id: 'm1', name: 'Film', zone_id: 'v' }, { id: 'm3', name: 'Bad', zone_id: 'b' },
  ]);
  assert.deepEqual(h.rooms[0].moods.map((m) => m.name), ['Film', 'Mys']);
  assert.deepEqual(h.rooms[1].moods.map((m) => m.name), ['Bad']);
});

test('favoritmoods med rumsnamn, hela hemmet utan rum', () => {
  const h = buildHome(zones, devices, caps, [
    { id: 'm1', name: 'Film', zone_id: 'v', favorite: true }, { id: 'm2', name: 'Natt', zone_id: 'root', favorite: true }, { id: 'm3', name: 'Bad', zone_id: 'b' },
  ]);
  assert.deepEqual(h.favoriteMoods, [{ id: 'm2', name: 'Natt', room: null }, { id: 'm1', name: 'Film', room: 'Vardagsrum' }]);
});

test('ikoner och färgskala', () => {
  assert.equal(iconFor('Kök'), 'pot');
  assert.equal(iconFor('Molly'), 'bed');
  assert.equal(heatColor(21), '#BFF0D4');
  assert.equal(heatColor(null), '#9AA1B5');
  assert.equal(fmtTemp(22), '22,0°');
});

test('batterilista, dörrar/fönster och enheter som inte svarar', () => {
  const now = Date.parse('2026-11-11T12:00:00Z');
  const zs: Zone[] = [{ id: 'r', name: 'Hem', parent_id: null }, { id: 'k', name: 'Kontor', parent_id: 'r' }];
  const ds: Device[] = [
    { id: 'w', name: 'Kontor Fönster 1', zone_id: 'k', class: 'sensor', available: true },
    { id: 'e', name: 'Entredörr', zone_id: 'k', class: 'sensor', available: true },
    { id: 't', name: 'Temp', zone_id: 'k', class: 'sensor', available: true },
    { id: 'x', name: 'Borta', zone_id: 'k', class: 'sensor', available: false },
  ];
  const cs: Cap[] = [
    { device_id: 'w', capability_id: 'alarm_contact', value_num: null, value_bool: true },
    { device_id: 'e', capability_id: 'alarm_contact', value_num: null, value_bool: false },
    { device_id: 't', capability_id: 'measure_battery', value_num: 3, value_bool: null, last_updated: '2020-01-01T00:00:00Z' },
    { device_id: 't', capability_id: 'measure_temperature', value_num: 21, value_bool: null, last_updated: '2026-11-08T12:00:00Z' },
    { device_id: 'w', capability_id: 'measure_battery', value_num: 90, value_bool: null, last_updated: '2026-11-11T11:00:00Z' },
  ];
  const h = buildHome(zs, ds, cs, [], now);
  assert.deepEqual(h.lowBatteryList.map((b) => [b.name, b.level, b.room]), [['Temp', 3, 'Kontor']]);
  assert.deepEqual(h.openings.map((o) => [o.name, o.kind, o.open]), [['Kontor Fönster 1', 'window', true], ['Entredörr', 'door', false]]);
  assert.deepEqual(h.silent.map((s) => [s.name, s.reason]), [['Borta', 'offline'], ['Temp', 'stale']]);
});

test('regnvarning kräver nederbörd och öppet fönster', async () => {
  const { rainWarning } = await import('./alerts.ts');
  const w = { current: { time: 1, symbol: 'rain', precip: 1, temp: 2 }, nextPrecip: { time: 2, symbol: 'rain', precip: 1, temp: 2 }, rainSoon: true, hours: [] };
  const win = { id: 'w', name: 'Fönster', room: 'Kontor', open: true, kind: 'window' as const };
  const door = { ...win, id: 'd', kind: 'door' as const };
  assert.equal(rainWarning(w, [win])!.at, 2);
  assert.equal(rainWarning(w, [door]), null);
  assert.equal(rainWarning({ ...w, rainSoon: false }, [win]), null);
  assert.equal(rainWarning(null, [win]), null);
});

test('fuktvarning från 70 %', async () => {
  const { humidityWarnings } = await import('./alerts.ts');
  const r = (name: string, humidity: number | null) => ({ id: name, name, icon: 'drop' as const, temp: 22, tempTrend: null, tempStale: false, tempAt: null, humidity, humidityTrend: null, lux: null, lights: [], lightsOn: 0, sensors: [], moods: [], deviceCount: 1 });
  assert.deepEqual(humidityWarnings([r('Badrum', 74), r('Toa', 55), r('Kök', null)]).map((x) => x.name), ['Badrum']);
});

test('temperaturer äldre än 5 dagar räknas inte, rummet blir ej nåbart', () => {
  const now = Date.parse('2026-11-11T12:00:00Z');
  const zs: Zone[] = [{ id: 'r', name: 'Hem', parent_id: null }, { id: 'a', name: 'A', parent_id: 'r' }, { id: 'b', name: 'B', parent_id: 'r' }];
  const ds: Device[] = [
    { id: 'old', name: 'Gammal', zone_id: 'a', class: 'sensor', available: true },
    { id: 'new', name: 'Ny', zone_id: 'b', class: 'sensor', available: true },
    { id: 'old2', name: 'Gammal 2', zone_id: 'b', class: 'sensor', available: true },
  ];
  const t = (device_id: string, v: number, last_updated: string): Cap => ({ device_id, capability_id: 'measure_temperature', value_num: v, value_bool: null, last_updated });
  const h = buildHome(zs, ds, [t('old', 26.8, '2026-07-01T00:00:00Z'), t('new', 21, '2026-11-11T11:00:00Z'), t('old2', 30, '2026-10-01T00:00:00Z')], [], now);
  const a = h.rooms.find((r) => r.id === 'a')!, b = h.rooms.find((r) => r.id === 'b')!;
  assert.deepEqual([a.temp, a.tempStale], [null, true]);
  assert.deepEqual([b.temp, b.tempStale], [21, false]);
  assert.equal(fmtTemp(a.temp, a.tempStale), 'Ej nåbar');
});

test('SMHI: timmen räknas från intervallets start, symbol i MET-format med dag/natt', async () => {
  const { parseSmhi, summarizeWeather } = await import('./weather.ts');
  const json = { timeSeries: [
    { time: '2026-11-12T12:00:00Z', intervalParametersStartTime: '2026-11-12T11:00:00Z', data: { symbol_code: 3, air_temperature: 5, precipitation_amount_mean_deterministic: 0 } },
    { time: '2026-11-12T13:00:00Z', intervalParametersStartTime: '2026-11-12T12:00:00Z', data: { symbol_code: 18, air_temperature: 5, precipitation_amount_mean_deterministic: 0.4 } },
    { time: '2026-11-12T23:00:00Z', intervalParametersStartTime: '2026-11-12T22:00:00Z', data: { symbol_code: 1, air_temperature: 1 } },
    { time: '2026-11-14T00:00:00Z', intervalParametersStartTime: '2026-11-13T12:00:00Z', data: { symbol_code: 5 } },
  ] };
  const h = parseSmhi(json, (ms) => new Date(ms).getUTCHours() < 15);
  assert.deepEqual(h.map((x) => [new Date(x.time).toISOString().slice(11, 16), x.symbol]), [['11:00', 'partlycloudy_day'], ['12:00', 'lightrain'], ['22:00', 'clearsky_night']]);
  const w = summarizeWeather(h, Date.parse('2026-11-12T11:20:00Z'))!;
  assert.equal(w.nextPrecip!.time, Date.parse('2026-11-12T12:00:00Z'));
  assert.equal(w.rainSoon, true);
});

test('väderstation: vind, by, riktning och vägyta', async () => {
  const { compass } = await import('./home.ts');
  const h = buildHome(zones, devices, [...caps, c('wx', 'measure_wind_strength', 1), c('wx', 'measure_gust_strength', 2.2), c('wx', 'measure_wind_angle', 157), c('wx', 'measure_temperature.surface', 4.2)]);
  assert.deepEqual(h.station, { wind: 1, gust: 2.2, dir: 'SSO', road: 4.2 });
  assert.equal(buildHome(zones, devices, caps).station, null);
  assert.deepEqual([compass(0), compass(350), compass(270)], ['N', 'N', 'V']);
});

test('väderstation äldre än 4 tim: ej tillgänglig; en rörlig mätare räcker för att stationen lever', () => {
  const now = Date.parse('2026-11-12T12:00:00Z');
  const t = (id: string, v: number, at: string): Cap => ({ device_id: 'wx', capability_id: id, value_num: v, value_bool: null, last_updated: at });
  const old = buildHome(zones, devices, [t('measure_temperature', 4, '2026-11-12T07:00:00Z'), t('measure_wind_strength', 1, '2026-11-12T06:00:00Z')], [], now);
  assert.deepEqual([old.outdoorTemp, old.outdoorStale, old.station], [null, true, null]);
  const alive = buildHome(zones, devices, [t('measure_temperature', 4, '2026-11-12T11:30:00Z'), t('measure_wind_strength', 1, '2026-11-12T03:00:00Z')], [], now);
  assert.deepEqual([alive.outdoorTemp, alive.outdoorStale, alive.station?.wind], [4, false, 1]);
});

test('temperaturtrend: upp/ned över gränsen, annars ingen', () => {
  const h = buildHome(zones, devices, caps, [], Date.now(), { s1: 0.5, s2: -0.1, wx: -0.8 });
  assert.equal(h.rooms.find((r) => r.id === 'v')!.tempTrend, 'up');
  assert.equal(h.rooms.find((r) => r.id === 'b')!.tempTrend, null);
  assert.equal(h.outdoorTrend, 'down');
  assert.equal(buildHome(zones, devices, caps).outdoorTrend, null);
});

test('SMHI dygn: från i morgon, min/max, summerad nederbörd, symbol nära kl 13', async () => {
  const { smhiDays } = await import('./weather.ts');
  const p = (time: string, temp: number, code: number, precip = 0) => ({ time, data: { air_temperature: temp, symbol_code: code, precipitation_amount_mean_deterministic: precip } });
  const json = { timeSeries: [
    p('2026-11-12T12:00:00Z', 5, 1),
    p('2026-11-13T06:00:00Z', 1, 5, 0.5), p('2026-11-13T12:00:00Z', 6, 19, 2), p('2026-11-13T18:00:00Z', 3, 6, 0.4),
    p('2026-11-14T12:00:00Z', 2, 2),
  ] };
  const d = smhiDays(json, Date.parse('2026-11-12T09:00:00Z'));
  assert.deepEqual(d.map((x) => [x.date, x.min, x.max, x.precip, x.symbol]), [
    ['2026-11-13', 1, 6, 2.9, 'rain'], ['2026-11-14', 2, 2, 0, 'fair_day'],
  ]);
});

test('SMHI tio dygn: sex timmars steg, nederbörden på rätt dygn, ungefärligt och halvt sista dygn bort', async () => {
  const { smhiDays } = await import('./weather.ts');
  const t0 = Date.parse('2026-12-27T00:00:00Z');
  const timeSeries = Array.from({ length: 48 }, (_, i) => {
    const end = t0 + i * 6 * 3600_000;
    return { time: new Date(end).toISOString(), intervalParametersStartTime: new Date(end - 6 * 3600_000).toISOString(), data: { air_temperature: i % 4, symbol_code: 5, precipitation_amount_mean_deterministic: new Date(end).toISOString().startsWith('2026-12-29T00') ? 3 : 0 } };
  });
  const d = smhiDays({ timeSeries }, Date.parse('2026-12-27T09:00:00Z'));
  assert.equal(d.length, 10);
  assert.deepEqual([d[0].date, d[9].date], ['2026-12-28', '2027-01-06']);
  assert.deepEqual([d[0].precip, d[1].precip], [3, 0]); // 28 dec 19 till 29 dec 01 svensk tid
  assert.ok(d.every((x) => x.rough));
  assert.equal(smhiDays({ timeSeries: timeSeries.slice(0, 9) }, Date.parse('2026-12-27T09:00:00Z')).length, 1); // 29 dec har bara kl 01
});

test('närvaro från Smart Presence (capability presence)', () => {
  const ds: Device[] = [...devices, { id: 'pf', name: 'Fredrik ', zone_id: 'root', class: 'sensor', available: true }, { id: 'pm', name: 'Molly', zone_id: 'root', class: 'sensor', available: true }];
  const h = buildHome(zones, ds, [...caps, c('pf', 'presence', true), c('pm', 'presence', false)]);
  assert.deepEqual(h.people.map((p) => [p.name, p.present]), [['Fredrik', true], ['Molly', false]]);
});

test('senast sedd: i dag, i går, äldre', async () => {
  const { seenAgo } = await import('./time.ts');
  const now = Date.parse('2026-11-12T12:00:00Z');
  assert.equal(seenAgo('2026-11-12T06:19:00Z', now), '07:19');
  assert.equal(seenAgo('2026-11-11T21:10:00Z', now), 'i går 22:10');
  assert.equal(seenAgo('2026-07-25T07:45:00Z', now), '25 juli');
});

test('närvaro äldre än 4 veckor visas inte', () => {
  const now = Date.parse('2026-11-12T12:00:00Z');
  const ds: Device[] = [{ id: 'a', name: 'Fredrik', zone_id: 'root', class: 'sensor', available: true }, { id: 'b', name: 'Felix', zone_id: 'root', class: 'sensor', available: true }];
  const p = (id: string, v: boolean, at: string): Cap => ({ device_id: id, capability_id: 'presence', value_num: null, value_bool: v, last_updated: at });
  const h = buildHome(zones, ds, [p('a', false, '2026-11-12T06:19:00Z'), p('b', false, '2026-07-25T07:45:00Z')], [], now);
  assert.deepEqual(h.people.map((x) => x.name), ['Fredrik']);
});

test('närvarotidslinje: tid hemma, bara personer med ändring eller hemma nu', async () => {
  const { buildPresence } = await import('./timeline.ts');
  const since = Date.parse('2026-11-12T00:00:00Z'), now = Date.parse('2026-11-12T12:00:00Z');
  const ds: Device[] = ['a', 'b', 'c'].map((id) => ({ id, name: id.toUpperCase(), zone_id: 'root', class: 'sensor', available: true }));
  const rows = [
    { device_id: 'a', ts: '2026-11-12T00:00:00.000Z', value: 1 }, { device_id: 'a', ts: '2026-11-12T06:00:00Z', value: 0 },
    { device_id: 'b', ts: '2026-11-12T00:00:00.000Z', value: 0 },
    { device_id: 'c', ts: '2026-11-12T00:00:00.000Z', value: 1 },
  ];
  const [g] = buildPresence(rows, ds, since, now);
  assert.equal(g.name, 'Närvaro');
  assert.deepEqual(g.lamps.map((l) => [l.name, l.onMinutes, l.onNow]), [['A', 360, false], ['C', 720, true]]);
});

test('bakgrund: mjuk övertoning mellan dag, skymning och natt', async () => {
  const { phaseWeights, skyState } = await import('./sky.ts');
  assert.deepEqual(phaseWeights(20), { day: 1, night: 0, dusk: 0 });
  assert.deepEqual(phaseWeights(0), { day: 0, night: 0, dusk: 1 });
  assert.deepEqual(phaseWeights(-20), { day: 0, night: 1, dusk: 0 });
  const w = phaseWeights(6);
  assert.equal(Math.round((w.day + w.dusk + w.night) * 100), 100);
  assert.equal(skyState({ symbol: 'rainandthunder', precip: 2 }).thunder, 0.5);
  assert.equal(skyState(null).condition, 'clear');
});

test('effekt: uppmätt i första hand, annars Homeys uppskattning', () => {
  const h = buildHome(zones, devices, [...caps, c('l1', 'measure_power.homey', 8), c('p1', 'measure_power.homey', 99)]);
  assert.equal(h.powerW, 21.1); // 13,06 uppmätt (p1) + 8 uppskattat (l1); p1:s uppskattning ignoreras
  assert.deepEqual([h.powerMeters, h.powerEstimated], [1, 1]);
});

test('fukttrend: badrum med stigande fukt senaste timmen', () => {
  const zones = [{ id: 'root', name: 'Hem', parent_id: null }, { id: 'b', name: 'Badrum', parent_id: 'root' }];
  const devices = [{ id: 's', name: 'Sensor', zone_id: 'b', class: 'sensor', available: true, driver_id: null }];
  const caps = [{ device_id: 's', capability_id: 'measure_humidity', value_num: 78, value_bool: null, last_updated: null }];
  const room = (tr: Record<string, number>) => buildHome(zones as never, devices as never, caps as never, [], Date.now(), tr).rooms.find((r) => r.id === 'b')!;
  assert.equal(room({ 'h:s': 12 }).humidityTrend, 'up');
  assert.equal(room({ 'h:s': -5 }).humidityTrend, 'down');
  assert.equal(room({ 'h:s': 1 }).humidityTrend, null);
  assert.equal(room({ s: 12 }).humidityTrend, null); // temperaturens trend påverkar inte fukten
});

test('sameRoom: Hue-rum med zonens namn inom parentes hör till zonen', () => {
  assert.equal(sameRoom('Kontor (Wilmer)', 'Wilmer '), true);
  assert.equal(sameRoom('Walkingcloset (Molly)', 'Molly'), true);
  assert.equal(sameRoom('Kontor (Wilmer)', 'Molly'), false);
  assert.equal(sameRoom('Kontor (Wilmer)', 'Kontor'), false);
  assert.equal(sameRoom('Fredrik', 'Fredrik & Ulrika'), true);
  assert.equal(sameRoom(null, 'Molly'), false);
});

test('tempAt är det senaste av färska sensorers tidsstämplar', () => {
  const now = Date.parse('2026-12-15T12:00:00Z');
  const zones = [{ id: 'h', name: 'Hem', parent_id: null }, { id: 'z', name: 'Kök', parent_id: 'h' }];
  const devices = [
    { id: 'a', name: 'A', zone_id: 'z', class: 'sensor', available: true },
    { id: 'b', name: 'B', zone_id: 'z', class: 'sensor', available: true },
  ];
  const cap = (device_id: string, v: number, last_updated: string) => ({ device_id, capability_id: 'measure_temperature', value_num: v, value_bool: null, last_updated });
  const home = buildHome(zones, devices, [cap('a', 20, '2026-12-15T07:00:00Z'), cap('b', 22, '2026-12-15T10:30:00Z')], [], now);
  assert.equal(home.rooms[0].tempAt, '2026-12-15T10:30:00Z');
});
