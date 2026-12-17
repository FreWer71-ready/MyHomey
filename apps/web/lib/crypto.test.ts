import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decrypt, encrypt, encryptionConfigured } from './crypto.ts';

const K = Buffer.alloc(32, 7).toString('base64');

test('krypto: rundtur, slumpad iv, bunden till ägaren', () => {
  const a = encrypt('hemlig-nyckel', 'a@x.se|garmin', K);
  assert.match(a, /^v1\.[\w-]+\.[\w-]+\.[\w-]+$/);
  assert.ok(!a.includes('hemlig'));
  assert.notEqual(a, encrypt('hemlig-nyckel', 'a@x.se|garmin', K));
  assert.equal(decrypt(a, 'a@x.se|garmin', K), 'hemlig-nyckel');
  assert.equal(decrypt(a, 'b@x.se|garmin', K), null); // annan ägare
  assert.equal(decrypt(a.slice(0, -2) + 'AA', 'a@x.se|garmin', K), null); // manipulerad
  assert.equal(decrypt(a, 'a@x.se|garmin', Buffer.alloc(32, 8).toString('base64')), null); // fel nyckel
  assert.equal(decrypt(null, 'x', K), null);
  assert.equal(decrypt('skräp', 'x', K), null);
});

test('krypto: nyckeln måste vara 32 byte (base64 eller hex)', () => {
  assert.equal(encryptionConfigured(K), true);
  assert.equal(encryptionConfigured('ab'.repeat(32)), true);
  assert.equal(encryptionConfigured('kort'), false);
  assert.equal(encryptionConfigured(''), false);
  assert.throws(() => encrypt('x', 'y', 'kort'));
});
