import assert from 'node:assert/strict';
import { test } from 'node:test';
import { referralCode, resolve, type Resolved } from '@cmokit/config';
import {
  createEdge,
  type AnalyticsEvent,
  type CapturedLead,
  type Lifecycle,
} from '../src/index.ts';

const BROWSER = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 15_0) AppleWebKit/605.1.15 Safari/605.1.15';

const config = resolve({
  analytics: { posthog: { key: 'phc_test' } },
  experiments: [
    { flag: 'landing', path: '/', variants: { b: '/b/' }, goal: 'signup', status: 'running' },
  ],
  messaging: {
    from: 'hello@site.example',
    address: '1 Main St',
    sendgrid: { unsubscribeGroup: 42 },
  },
  sequences: [
    {
      name: 'welcome',
      start: 'signup',
      stop: ['trial_started'],
      messages: [{ template: 'welcome', after: '0m' }],
    },
  ],
});

function setup(
  withLifecycle = true,
  site: Resolved = config,
  referer = 'https://site.example/?utm_source=news&plan=pro',
) {
  const events: AnalyticsEvent[] = [];
  const captured: CapturedLead[] = [];
  const later: string[] = [];
  const forwarded: string[] = [];
  const work: Promise<unknown>[] = [];
  const lifecycle: Lifecycle = {
    capture: async (lead) => {
      captured.push(lead);
      return `lead-${lead.email.split('@')[0]!.toLowerCase()}`;
    },
    event: async (key, name) => void later.push(`${key}:${name}`),
    forward: async (request) => {
      forwarded.push(new URL(request.url).pathname);
      return new Response('from the lifecycle');
    },
  };
  const handle = createEdge({
    config: site,
    origin: async () => new Response('page', { headers: { 'content-type': 'text/html' } }),
    tools: {
      experiments: { variantFor: async () => 'b' },
      analytics: { capture: async (e) => void events.push(e), relay: async () => new Response() },
      ...(withLifecycle ? { lifecycle } : {}),
    },
    background: (p) => void work.push(p),
  });
  return {
    events,
    captured,
    later,
    forwarded,
    async convert(body: object, cookie = 'cmokit_id=v1; cmokit_x_landing=b') {
      const response = await handle(
        new Request('https://site.example/_cmokit/convert', {
          method: 'POST',
          headers: { 'user-agent': BROWSER, cookie, referer, 'content-type': 'application/json' },
          body: JSON.stringify(body),
        }),
      );
      await Promise.all(work);
      return response;
    },
    get: (path: string) =>
      handle(new Request(`https://site.example${path}`, { headers: { 'user-agent': BROWSER } })),
  };
}

test('a conversion with an address captures a lead with its variant and channel, and remembers it', async () => {
  const edge = setup();
  const response = await edge.convert({ name: 'signup', email: ' Ada@Example.com ' });
  assert.equal(response.status, 204);
  const key = 'lead-ada';
  assert.deepEqual(edge.captured, [
    {
      email: 'Ada@Example.com',
      visitor: 'v1',
      event: 'signup',
      origin: 'https://site.example',
      properties: {
        '$feature/landing': 'b',
        $current_url: 'https://site.example/',
        utm_source: 'news',
      },
    },
  ]);
  assert.match(
    response.headers.get('set-cookie') ?? '',
    new RegExp(`^cmokit_lead=${key};[^,]*; HttpOnly`),
    'the lead keeps the key the lifecycle answered with, out of the page scripts reach',
  );
  assert.deepEqual(edge.events[0]!.properties.$set, { email: 'Ada@Example.com' });
  assert.equal(edge.events[0]!.properties.utm_source, 'news');
});

test("a conversion carries the first arrival's parameters, wherever on the site it happens", async () => {
  const edge = setup();
  await edge.convert(
    { name: 'pricing_viewed' },
    'cmokit_id=v1; cmokit_from=utm_source%3Dreel%26utm_content%3Dp1',
  );
  assert.equal(edge.events[0]!.properties.utm_source, 'reel');
  assert.equal(edge.events[0]!.properties.utm_content, 'p1');
});

test("joining the waitlist captures a lead with no sequence and answers with the person's referral link", async () => {
  const waitlisted = resolve({
    analytics: { posthog: { key: 'phc_test' } },
    messaging: {
      from: 'hello@site.example',
      address: '1 Main St',
      sendgrid: { unsubscribeGroup: 42 },
    },
    waitlist: { event: 'waitlist_joined', template: 'in', link: 'https://app.site.example/start' },
  });
  const edge = setup(true, waitlisted);
  const response = await edge.convert(
    { name: 'waitlist_joined', email: 'ada@example.com' },
    'cmokit_id=v1; cmokit_from=ref%3Dfriend1',
  );
  assert.equal(response.status, 200);
  const key = 'lead-ada';
  const { referral } = (await response.json()) as { referral: string };
  assert.equal(
    referral,
    `https://site.example/?utm_source=news&plan=pro&ref=${await referralCode(key)}`,
    'the link keeps every query parameter of the page the person joined on',
  );
  assert.equal(edge.captured.length, 1);
  assert.equal(
    edge.captured[0]!.properties.ref,
    'friend1',
    'the code the person arrived with goes to the lifecycle',
  );
});

