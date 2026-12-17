import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GarminError, fetchToken, parseActivity, parseSleep, parseSummary, parseToken, pickMetrics, sthlmDate, syncGarmin } from './garmin.ts';

const NOW = new Date('2026-12-17T10:00:00Z');
const json = (b: unknown, status = 200, h: Record<string, string> = {}) => new Response(typeof b === 'string' ? b : JSON.stringify(b), { status, headers: h });
type Call = { url: string; auth: string | null; method: string };
const mock = (route: (url: string, n: number) => Response) => {
  const calls: Call[] = [];
  const f = (async (url: string, init?: RequestInit) => {
    const h = new Headers(init?.headers);
    calls.push({ url, auth: h.get('authorization'), method: init?.method ?? 'GET' });
    return route(url, calls.length);
  }) as unknown as typeof fetch;
  return { f, calls };
};

test('garmin: svensk dag och metodval', () => {
  assert.equal(sthlmDate(new Date('2026-12-16T23:30:00Z')), '2026-12-17');
  assert.equal(sthlmDate(NOW, 3), '2026-12-14');
  assert.deepEqual(pickMetrics(['steps', 'okänt']), ['steps']);
  assert.equal(pickMetrics([]).length, 6);
  assert.equal(pickMetrics(undefined).length, 6);
});

test('garmin: token från JSON eller text, utgång högst 24 h', () => {
  const t = parseToken('{"access_token":"abcdefghijklmnopqrstuvwxyz","expires_in":86400}', NOW);
  assert.equal(t.token, 'abcdefghijklmnopqrstuvwxyz');
  assert.equal(t.exp.getTime(), NOW.getTime() + 86_400_000);
  assert.equal(parseToken('{"accessToken":"abcdefghijklmnopqrstuvwxyz"}', NOW).exp.getTime(), NOW.getTime() + 82_800_000);
  assert.equal(parseToken('abcdefghijklmnopqrstuvwxyz0123', NOW).token, 'abcdefghijklmnopqrstuvwxyz0123');
  assert.throws(() => parseToken('{"x":1}', NOW), GarminError);
});

test('garmin: tolkning av dagsvärden, sömn och aktivitet', () => {
  const sum = parseSummary({ totalSteps: 8123, dailyStepGoal: 10000, restingHeartRate: 52, minHeartRate: 45, maxHeartRate: 130, bodyBatteryMostRecentValue: 61, bodyBatteryHighestValue: 90, averageStressLevel: 31, maxStressLevel: 80 }, new Set(['steps', 'hr', 'bodybattery', 'stress']));
  assert.deepEqual(sum.steps, { n: 8123, goal: 10000 });
  assert.equal(sum.hr?.resting, 52);
  assert.equal(sum.bodyBattery?.now, 61);
  assert.equal(sum.stress?.avg, 31);
  // Bara valda mätvärden; stress -1 = ej mätt.
  assert.deepEqual(Object.keys(parseSummary({ totalSteps: 1, averageStressLevel: -1 }, new Set(['steps', 'stress']))), ['steps']);
  const sl = parseSleep([{ calendarDate: '2026-12-16', sleepTimeSeconds: 0 }, { calendarDate: '2026-12-15', sleepTimeSeconds: 25000, deepSleepSeconds: 5000 }, { calendarDate: '2026-12-17', sleepTimeSeconds: 27000, remSleepSeconds: 6000 }]);
  assert.deepEqual(sl, { date: '2026-12-17', seconds: 27000, deep: undefined, light: undefined, rem: 6000, awake: undefined });
  assert.equal(parseSleep([]), undefined);
  assert.deepEqual(parseActivity([{ activityId: 1, activityName: 'Löpning', activityType: { typeKey: 'running' }, startTimeLocal: '2026-12-17 06:10:00', duration: 1800.5, distance: 5200, calories: 410, averageHR: 150 }]),
    { name: 'Löpning', type: 'running', start: '2026-12-17 06:10:00', durationS: 1800.5, distanceM: 5200, calories: 410, avgHr: 150 });
  assert.equal(parseActivity([]), undefined);
});

test('garmin: tokenanrop med ApiKey-header; ogiltig nyckel och 429', async () => {
  const ok = mock(() => json({ access_token: 'abcdefghijklmnopqrstuvwxyz' }));
  await fetchToken('NYCKEL', NOW, ok.f);
  assert.deepEqual(ok.calls[0], { url: 'https://personal.connectapi.garmin.com/personalapitoken-service/personal-api/personal-api-key/token', auth: 'ApiKey NYCKEL', method: 'POST' });
  await assert.rejects(fetchToken('x', NOW, mock(() => json('', 401)).f), (e: GarminError) => e.kind === 'invalid');
  await assert.rejects(fetchToken('x', NOW, mock(() => json('', 429, { 'retry-after': '120' })).f), (e: GarminError) => e.kind === 'rate' && e.retryAfter === 120);
});

