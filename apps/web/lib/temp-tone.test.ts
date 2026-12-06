import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tempTone } from './temp-tone.ts';

test('temperaturfärg: kallt, neutralt, varmt', () => {
  assert.equal(tempTone(-0.5, 'ute'), 'cold');
  assert.equal(tempTone(0, 'ute'), null);
  assert.equal(tempTone(19.9, 'ute'), null);
  assert.equal(tempTone(20, 'ute'), 'warm');
  assert.equal(tempTone(18.9, 'inne'), 'cold');
  assert.equal(tempTone(22, 'inne'), null);
  assert.equal(tempTone(25, 'inne'), 'warm');
});
