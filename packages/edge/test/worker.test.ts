// The Worker adapter (src/worker.ts): it fetches the site from CMOKIT_ORIGIN when that is set, under
// its path, and hands a lead's request to the lifecycle through its binding (ADR-0008).

import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { createWorker } from '../src/worker.ts';

const worker = createWorker({
  analytics: { posthog: { key: 'phc_test' } },
  experiments: [],
});
const waited: Promise<unknown>[] = [];
const ctx = { waitUntil: (work: Promise<unknown>) => void waited.push(work) };

test('with CMOKIT_ORIGIN set, the site is fetched from it, under its path, with the query', async () => {
  const asked: string[] = [];
  const site = createServer((request, response) => {
    asked.push(request.url ?? '');
    response.end('the site');
  });
  await new Promise<void>((done) => site.listen(0, '127.0.0.1', done));
  const address = site.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  try {
    for (const [base, path, expected] of [
      ['', '/pricing?plan=pro', '/pricing?plan=pro'],
      ['/mirror', '/pricing?plan=pro', '/mirror/pricing?plan=pro'],
      ['/mirror/', '/style.css', '/mirror/style.css'],
    ] as const) {
      const response = await worker.fetch(
        new Request(`https://site.example${path}`),
        { CMOKIT_ORIGIN: `http://127.0.0.1:${port}${base}` },
        ctx,
      );
      assert.equal(await response.text(), 'the site', `${base} ${path}`);
      assert.equal(asked.at(-1), expected, `${base} ${path}`);
    }
  } finally {
    await new Promise((done) => site.close(done));
  }
});

test('a lead request is handed to the lifecycle through its binding', async () => {
  const forwarded: string[] = [];
  const LIFECYCLE = {
    fetch: async (input: Request | string) => {
      forwarded.push(typeof input === 'string' ? input : input.url);
      return new Response('from the lifecycle');
    },
  };
  const response = await worker.fetch(
    new Request('https://site.example/_cmokit/leads/unsubscribe?s=welcome&l=k&t=t'),
    { LIFECYCLE },
    ctx,
  );
  assert.equal(await response.text(), 'from the lifecycle');
  assert.deepEqual(forwarded, ['https://site.example/_cmokit/leads/unsubscribe?s=welcome&l=k&t=t']);
});

test("a conversion's lead and later events are posted to the lifecycle's internal addresses, and PostHog being down fails none", async () => {
  const posted: { url: string; body: Record<string, unknown> }[] = [];
  let answer = Response.json({ key: 'k-ada' });
  const LIFECYCLE = {
    fetch: async (input: Request | string, init?: RequestInit) => {
      posted.push({
        url: typeof input === 'string' ? input : input.url,
        body: JSON.parse(typeof init?.body === 'string' ? init.body : '{}'),
      });
      const url = typeof input === 'string' ? input : input.url;
      if (!url.endsWith('/internal/lead')) return new Response(null, { status: 202 });
      return answer;
    },
  };
  // PostHog is outside; what the edge sends it is answered here, so the Worker is made after it.
  const outside = globalThis.fetch;
  const analytics: string[] = [];
  let down = false;
  globalThis.fetch = async (input) => {
    if (down) throw new Error('PostHog is down');
    analytics.push(
      typeof input === 'string' ? input : input instanceof URL ? input.href : input.url,
    );
    return new Response('{}');
  };
  try {
    const site = createWorker({
      analytics: { posthog: { key: 'phc_test' } },
      experiments: [],
      messaging: {
        from: 'hello@site.example',
        address: '1 Main St',
        sendgrid: { unsubscribeGroup: 1 },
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
    const convert = async (body: object, cookie: string) => {
      waited.length = 0;
      const response = await site.fetch(
        new Request('https://site.example/_cmokit/convert', {
          method: 'POST',
          headers: {
            'user-agent': 'Mozilla/5.0 (Macintosh) AppleWebKit/605.1.15 Safari/605.1.15',
            cookie,
            referer: 'https://site.example/',
            'content-type': 'application/json',
          },
          body: JSON.stringify(body),
        }),
        { LIFECYCLE },
        ctx,
      );
      await Promise.all(waited);
      return response;
    };
    const signup = await convert({ name: 'signup', email: 'ada@example.com' }, 'cmokit_id=v1');
    assert.equal(signup.status, 204);
    assert.equal(posted[0]?.url, 'https://lifecycle.internal/internal/lead');
    assert.equal(posted[0]?.body.email, 'ada@example.com');
    assert.equal(posted[0]?.body.key, undefined, 'the edge makes no key of its own');
    const key = 'k-ada';
    assert.match(signup.headers.get('set-cookie') ?? '', /cmokit_lead=k-ada;[^,]*; HttpOnly/);
    await convert({ name: 'trial_started' }, `cmokit_id=v1; cmokit_lead=${key}`);
    assert.deepEqual(posted[1], {
      url: 'https://lifecycle.internal/internal/event',
      body: { key, event: 'trial_started' },
    });
    assert.ok(
      analytics.length > 0 && analytics.every((url) => url.startsWith('https://us.i.posthog.com/')),
      'every event goes to PostHog, answered here',
    );
    down = true;
    const unheard = await convert({ name: 'pricing_viewed' }, `cmokit_id=v1; cmokit_lead=${key}`);
    assert.equal(unheard.status, 204, 'a conversion PostHog cannot hear still succeeds');
    for (const refused of [
      Response.json({}),
      Response.json({ key: 5 }),
      new Response(null, { status: 503 }),
    ]) {
      answer = refused;
      const kept = await convert({ name: 'signup', email: 'bo@example.com' }, 'cmokit_id=v2');
      assert.equal(kept.status, 204, 'a lead the lifecycle does not capture still converts');
      assert.doesNotMatch(kept.headers.get('set-cookie') ?? '', /cmokit_lead/);
    }
  } finally {
    globalThis.fetch = outside;
  }
});