test('garmin: felsvar visas kort och utan nyckel', async () => {
  const r = await syncGarmin({ key: 'HEMLIG-NYCKEL-123456', metrics: [] }, NOW, mock(() => json('Internal error for HEMLIG-NYCKEL-123456 \n details', 500)).f);
  assert.equal(r.status, 'error');
  assert.equal(r.error, 'Token: Garmin svarade 500 (Internal error for *** details)');
});

test('garmin: synk hämtar bara valda anrop, återanvänder giltig token, loggar aldrig nyckeln i felet', async () => {
  const m = mock((url) => url.includes('usersummary') ? json({ totalSteps: 4000 }) : json([]));
  const r = await syncGarmin({ key: 'HEMLIG', token: 'tok-giltig', tokenExp: new Date(NOW.getTime() + 3_600_000), metrics: ['steps'] }, NOW, m.f);
  assert.equal(r.status, 'ok');
  assert.equal(r.token, undefined); // ingen ny token
  assert.equal(r.data?.steps?.n, 4000);
  assert.equal(m.calls.length, 1);
  assert.equal(m.calls[0].auth, 'Bearer tok-giltig');
  assert.match(m.calls[0].url, /calendarDate=2026-12-17$/);
});

test('garmin: ny token när den saknas eller snart går ut; en omförsök vid 401', async () => {
  let tokenCalls = 0;
  const m = mock((url, n) => {
    if (url.includes('personalapitoken')) { tokenCalls++; return json({ access_token: `nyny-token-${tokenCalls}-abcdefghijkl` }); }
    return n === 1 ? json('', 401) : json({ totalSteps: 1 });
  });
  const r = await syncGarmin({ key: 'K', token: 'gammal', tokenExp: new Date(NOW.getTime() + 60_000), metrics: ['steps'] }, NOW, m.f);
  // Token nära utgång förnyas direkt, en gång, och den nya token returneras för lagring.
  assert.equal(r.status, 'ok');
  assert.equal(tokenCalls, 1);
  assert.equal(r.token, 'nyny-token-1-abcdefghijkl');
  // Färsk token som ändå nekas på data: ogiltig nyckel, inget omförsök.
  const denied = await syncGarmin({ key: 'K', metrics: ['steps'] }, NOW, mock((url) => (url.includes('personalapitoken') ? json({ access_token: 'fresh-token-abcdefghijklmnop' }) : json('', 401))).f);
  assert.equal(denied.status, 'invalid');
  const m2 = mock((url, n) => {
    if (url.includes('personalapitoken')) return json({ access_token: 'fresh-token-abcdefghijklmnop' });
    return n === 1 ? json('', 401) : json({ totalSteps: 7 });
  });
  const r2 = await syncGarmin({ key: 'K', token: 'avvisad', tokenExp: new Date(NOW.getTime() + 5 * 3_600_000), metrics: ['steps'] }, NOW, m2.f);
  assert.equal(r2.status, 'ok');
  assert.equal(r2.token, 'fresh-token-abcdefghijklmnop');
  assert.equal(r2.data?.steps?.n, 7);
});

test('garmin: felstatus (ogiltig nyckel, rate limit, serverfel, nät) utan känsliga uppgifter', async () => {
  const inv = await syncGarmin({ key: 'HEMLIG-NYCKEL', metrics: [] }, NOW, mock(() => json('', 403)).f);
  assert.equal(inv.status, 'invalid');
  assert.ok(!JSON.stringify(inv).includes('HEMLIG'));
  const rate = await syncGarmin({ key: 'K', token: 't', tokenExp: new Date(NOW.getTime() + 3_600_000), metrics: ['sleep'] }, NOW, mock(() => json('', 429, { 'retry-after': '900' })).f);
  assert.deepEqual([rate.status, rate.retryAfter], ['error', 900]);
  const srv = await syncGarmin({ key: 'K', token: 't', tokenExp: new Date(NOW.getTime() + 3_600_000), metrics: ['sleep'] }, NOW, mock(() => json('', 500)).f);
  assert.equal(srv.status, 'error');
  const net = await syncGarmin({ key: 'K', metrics: [] }, NOW, (async () => { throw new Error('x'); }) as unknown as typeof fetch);
  assert.deepEqual([net.status, net.error], ['error', 'Kunde inte nå Garmin']);
});
