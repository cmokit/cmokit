// The operator token (NFR-07): HKDF-SHA-256 of the credential key, worked out here with Node's own
// HKDF from the same key, salt and label, so the expectation follows from the inputs.

import assert from 'node:assert/strict';
import { hkdfSync } from 'node:crypto';
import { test } from 'node:test';
import { operatorToken } from '../src/operator.ts';
import { KEY } from './fixtures.ts';

const expected = (key: string) =>
  Buffer.from(
    hkdfSync('sha256', Buffer.from(key, 'base64'), Buffer.alloc(32), 'cmokit operator token', 32),
  ).toString('base64url');

test("the operator token is HKDF-SHA-256 of the credential key, in base64url, and another key's differs", async () => {
  assert.equal(await operatorToken(KEY), expected(KEY));
  assert.match(await operatorToken(KEY), /^[A-Za-z0-9_-]{43}$/);
  const other = Buffer.alloc(32, 7).toString('base64');
  assert.equal(await operatorToken(other), expected(other));
  assert.notEqual(await operatorToken(other), await operatorToken(KEY));
});

test('a credential key that is not 32 bytes makes no token', async () => {
  await assert.rejects(operatorToken(Buffer.alloc(16).toString('base64')), {
    message: 'The credential key must be 32 bytes, in base64.',
  });
});