test('a referral link replaces the code the person arrived with and drops the fragment', async () => {
  const waitlisted = resolve({
    analytics: { posthog: { key: 'phc_test' } },
    messaging: {
      from: 'hello@site.example',
      address: '1 Main St',
      sendgrid: { unsubscribeGroup: 42 },
    },
    waitlist: { event: 'waitlist_joined', template: 'in', link: 'https://app.site.example/start' },
  });
  const edge = setup(
    true,
    waitlisted,
    'https://site.example/beta?ref=friend1&utm_campaign=launch#join',
  );
  const response = await edge.convert({ name: 'waitlist_joined', email: 'ada@example.com' });
  const { referral } = (await response.json()) as { referral: string };
  const code = await referralCode('lead-ada');
  assert.equal(referral, `https://site.example/beta?ref=${code}&utm_campaign=launch`);
});

test('a later conversion by the lead may end its sequence; others are only recorded', async () => {
  const edge = setup();
  await edge.convert({ name: 'trial_started' }, 'cmokit_id=v1; cmokit_lead=k1');
  await edge.convert({ name: 'pricing_viewed' }, 'cmokit_id=v1; cmokit_lead=k1');
  await edge.convert({ name: 'trial_started' }, 'cmokit_id=v1');
  assert.deepEqual(edge.later, ['k1:trial_started']);
  assert.equal(edge.events.length, 3);
});

test('no lead is captured without an address, for an event that starts no sequence, or without a lifecycle', async () => {
  const edge = setup();
  await edge.convert({ name: 'signup' });
  await edge.convert({ name: 'signup', email: 'not-an-address' });
  await edge.convert({ name: 'webinar', email: 'ada@example.com' });
  assert.deepEqual(edge.captured, []);
  const without = setup(false);
  const response = await without.convert({ name: 'signup', email: 'ada@example.com' });
  assert.equal(response.headers.get('set-cookie'), null);
});

test("only the lifecycle's public routes, its unsubscribes, the sender's and payment processor's events and the waitlist, are passed on", async () => {
  const edge = setup();
  assert.equal(
    await (await edge.get('/_cmokit/leads/unsubscribe?s=welcome&l=k&t=t')).text(),
    'from the lifecycle',
  );
  assert.equal((await edge.get('/_cmokit/leads/events')).status, 200);
  assert.equal((await edge.get('/_cmokit/leads/anything')).status, 404);
  assert.equal((await edge.get('/_cmokit/subscriptions/events')).status, 200);
  assert.equal((await edge.get('/_cmokit/subscriptions/anything')).status, 404);
  assert.equal((await edge.get('/_cmokit/waitlist')).status, 200);
  assert.equal((await edge.get('/_cmokit/waitlist/activate')).status, 200);
  assert.equal((await edge.get('/_cmokit/waitlist/anything')).status, 404);
  assert.deepEqual(edge.forwarded, [
    '/_cmokit/leads/unsubscribe',
    '/_cmokit/leads/events',
    '/_cmokit/subscriptions/events',
    '/_cmokit/waitlist',
    '/_cmokit/waitlist/activate',
  ]);
  assert.equal((await setup(false).get('/_cmokit/leads/unsubscribe')).status, 404);
});

test("CMOKit's own routes answer 502 when the tool behind them fails, while a site's page falls back to the site", async () => {
  const reached: string[] = [];
  const handle = createEdge({
    config,
    origin: async (request) => {
      const path = new URL(request.url).pathname;
      reached.push(path);
      if (path === '/b/') throw new Error('down');
      return new Response('page', { headers: { 'content-type': 'text/html' } });
    },
    tools: {
      experiments: { variantFor: async () => 'b' },
      analytics: {
        capture: async () => undefined,
        relay: async () => {
          throw new Error('down');
        },
      },
      lifecycle: {
        capture: async () => {
          throw new Error('down');
        },
        event: async () => undefined,
        forward: async () => {
          throw new Error('down');
        },
      },
    },
    background: () => undefined,
  });
  const waitlist = await handle(
    new Request('https://site.example/_cmokit/waitlist', {
      headers: { authorization: 'Bearer waitlist-key' },
    }),
  );
  assert.equal(waitlist.status, 502);
  assert.equal(await waitlist.text(), 'Bad gateway');
  assert.equal((await handle(new Request('https://site.example/_cmokit/a/e'))).status, 502);
  assert.deepEqual(reached, []);

  const page = await handle(
    new Request('https://site.example/', {
      headers: {
        'user-agent': BROWSER,
        accept: 'text/html',
        cookie: 'cmokit_id=v1; cmokit_x_landing=b',
      },
    }),
  );
  assert.equal(await page.text(), 'page');
  assert.deepEqual(reached, ['/b/', '/']);
});

test('a lead the lifecycle cannot capture gets no cookie and no referral link, and still converts', async () => {
  const waitlisted = resolve({
    analytics: { posthog: { key: 'phc_test' } },
    messaging: {
      from: 'hello@site.example',
      address: '1 Main St',
      sendgrid: { unsubscribeGroup: 42 },
    },
    waitlist: { event: 'waitlist_joined', template: 'in', link: 'https://app.site.example/start' },
  });
  const handle = createEdge({
    config: waitlisted,
    origin: async () => new Response('page'),
    tools: {
      experiments: { variantFor: async () => 'b' },
      analytics: { capture: async () => undefined, relay: async () => new Response() },
      lifecycle: {
        capture: async () => {
          throw new Error('down');
        },
        event: async () => undefined,
        forward: async () => new Response(),
      },
    },
    background: () => undefined,
  });
  const response = await handle(
    new Request('https://site.example/_cmokit/convert', {
      method: 'POST',
      headers: {
        'user-agent': BROWSER,
        cookie: 'cmokit_id=v1',
        'content-type': 'application/json',
      },
      body: JSON.stringify({ name: 'waitlist_joined', email: 'ada@example.com' }),
    }),
  );
  assert.equal(response.status, 204);
  assert.doesNotMatch(response.headers.get('set-cookie') ?? '', /cmokit_lead/);
});
