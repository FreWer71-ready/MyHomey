import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tempAlarm, tempTone } from './temp-tone.ts';

test('temperaturfärg: kallt, neutralt, varmt', () => {
  assert.equal(tempTone(-0.5, 'ute'), 'cold');
  assert.equal(tempTone(0, 'ute'), null);
  assert.equal(tempTone(19.9, 'ute'), null);
  assert.equal(tempTone(20, 'ute'), 'warm');
  assert.equal(tempTone(18.9, 'inne'), 'cold');
  assert.equal(tempTone(22, 'inne'), null);
  assert.equal(tempTone(25, 'inne'), 'warm');
});

test('temperaturlarm', () => {
  assert.equal(tempAlarm(-15.5, 'ute'), true);
  assert.equal(tempAlarm(-10, 'ute'), false);
  assert.equal(tempAlarm(30, 'ute'), true);
  assert.equal(tempAlarm(9.9, 'inne'), true);
  assert.equal(tempAlarm(24, 'inne'), false);
});
