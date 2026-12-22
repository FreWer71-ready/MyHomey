import { test } from 'node:test';
import assert from 'node:assert/strict';
import { focusMemoValue, holdFocus, homeFocus, parseFocusMemo } from './home-focus.ts';

test('fokus på Hem: resa före jobbet före hemma', () => {
  const base = { travelling: false, leaveInMin: null, atWork: false, atHome: false };
  assert.equal(homeFocus(base), null);
  assert.equal(homeFocus({ ...base, atHome: true }), 'hemma');
  assert.equal(homeFocus({ ...base, atHome: true, leaveInMin: 35 }), 'hemma');
  assert.equal(homeFocus({ ...base, atHome: true, leaveInMin: 20 }), 'resa');
  assert.equal(homeFocus({ ...base, atHome: true, leaveInMin: -20 }), 'hemma'); // för sent: inte längre resa
  assert.equal(homeFocus({ ...base, atWork: true }), 'jobb');
  assert.equal(homeFocus({ ...base, atWork: true, travelling: true }), 'resa');
  assert.equal(homeFocus({ ...base, atWork: true, picked: true }), 'resa'); // vald avgång
  assert.equal(homeFocus({ ...base, atHome: true, picked: true }), 'resa');
});

test('tröghet: nytt läge efter 3 min, resa direkt, kakan tolkas', () => {
  const t = 1_000_000_000_000, min = 60_000;
  let m = holdFocus('hemma', null, t);
  assert.equal(m.shown, 'hemma');
  m = holdFocus(null, m, t + min); // lämnar hemmet: håll kvar
  assert.equal(m.shown, 'hemma');
  assert.equal(holdFocus('hemma', m, t + 2 * min).shown, 'hemma'); // tillbaka: inget byte
  m = holdFocus(null, m, t + 2 * min);
  assert.equal(m.shown, 'hemma');
  assert.equal(holdFocus(null, m, t + 4 * min).shown, null); // 3 min i nytt läge: byt
  assert.equal(holdFocus('resa', m, t + 1).shown, 'resa'); // resa direkt
  const v = focusMemoValue({ shown: null, cand: 'jobb', since: t });
  assert.deepEqual(parseFocusMemo(v), { shown: null, cand: 'jobb', since: t });
  assert.equal(parseFocusMemo('x~y~1'), null);
  assert.equal(parseFocusMemo(undefined), null);
});
