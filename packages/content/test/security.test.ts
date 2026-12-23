// The security events the content server logs: which calls make one, with which ids, and that no
// line carries an address, a name or an invite's link.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { brandEvent, securityLine } from '../src/security.ts';

test('a brand invite made, accepted or cancelled, a user removed and a boost approved each make an event', () => {
  assert.deepEqual(
    brandEvent('inviteCreate', 'acme', ['ada', 'Acme Kitchen'], 'invite-link-secret'),
    {
      security: 'invite_created',
      brand: 'acme',
      by: 'ada',
    },
  );
  assert.deepEqual(
    brandEvent('inviteAccept', 'acme', ['invite-link-secret', 'bob'], { name: null }),
    {
      security: 'invite_accepted',
      brand: 'acme',
      by: 'bob',
    },
  );
  assert.deepEqual(brandEvent('inviteCancel', 'acme', ['ada', 'hash-1'], true), {
    security: 'invite_cancelled',
    brand: 'acme',
    by: 'ada',
    invite: 'hash-1',
  });
  assert.deepEqual(brandEvent('userRemove', 'acme', ['ada', 'bob'], true), {
    security: 'user_removed',
    brand: 'acme',
    by: 'ada',
    person: 'bob',
  });
  assert.deepEqual(brandEvent('boostApprove', 'acme', ['ada', 'B-3'], { boost: {} }), {
    security: 'boost_approved',
    brand: 'acme',
    by: 'ada',
    boost: 'B-3',
  });
});

test('a call that changed nothing, or is no security event, makes none', () => {
  assert.equal(brandEvent('inviteAccept', 'acme', ['used-link', 'bob'], undefined), undefined);
  assert.equal(brandEvent('inviteAccept', 'acme', ['used-link', 'bob'], null), undefined);
  assert.equal(brandEvent('inviteCancel', 'acme', ['ada', 'gone'], false), undefined);
  assert.equal(brandEvent('userRemove', 'acme', ['ada', 'nobody'], false), undefined);
  assert.equal(brandEvent('brandRead', 'acme', ['ada'], {}), undefined);
  assert.equal(
    brandEvent('toString', 'acme', ['ada'], {}),
    undefined,
    'no inherited name is a call',
  );
});

test('an id that is not text is logged as empty, never as whatever was passed', () => {
  assert.deepEqual(brandEvent('inviteCreate', 'acme', [{ email: 'ada@example.com' }], 'x'), {
    security: 'invite_created',
    brand: 'acme',
    by: '',
  });
});

test("an event's line is one JSON object with the event, its ids and when, and none of an invite's secrets", () => {
  const event = brandEvent('inviteCreate', 'acme', ['ada', 'Acme Kitchen'], 'invite-link-secret')!;
  const line = securityLine(event, Date.parse('2026-12-23T08:00:00Z'));
  assert.deepEqual(JSON.parse(line), {
    security: 'invite_created',
    brand: 'acme',
    by: 'ada',
    at: '2026-12-23T08:00:00.000Z',
  });
  assert.ok(!line.includes('invite-link-secret') && !line.includes('Acme Kitchen'));
  assert.ok(!line.includes('\n'), 'one line');
});
