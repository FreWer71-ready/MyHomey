import { test } from 'node:test';
import assert from 'node:assert/strict';
import { homeFocus } from './home-focus.ts';

test('fokus på Hem: resa före jobbet före hemma', () => {
  const base = { travelling: false, leaveInMin: null, atWork: false, atHome: false };
  assert.equal(homeFocus(base), null);
  assert.equal(homeFocus({ ...base, atHome: true }), 'hemma');
  assert.equal(homeFocus({ ...base, atHome: true, leaveInMin: 35 }), 'hemma');
  assert.equal(homeFocus({ ...base, atHome: true, leaveInMin: 20 }), 'resa');
  assert.equal(homeFocus({ ...base, atHome: true, leaveInMin: -20 }), 'hemma'); // för sent: inte längre resa
  assert.equal(homeFocus({ ...base, atWork: true }), 'jobb');
  assert.equal(homeFocus({ ...base, atWork: true, travelling: true }), 'resa');
});
