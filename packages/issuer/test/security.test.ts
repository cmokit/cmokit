// The way a sign-in came in, as its log line names it, and the line itself.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { signInLine, wayIn } from '../src/security.ts';

test("a sign-in's way in is the provider its callback names, email for a code, or its path", () => {
  assert.equal(wayIn({ path: '/callback/:id', params: { id: 'google' } }), 'google');
  assert.equal(
    wayIn({ path: '/oauth2/callback/:providerId', params: { providerId: 'instagram' } }),
    'instagram',
  );
  assert.equal(wayIn({ path: '/sign-in/email-otp', params: {} }), 'email');
  assert.equal(wayIn({ path: '/sign-in/email-otp' }), 'email');
  assert.equal(
    wayIn({ path: '/callback/:id', params: { id: '' } }),
    '/callback/:id',
    'an empty provider names none',
  );
  assert.equal(
    wayIn({ path: '/callback/:id', params: { id: 7 } }),
    '/callback/:id',
    'a provider is text',
  );
  assert.equal(wayIn({ path: '/copy' }), '/copy');
  assert.equal(wayIn({}), 'unknown');
  assert.equal(wayIn(null), 'unknown', 'a session made outside a request');
});

test('a sign-in line names the event, the person, the way in and when, as one JSON line', () => {
  const line = signInLine('p-1', 'google', Date.parse('2026-12-23T08:00:00Z'));
  assert.deepEqual(JSON.parse(line), {
    security: 'sign_in',
    by: 'p-1',
    way: 'google',
    at: '2026-12-23T08:00:00.000Z',
  });
  assert.ok(!line.includes('\n'));
});
