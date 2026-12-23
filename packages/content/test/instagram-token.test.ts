// The brand's Instagram user token, good for about 60 days, is traded for a new one on its first use
// once it is INSTAGRAM_RENEW_MS old (ADR-0090).

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Customer, MetaError, aesGcmVault, type InstagramApp } from '../src/index.ts';
import { INSTAGRAM_RENEW_MS, instagramRenewDue } from '../src/customer.ts';
import { KEY, NO_POSTING, T0, eventsStandIn, sqlite } from './fixtures.ts';

test('a token is due once it is INSTAGRAM_RENEW_MS old, not a moment before, and never with no time kept', () => {
  assert.equal(instagramRenewDue(T0, T0 + INSTAGRAM_RENEW_MS - 1), false);
  assert.equal(instagramRenewDue(T0, T0 + INSTAGRAM_RENEW_MS), true);
  assert.equal(instagramRenewDue(T0, T0 + 2 * INSTAGRAM_RENEW_MS), true);
  assert.equal(instagramRenewDue(undefined, T0 + 10 * INSTAGRAM_RENEW_MS), false);
});

test('a renewal is due well inside the 60 days a long-lived token lasts', () => {
  const sixtyDays = 60 * 24 * 60 * 60_000;
  assert.ok(INSTAGRAM_RENEW_MS < sixtyDays);
  assert.ok(INSTAGRAM_RENEW_MS >= 24 * 60 * 60_000, 'and not more than once a day');
});

/** A brand whose Instagram is read with whatever token it holds, and whose renewals Meta answers with `answer`. */
function brand(answer?: (token: string) => Promise<string>) {
  let now = T0;
  const used: string[] = [];
  const renewed: string[] = [];
  const app: InstagramApp = {
    loginUrl: () => '',
    connect: async () => ({ token: '', id: '', username: '', page: null }),
    ...(answer
      ? {
          renew: async (token: string) => {
            renewed.push(token);
            return answer(token);
          },
        }
      : {}),
    reelComments: async (token) => {
      used.push(token);
      return { reels: 0, comments: [] };
    },
    post: async () => null,
    recent: async () => [],
    threads: async () => [],
    thread: async () => {
      throw new Error('No conversations');
    },
    reply: async () => '',
    ...NO_POSTING,
  };
  const customer = new Customer(sqlite(), {
    vault: aesGcmVault(KEY),
    events: eventsStandIn().events,
    instagram: app,
    now: () => now,
  });
  return {
    customer,
    used,
    renewed,
    later: (ms: number) => {
      now += ms;
    },
  };
}

test('the token is used as it is until it is due, then traded once, and the new one is kept and used', async () => {
  let n = 0;
  const { customer, used, renewed, later } = brand(async () => `fresh-${++n}`);
  await customer.instagramSave('ada', '178', 'acme', 'first');

  later(INSTAGRAM_RENEW_MS - 1);
  await customer.instagramCount();
  assert.deepEqual(renewed, [], 'not due yet');

  later(1);
  await customer.instagramCount();
  await customer.instagramCount();
  assert.deepEqual(renewed, ['first'], 'traded once, then the new one counts from now');
  assert.deepEqual(used, ['first', 'fresh-1', 'fresh-1']);

  later(INSTAGRAM_RENEW_MS);
  await customer.instagramCount();
  assert.deepEqual(renewed, ['first', 'fresh-1'], 'the kept token is the one traded next');
  assert.equal(used.at(-1), 'fresh-2');
});

test('Meta refusing the trade leaves the token as it was, and the next use tries again', async () => {
  let refuse = true;
  const { customer, used, renewed, later } = brand(async (token) => {
    if (refuse) throw new MetaError('Error validating access token', 190);
    return `${token}+`;
  });
  await customer.instagramSave('ada', '178', 'acme', 'first');
  later(INSTAGRAM_RENEW_MS);
  await customer.instagramCount();
  assert.deepEqual(used, ['first']);
  refuse = false;
  await customer.instagramCount();
  assert.deepEqual(renewed, ['first', 'first']);
  assert.deepEqual(used, ['first', 'first+']);
});

test('an error that is not Meta refusing stops the read rather than hiding a fault', async () => {
  const { customer, later } = brand(async () => {
    throw new TypeError('broken');
  });
  await customer.instagramSave('ada', '178', 'acme', 'first');
  later(INSTAGRAM_RENEW_MS);
  await assert.rejects(customer.instagramCount(), TypeError);
});

test('disconnecting forgets when the token was made, so a connection made again counts from its own start', async () => {
  const { customer, renewed, later } = brand(async (t) => `${t}+`);
  await customer.instagramSave('ada', '178', 'acme', 'first');
  later(INSTAGRAM_RENEW_MS - 1);
  await customer.instagramDisconnect();
  await customer.instagramSave('ada', '178', 'acme', 'second');
  later(1);
  await customer.instagramCount();
  assert.deepEqual(renewed, [], 'the second connection is one millisecond old');
});

test('a connection whose Meta app cannot renew keeps using its token', async () => {
  const { customer, used, later } = brand();
  await customer.instagramSave('ada', '178', 'acme', 'first');
  later(INSTAGRAM_RENEW_MS);
  await customer.instagramCount();
  assert.deepEqual(used, ['first']);
});
