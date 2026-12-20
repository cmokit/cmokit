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

/** The lifecycle Worker over a stand-in for its Durable Object namespace, each object on Node's SQLite. */
function setup() {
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
  const env: LifecycleEnv = {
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
                setAlarm: async () => undefined,
                deleteAlarm: async () => undefined,
              },
            };
            objects.set(name, new Lead(ctx, env));
          }
          return objects.get(name)!.fetch(new Request(input, init));
        },
      }),
    },
  };
  const capture = async (email: string) => {
    const response = await worker.fetch(
      new Request('https://lifecycle.internal/internal/lead', {
        method: 'POST',
        body: JSON.stringify({
          email,
          visitor: 'v1',
          event: 'waitlist_joined',
          origin: 'https://site.example/join',
        }),
      }),
      env,
    );
    const { key }: { key: string } = await response.json();
    return key;
  };
  return { capture, stores };
}

test("a lead's key is made under a secret the lifecycle keeps in its own object, the same for the same address", async () => {
  const outside = globalThis.fetch;
  globalThis.fetch = async () => new Response('{}');
  try {
    const lc = setup();
    const ada = await lc.capture('Ada@Example.com');
    assert.equal(await lc.capture('ADA@example.com'), ada);
    assert.notEqual(await lc.capture('bo@example.com'), ada);
    assert.deepEqual([...lc.stores.keys()].toSorted(), ['keys', 'waitlist']);
    const [row] = lc.stores.get('keys')!.all('SELECT value FROM secret');
    const secret = row?.value;
    assert.ok(typeof secret === 'string' && secret.length === 64, 'a 32-byte secret, kept');
    assert.equal(ada, createHmac('sha256', secret).update('ada@example.com').digest('hex'));
  } finally {
    globalThis.fetch = outside;
  }
});
