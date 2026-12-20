import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { test } from 'node:test';
import { keySecret, leadKey } from '../src/keys.ts';
import { sqlite } from './fixtures.ts';

test('the secret is made once, from random bytes, and kept', () => {
  const sql = sqlite();
  let made = 0;
  const random = () => {
    made += 1;
    return new Uint8Array(32).fill(made);
  };
  const first = keySecret(sql, random);
  assert.equal(first, '01'.repeat(32));
  assert.equal(keySecret(sql, random), first, 'a second call keeps the first secret');
  assert.equal(made, 1);
  assert.equal(keySecret(sqlite()).length, 64, 'a new store makes its own 32 random bytes');
  assert.notEqual(keySecret(sqlite()), keySecret(sqlite()));
});

test("a lead's key is the HMAC-SHA-256 of their address, trimmed and lowercased, under the secret", async () => {
  const expected = createHmac('sha256', 'secret').update('ada@example.com').digest('hex');
  assert.equal(await leadKey('secret', ' Ada@Example.com '), expected);
  assert.notEqual(await leadKey('another', 'ada@example.com'), expected);
});
