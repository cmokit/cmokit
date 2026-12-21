import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { test } from 'node:test';
import {
  createLifecycleWorker,
  type DurableObjectState,
  type LifecycleEnv,
} from '../src/worker.ts';
import type { Sql } from '../src/sql.ts';
import { CONFIG, TEMPLATES, sqlite } from './fixtures.ts';

/** A statement's parameter, as the lifecycle's objects only ever pass. */
function value(param: unknown): string | number | null {
  if (param === null || typeof param === 'string' || typeof param === 'number') return param;
  throw new Error(`a ${typeof param} parameter, which the lifecycle never passes`);
}

/**
 * The lifecycle Worker over a stand-in for its Durable Object namespace, each object on Node's SQLite,
 * with SendGrid and PostHog answered here.
 */
function setup(env: Partial<LifecycleEnv> = {}) {
  const { worker, Lead } = createLifecycleWorker(
    {
      ...CONFIG,
      waitlist: {
        event: 'waitlist_joined',
        template: 'in',
        link: 'https://app.site.example/start',
      },
    },
    { ...TEMPLATES, in: '---\nsubject: You are in\n---\nStart here: [your account]({{link}}).' },
  );
  const stores = new Map<string, Sql>();
  const objects = new Map<string, InstanceType<typeof Lead>>();
  const alarms = new Map<string, number | null>();
  const all: LifecycleEnv = {
    ...env,
    LEADS: {
      idFromName: (name) => name,
      get: (id) => ({
        fetch: async (input, init) => {
          const name = String(id);
          if (!objects.has(name)) {
            const sql = sqlite();
            stores.set(name, sql);
            const ctx: DurableObjectState = {
              storage: {
                sql: {
                  exec: (query, ...params) => ({
                    toArray: () => sql.all(query, ...params.map(value)),
                  }),
                },
                setAlarm: async (at) => void alarms.set(name, at),
                deleteAlarm: async () => void alarms.set(name, null),
              },
            };
            objects.set(name, new Lead(ctx, all));
          }
          return objects.get(name)!.fetch(new Request(input, init));
        },
      }),
    },
  };
  const post = (path: string, body: object) =>
    worker.fetch(
      new Request(`https://lifecycle.internal${path}`, {
        method: 'POST',
        body: JSON.stringify(body),
      }),
      all,
    );
  const capture = async (email: string, event = 'waitlist_joined') => {
    const response = await post('/internal/lead', {
      email,
      visitor: 'v1',
      event,
      origin: 'https://site.example/join',
    });
    const { key }: { key: string } = await response.json();
    return key;
  };
  const lead = (name: string) => stores.get(name)?.all('SELECT * FROM lead')[0];
  return { worker, env: all, post, capture, stores, objects, alarms, lead };
}

const SENDGRID = 'api.sendgrid.com';
const mailed = (url: URL) => url.host === SENDGRID && url.pathname === '/v3/mail/send';

/** Answers SendGrid and PostHog here, and records what was sent to each. */
async function outside<T>(work: (sent: URL[]) => Promise<T>): Promise<T> {
  const before = globalThis.fetch;
  const sent: URL[] = [];
  globalThis.fetch = async (input) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    sent.push(url);
    return url.host === SENDGRID ? new Response(null, { status: 202 }) : new Response('{}');
  };
  try {
    return await work(sent);
  } finally {
    globalThis.fetch = before;
  }
}

test("a lead's key is made under a secret the lifecycle keeps in its own object, the same for the same address", async () => {
  await outside(async () => {
    const lc = setup();
    const ada = await lc.capture('Ada@Example.com');
    assert.equal(await lc.capture('ADA@example.com'), ada);
    assert.notEqual(await lc.capture('bo@example.com'), ada);
    assert.deepEqual([...lc.stores.keys()].toSorted(), ['keys', 'waitlist']);
    const [row] = lc.stores.get('keys')!.all('SELECT value FROM secret');
    const secret = row?.value;
    assert.ok(typeof secret === 'string' && secret.length === 64, 'a 32-byte secret, kept');
    assert.equal(ada, createHmac('sha256', secret).update('ada@example.com').digest('hex'));
  });
});

test("a lead's object sends their sequence on its alarm, and a later conversion stops it", async () => {
  await outside(async (sent) => {
    const lc = setup({ SENDGRID_API_KEY: 'SG.test' });
    const key = await lc.capture('ada@example.com', 'signup');
    const name = `welcome:${key}`;
    assert.equal(lc.lead(name)?.state, 'active');
    assert.equal(typeof lc.alarms.get(name), 'number', 'the first message is due');
    await lc.objects.get(name)!.alarm();
    assert.equal(sent.filter(mailed).length, 1, 'the alarm sends it');
    assert.equal(lc.lead(name)?.step, 1);
    assert.equal((await lc.post('/internal/event', { key, event: 'trial_started' })).status, 204);
    assert.equal(lc.lead(name)?.reason, 'converted: trial_started');
    assert.equal(lc.alarms.get(name), null, 'a stopped lead has no alarm');
  });
});

test("an unsubscribe link ends the lead's sequence and takes them off the waitlist, and one with another token ends nothing", async () => {
  await outside(async (sent) => {
    const lc = setup({ SENDGRID_API_KEY: 'SG.test' });
    await lc.capture('ada@example.com');
    const key = await lc.capture('ada@example.com', 'signup');
    const name = `welcome:${key}`;
    const unsubscribe = (token: unknown) =>
      lc.worker.fetch(
        new Request(
          `https://site.example/_cmokit/leads/unsubscribe?s=welcome&l=${key}&t=${String(token)}`,
          { method: 'POST' },
        ),
        lc.env,
      );
    assert.equal((await unsubscribe('wrong')).status, 400);
    assert.equal(lc.lead(name)?.state, 'active');
    assert.equal((await unsubscribe(lc.lead(name)?.token)).status, 200);
    assert.equal(lc.lead(name)?.reason, 'unsubscribed');
    assert.equal(lc.alarms.get(name), null);
    assert.equal((await lc.post('/internal/activate', { email: 'ada@example.com' })).status, 200);
    assert.equal(sent.filter(mailed).length, 0, 'no activation message follows');
    const unknown = await lc.env.LEADS.get('waitlist').fetch('https://lead/waitlist/anything', {
      method: 'POST',
      body: '{}',
    });
    assert.equal(unknown.status, 404, 'the waitlist object answers no other action');
  });
});

test('the waitlist object lists who joined, activates them once, and answers whether an address is activated', async () => {
  await outside(async (sent) => {
    const lc = setup({ SENDGRID_API_KEY: 'SG.test' });
    await lc.capture('ada@example.com');
    const { waitlist }: { waitlist: { email: string }[] } = await (
      await lc.post('/internal/waitlist', {})
    ).json();
    assert.deepEqual(
      waitlist.map((w) => w.email),
      ['ada@example.com'],
    );
    const activated = async (email: string) => {
      const answer: { activated: boolean } = await (
        await lc.post('/internal/activated', { email })
      ).json();
      return answer.activated;
    };
    assert.equal(await activated('ada@example.com'), false);
    assert.equal((await lc.post('/internal/activate', { email: 'ada@example.com' })).status, 200);
    assert.equal(await activated('ada@example.com'), true);
    assert.equal(sent.filter(mailed).length, 1, 'one message');
    assert.equal(
      (await lc.post('/internal/activate', { email: 'bo@example.com' })).status,
      404,
      'an address not on the list',
    );
  });
});
