// The Worker adapter on Node, with a stand-in for the Durable Object namespace, so a call crosses the
// same JSON boundary it crosses on Cloudflare, refusals included.

import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { DatabaseSync } from 'node:sqlite';
import { mock, test } from 'node:test';
import type { ContentEnv } from '../src/worker.ts';
import { operatorToken, publicResult, sameSecret } from '../src/operator.ts';
import { activatedEmails, activatedSlug, brandSlug, newBrand } from '../src/brands.ts';
import { KEY, objectState, portal } from './fixtures.ts';
import { ICON } from '@cmokit/issuer/look';

// The Worker imports the Workers runtime's entrypoint class; on Node it is a stand-in.
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === 'cloudflare:workers') {
      return {
        url: 'data:text/javascript,export class WorkerEntrypoint { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }',
        shortCircuit: true,
      };
    }
    return next(specifier, context);
  },
});

const { createContentWorker, issuerTokens, lifecycleBilling, rendererFor } =
  await import('../src/worker.ts');

test("the Worker routes each address to its customer's object, and refusals come back as tool errors", async () => {
  const { worker, Customer } = createContentWorker({
    tokens: () => ({
      check: async (token) => (token === 't' ? { person: 'ada', audience: 'aud' } : undefined),
    }),
  });
  const objects = new Map<string, InstanceType<typeof Customer>>();
  const env = {
    ISSUER_URL: 'https://auth.example',
    AUDIENCE: 'aud',
    CREDENTIAL_KEY: KEY,
    CUSTOMERS: {
      idFromName: (name: string) => name,
      get: (id: unknown) => ({
        fetch: (input: string, init?: RequestInit) => {
          let object = objects.get(id as string);
          if (!object) {
            const db = new DatabaseSync(':memory:');
            const ctx = objectState(db);
            object = new Customer(ctx, env);
            objects.set(id as string, object);
            if (id === 'acme')
              db.prepare('INSERT INTO users (person, added_at) VALUES (?, ?)').run('ada', 0);
          }
          return object.fetch(new Request(input, init));
        },
      }),
    },
  } satisfies ContentEnv;
  const call = async (slug: string, name: string, args: object) => {
    const response = await worker.fetch(
      new Request(`https://content.example/customers/${slug}/mcp`, {
        method: 'POST',
        headers: { authorization: 'Bearer t', 'content-type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'tools/call',
          params: { name, arguments: args },
        }),
      }),
      env,
    );
    return response;
  };
  const read = (await (await call('acme', 'brand_read', {})).json()) as any;
  assert.equal(read.result.structuredContent.version, 0);
  const refused = (await (
    await call('acme', 'brand_change', { base_version: 1, reason: 'x', sections: { voice: 'y' } })
  ).json()) as any;
  assert.equal(refused.result.isError, true);
  assert.equal((await call('globex', 'brand_read', {})).status, 403);
  assert.deepEqual([...objects.keys()], ['acme', 'globex']);
});

test("issuerTokens checks a token with the issuer for the content server's own audience", async () => {
  const asked: [string, string][] = [];
  const env = {
    AUDIENCE: 'https://content.example/mcp',
    ISSUER: {
      async validateToken(resource: string, token: string) {
        asked.push([resource, token]);
        return token === 'good'
          ? { userId: 'ada', audience: resource, props: { person: 'ada', customer: 'acme' } }
          : null;
      },
    },
  } as unknown as ContentEnv;
  const tokens = issuerTokens(env);
  assert.deepEqual(await tokens.check('good'), {
    person: 'ada',
    audience: 'https://content.example/mcp',
    customer: 'acme',
  });
  assert.equal(await tokens.check('bad'), undefined);
  assert.deepEqual(asked, [
    ['https://content.example/mcp', 'good'],
    ['https://content.example/mcp', 'bad'],
  ]);
});

test("the lifecycle's entrypoint makes a customer with the person who paid as its user, and sets its access", async () => {
  const { Customer, Access } = createContentWorker({
    tokens: () => ({ check: async () => undefined }),
  });
  const objects = new Map<string, InstanceType<typeof Customer>>();
  const added: string[] = [];
  const env = {
    ISSUER_URL: 'https://auth.example',
    AUDIENCE: 'aud',
    CREDENTIAL_KEY: KEY,
    ISSUER: {
      validateToken: async () => null,
      customers: async () => [],
      brands: async () => [],
      addCustomer: async (person: string, customer: string) =>
        void added.push(`${person} ${customer}`),
      nameCustomer: async () => true,
      email: async () => null,
      emails: async () => [],
    },
    CUSTOMERS: {
      idFromName: (name: string) => name,
      get: (id: unknown) => ({
        fetch: (input: string, init?: RequestInit) => {
          let object = objects.get(id as string);
          if (!object) {
            const db = new DatabaseSync(':memory:');
            const ctx = objectState(db);
            object = new Customer(ctx, env);
            objects.set(id as string, object);
          }
          return object.fetch(new Request(input, init));
        },
      }),
    },
  } satisfies ContentEnv;
  const access = new Access({}, env);
  const ask = async (call: string, ...args: unknown[]) => {
    const response = await env.CUSTOMERS.get('cacme').fetch(`https://customer/${call}`, {
      method: 'POST',
      body: JSON.stringify(args),
    });
    return ((await response.json()) as { result: unknown }).result;
  };
  await access.provision('cacme', 'ada', 'cus_1');
  await access.provision('cacme', 'ada', 'cus_1');
  assert.equal(await ask('isUser', 'ada'), true);
  assert.equal(await ask('isUser', 'bob'), false);
  assert.equal(await ask('billing'), 'cus_1');
  assert.deepEqual(added, ['ada cacme', 'ada cacme']);
  await access.access('cacme', 'lapsed');
  assert.equal(await ask('access'), 'lapsed');
  await assert.rejects(access.provision('../x', 'ada', 'cus_1'), /named by a slug/);
  await assert.rejects(access.access('../x', 'active'), /named by a slug/);
});

test('lifecycleBilling asks the lifecycle for checkout and portal links', async () => {
  assert.equal(lifecycleBilling({} as ContentEnv), undefined);
  const asked: { url: string; body: unknown }[] = [];
  const billing = lifecycleBilling({
    LIFECYCLE: {
      fetch: async (url: string, init?: RequestInit) => {
        asked.push({ url, body: JSON.parse(String(init!.body)) });
        return Response.json({ url: 'https://pay.example/1' });
      },
    },
  } as unknown as ContentEnv)!;
  assert.equal(
    await billing.checkout('ada', {
      successUrl: 'https://c.example/ok',
      cancelUrl: 'https://c.example/no',
    }),
    'https://pay.example/1',
  );
  assert.equal(await billing.portal('cus_1', 'https://c.example/back'), 'https://pay.example/1');
  assert.deepEqual(asked, [
    {
      url: 'https://lifecycle.internal/internal/checkout',
      body: {
        person: 'ada',
        successUrl: 'https://c.example/ok',
        cancelUrl: 'https://c.example/no',
      },
    },
    {
      url: 'https://lifecycle.internal/internal/portal',
      body: { billing: 'cus_1', returnUrl: 'https://c.example/back' },
    },
  ]);
});

test("a person whose proven address is activated becomes CMOKit's customer at their first call, with one first brand and no checkout", async () => {
  // Dee's primary address is not the one on the waitlist: any address she proved counts (ADR-0082).
  const people: Record<string, { token: string; emails: string[] }> = {
    ada: { token: 'ta', emails: ['Ada@Example.com'] },
    bob: { token: 'tb', emails: ['bob@example.com'] },
    cy: { token: 'tc', emails: [] },
    dee: { token: 'td', emails: ['dee@home.example', 'Dee@example.com'] },
  };
  const { worker, Customer } = createContentWorker({
    tokens: () => ({
      check: async (token) => {
        const person = Object.keys(people).find((p) => people[p]!.token === token);
        return person ? { person, audience: 'aud' } : undefined;
      },
    }),
  });
  const objects = new Map<string, InstanceType<typeof Customer>>();
  const theirs: Record<string, string[]> = {};
  const env = {
    ISSUER_URL: 'https://auth.example',
    AUDIENCE: 'aud',
    CREDENTIAL_KEY: KEY,
    ACTIVATED_EMAILS: ' ada@example.com,  someone@example.com ',
    // CMOKit's own brand, on whose waitlist a user activated Dee.
    WAITLIST_CUSTOMER: 'cmokit-own',
    ISSUER: {
      validateToken: async () => null,
      customers: async (person: string) => theirs[person] ?? [],
      brands: async (person: string) =>
        (theirs[person] ?? []).map((slug) => ({ slug, name: null })),
      addCustomer: async (person: string, customer: string) => {
        theirs[person] = [...new Set([...(theirs[person] ?? []), customer])];
      },
      nameCustomer: async () => true,
      email: async (person: string) => people[person]?.emails[0] ?? null,
      emails: async (person: string) => people[person]?.emails ?? [],
    },
    CUSTOMERS: {
      idFromName: (name: string) => name,
      get: (id: unknown) => ({
        fetch: (input: string, init?: RequestInit) => {
          let object = objects.get(id as string);
          if (!object) {
            const db = new DatabaseSync(':memory:');
            const ctx = objectState(db);
            object = new Customer(ctx, env);
            objects.set(id as string, object);
          }
          return object.fetch(new Request(input, init));
        },
      }),
    },
  } satisfies ContentEnv;
  const tools = async (token: string) => {
    const response = await worker.fetch(
      new Request('https://content.example/mcp', {
        method: 'POST',
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
      }),
      env,
    );
    return ((await response.json()) as { result: { tools: { name: string }[] } }).result.tools.map(
      (t) => t.name,
    );
  };

  const own = (call: string, ...args: unknown[]) =>
    env.CUSTOMERS.get('cmokit-own').fetch(`https://customer/${call}`, {
      method: 'POST',
      body: JSON.stringify(args),
    });
  await own('waitlistJoin', 'Dee@example.com');
  await own('waitlistJoin', 'bob@example.com');
  await own('waitlistActivate', 'dee@example.com');

  assert.deepEqual(
    activatedEmails(env.ACTIVATED_EMAILS),
    new Set(['ada@example.com', 'someone@example.com']),
  );
  const slug = await activatedSlug('ada');
  assert.match(slug, /^c[0-9a-f]{15}$/);
  assert.equal(await activatedSlug('ada'), slug);

  // Ada's address is activated, in any case: her first call makes her customer, and every tool is hers.
  assert.ok((await tools('ta')).length > 1);
  assert.deepEqual(theirs.ada, [slug]);
  assert.ok((await tools('ta')).length > 1);
  assert.deepEqual([...objects.keys()], ['cmokit-own', slug]);

  // Bob's address is not activated, and Cy proved none: each is offered account_status alone.
  assert.deepEqual(await tools('tb'), ['account_status']);
  assert.deepEqual(await tools('tc'), ['account_status']);
  assert.equal(theirs.bob, undefined, 'on the waitlist but not activated');
  assert.deepEqual([...objects.keys()], ['cmokit-own', slug]);

  // Dee was activated on CMOKit's own waitlist at her second address, not in ACTIVATED_EMAILS: her
  // first call makes her customer too.
  assert.ok((await tools('td')).length > 1);
  assert.deepEqual(theirs.dee, [await activatedSlug('dee')]);

  // Ada adds Zed to her brand, and Zed removes her from it, as the account page does: her brand is gone
  // from her account, and her next call, still activated, doesn't make her its user again.
  const hers = (call: string, ...args: unknown[]) =>
    env.CUSTOMERS.get(slug)
      .fetch(`https://customer/${call}`, { method: 'POST', body: JSON.stringify(args) })
      .then(async (response) => {
        const body: { result: unknown } = await response.json();
        return body.result;
      });
  await hers('addUser', 'zed');
  assert.equal(await hers('userRemove', 'zed', 'ada'), true);
  theirs.ada = [];
  assert.deepEqual(await tools('ta'), ['account_status']);
  assert.equal(await hers('isUser', 'ada'), false);
  assert.deepEqual(await hers('users'), ['zed']);
  assert.deepEqual(theirs.ada, []);
});

test("a person who signs in with Instagram becomes CMOKit's customer once the handle they proved on CMOKit's waitlist is activated", async () => {
  const instagram: Record<string, { id: string; handle: string }> = {
    cy: { id: 'ig-cy', handle: 'cy.makes' },
    eve: { id: 'ig-eve', handle: 'cy.makes' },
  };
  const { worker, Customer } = createContentWorker({
    tokens: () => ({
      check: async (token) => (token in instagram ? { person: token, audience: 'aud' } : undefined),
    }),
  });
  const objects = new Map<string, InstanceType<typeof Customer>>();
  const dbs = new Map<string, DatabaseSync>();
  const theirs: Record<string, string[]> = {};
  const env = {
    ISSUER_URL: 'https://auth.example',
    AUDIENCE: 'aud',
    CREDENTIAL_KEY: KEY,
    WAITLIST_CUSTOMER: 'cmokit-own',
    ISSUER: {
      validateToken: async () => null,
      customers: async (person: string) => theirs[person] ?? [],
      brands: async (person: string) =>
        (theirs[person] ?? []).map((slug) => ({ slug, name: null })),
      addCustomer: async (person: string, customer: string) => {
        theirs[person] = [...new Set([...(theirs[person] ?? []), customer])];
      },
      nameCustomer: async () => true,
      email: async () => null,
      emails: async () => [],
      instagram: async (person: string) => instagram[person] ?? null,
    },
    CUSTOMERS: {
      idFromName: (name: string) => name,
      get: (id: unknown) => ({
        fetch: (input: string, init?: RequestInit) => {
          let object = objects.get(id as string);
          if (!object) {
            const db = new DatabaseSync(':memory:');
            dbs.set(id as string, db);
            const ctx = objectState(db);
            object = new Customer(ctx, env);
            objects.set(id as string, object);
          }
          return object.fetch(new Request(input, init));
        },
      }),
    },
  } satisfies ContentEnv;
  const tools = async (token: string) => {
    const response = await worker.fetch(
      new Request('https://content.example/mcp', {
        method: 'POST',
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
      }),
      env,
    );
    return ((await response.json()) as { result: { tools: { name: string }[] } }).result.tools.map(
      (t) => t.name,
    );
  };
  const own = (call: string, ...args: unknown[]) =>
    env.CUSTOMERS.get('cmokit-own').fetch(`https://customer/${call}`, {
      method: 'POST',
      body: JSON.stringify(args),
    });

  // Cy joined by email; until she proves @cy.makes and is activated, signing in with it gets her nowhere.
  await own('waitlistJoin', 'cy@example.com');
  assert.deepEqual(await tools('cy'), ['account_status']);
  // Counting her comment ties the handle to her, as instagramCount writes it (ADR-0045).
  dbs
    .get('cmokit-own')!
    .prepare('UPDATE waitlist SET instagram = ?, instagram_id = ? WHERE email = ?')
    .run('cy.makes', 'cy.makes', 'cy@example.com');
  assert.deepEqual(await tools('cy'), ['account_status'], 'proved, but not activated');
  await own('waitlistActivate', 'cy@example.com');

  assert.ok((await tools('cy')).length > 1);
  assert.deepEqual(theirs.cy, [await activatedSlug('cy')]);
  // Eve's account now has the handle Cy proved, but Cy's account keeps her place.
  assert.deepEqual(await tools('eve'), ['account_status']);
  assert.equal(theirs.eve, undefined);
});

test("a new brand's slug comes from its name, with a random 64-bit end, and is always a valid slug", () => {
  assert.match(brandSlug('CFO Kit'), /^cfo-kit-[0-9a-f]{16}$/);
  assert.match(brandSlug('Café & Co.'), /^cafe-co-[0-9a-f]{16}$/);
  assert.match(brandSlug('東京'), /^brand-[0-9a-f]{16}$/);
  assert.notEqual(brandSlug('CFO Kit'), brandSlug('CFO Kit'));
  assert.notEqual(brandSlug('東京'), brandSlug('大阪'), 'names with no Latin letters still differ');
  assert.match(brandSlug('a'.repeat(60)), /^[a-z0-9][a-z0-9-]{0,62}$/);
});

test('a new brand claims a slug no brand holds, tries another where one does, and gives up after three', async () => {
  const held = new Set(['acme-1', 'acme-2']);
  const tried: string[] = [];
  const claim = async (slug: string) => {
    tried.push(slug);
    if (held.has(slug)) return false;
    held.add(slug);
    return true;
  };
  let next = 0;
  const slugOf = (name: string) => `${name.toLowerCase()}-${++next}`;
  assert.equal(await newBrand('Acme', claim, slugOf), 'acme-3');
  assert.deepEqual(tried, ['acme-1', 'acme-2', 'acme-3'], 'each taken slug is passed over');

  next = 0;
  await assert.rejects(
    newBrand('Acme', async () => false, slugOf),
    /Every slug tried for the new brand "Acme" was taken/,
  );
  assert.equal(next, 3, 'it tries three slugs');
});

test("the Worker serves the look's fonts and the tab icon from its own origin, ahead of every other route (ADR-0046)", async () => {
  const fonts = { display: new Uint8Array([1]).buffer, body: new Uint8Array([2]).buffer };
  const env = {} as ContentEnv;
  const { worker } = createContentWorker({
    tokens: () => ({ check: async () => undefined }),
    fonts,
  });
  const response = await worker.fetch(new Request('https://app.example/fonts/body.woff2'), env);
  assert.equal(response.headers.get('content-type'), 'font/woff2');
  assert.deepEqual([...new Uint8Array(await response.arrayBuffer())], [2]);
  const bare = createContentWorker({ tokens: () => ({ check: async () => undefined }) });
  assert.equal(
    (await bare.worker.fetch(new Request('https://app.example/fonts/body.woff2'), env)).status,
    404,
  );
  // The tab icon is the header's mark, whether or not the fonts are bundled.
  const icon = await bare.worker.fetch(new Request('https://app.example/favicon.svg'), env);
  assert.equal(icon.headers.get('content-type'), 'image/svg+xml');
  assert.equal(await icon.text(), ICON);
  const old = await worker.fetch(new Request('https://app.example/favicon.ico'), env);
  assert.equal(old.headers.get('location'), '/favicon.svg');
});

test('only what needs the beta terms waits on the page they are published on', async (t) => {
  const published = 'https://terms.example/unreachable';
  const real = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = real;
  });
  globalThis.fetch = async (input) => {
    if (new URL(input instanceof Request ? input.url : String(input)).host === 'terms.example')
      throw new TypeError('fetch failed');
    return real(input);
  };
  const { worker } = createContentWorker({ tokens: () => ({ check: async () => undefined }) });
  const env = {
    ISSUER_URL: 'https://auth.example',
    AUDIENCE: 'https://app.example/mcp',
    CREDENTIAL_KEY: KEY,
    TERMS_URL: published,
    CUSTOMERS: {
      idFromName: (name: string) => name,
      get: () => ({
        fetch: async () => {
          throw new Error('No brand is reached here.');
        },
      }),
    },
  } satisfies ContentEnv;
  const answered = await worker.fetch(
    new Request('https://app.example/.well-known/oauth-protected-resource/mcp'),
    env,
  );
  assert.equal(answered.status, 200, 'a request that needs no terms is served');
  await assert.rejects(
    worker.fetch(new Request('https://app.example/customers/acme/terms?t=x'), env),
    { message: 'fetch failed' },
    'the page that shows the terms still needs them',
  );
});

test("deleting an account on the account page erases the brands only its person uses, forgets them on CMOKit's waitlist, and deletes their sign-in", async () => {
  const { worker, Customer } = createContentWorker({
    tokens: () => ({
      check: async (token) =>
        token === 'ta'
          ? { person: 'ada', audience: 'aud' }
          : token === 'to'
            ? { person: 'owner', audience: 'aud' }
            : undefined,
    }),
    portal,
  });
  const objects = new Map<string, { object: InstanceType<typeof Customer>; db: DatabaseSync }>();
  const theirs: Record<string, string[]> = { ada: ['solo', 'shared'], owner: ['cmokit-own'] };
  const deleted: string[] = [];
  const kept = new Map<string, string>();
  const env = {
    ISSUER_URL: 'https://auth.example',
    AUDIENCE: 'aud',
    CREDENTIAL_KEY: KEY,
    APP_URL: 'https://app.example',
    WAITLIST_CUSTOMER: 'cmokit-own',
    BACKUPS: {
      put: async (key: string, value: string | ReadableStream) =>
        void kept.set(key, typeof value === 'string' ? value : 'stream'),
      get: async () => null,
      list: async () => ({ objects: [], truncated: false }),
    },
    ISSUER: {
      fetch: async () => new Response(null, { status: 404 }),
      validateToken: async () => null,
      customers: async (person: string) => theirs[person] ?? [],
      brands: async (person: string) =>
        (theirs[person] ?? []).map((slug) => ({ slug, name: null })),
      addCustomer: async () => {},
      nameCustomer: async () => true,
      email: async (person: string) => (person === 'ada' ? 'ada@example.com' : null),
      emails: async (person: string) =>
        person === 'ada' ? ['ada@example.com', 'ada@work.example'] : [],
      instagram: async (person: string) =>
        person === 'ada' ? { id: 'ig-ada', handle: 'ada' } : null,
      deletePerson: async (person: string) => {
        deleted.push(person);
        delete theirs[person];
      },
    },
    CUSTOMERS: {
      idFromName: (name: string) => name,
      get: (id: unknown) => ({
        fetch: (input: string, init?: RequestInit): Promise<Response> => {
          let entry = objects.get(id as string);
          if (!entry) {
            const db = new DatabaseSync(':memory:');
            const ctx = objectState(db);
            entry = { object: new Customer(ctx, env), db };
            objects.set(id as string, entry);
          }
          return entry.object.fetch(new Request(input, init));
        },
      }),
    },
  } satisfies ContentEnv;
  const call = (slug: string, method: string, ...args: unknown[]) =>
    env.CUSTOMERS.get(slug).fetch(`https://customer/${method}`, {
      method: 'POST',
      body: JSON.stringify(args),
    });
  await call('cmokit-own', 'addUser', 'owner');
  await call('cmokit-own', 'waitlistJoin', 'ada@example.com');
  await call('cmokit-own', 'waitlistJoin', 'ada@work.example');
  await call('cmokit-own', 'waitlistJoin', 'bob@example.com');
  // An entry whose Instagram handle Ada proved.
  await call('cmokit-own', 'waitlistJoin', 'ada.makes@example.com');
  objects
    .get('cmokit-own')!
    .db.prepare("UPDATE waitlist SET instagram_user = 'ig-ada' WHERE email = ?")
    .run('ada.makes@example.com');
  await call('solo', 'addUser', 'ada');
  await call('shared', 'addUser', 'ada');
  await call('shared', 'addUser', 'bob');
  const remove = (token: string) =>
    worker.fetch(
      new Request('https://app.example/account/delete', {
        method: 'POST',
        body: new URLSearchParams({ confirm: 'delete', from: 'account' }),
        headers: {
          cookie: `__Host-cmokit-session=${token}`,
          origin: 'https://app.example',
          'content-type': 'application/x-www-form-urlencoded',
        },
      }),
      env,
    );

  const logged = mock.method(console, 'log', () => {});
  // An invite made on the account page, a call on the brand's store, leaves its line too.
  const invited = await worker.fetch(
    new Request('https://app.example/brands/invite', {
      method: 'POST',
      body: new URLSearchParams({ shown: 'solo' }),
      headers: {
        cookie: '__Host-cmokit-session=ta',
        origin: 'https://app.example',
        'content-type': 'application/x-www-form-urlencoded',
      },
    }),
    env,
  );
  assert.equal(invited.status, 200, await invited.clone().text());
  const done = await remove('ta');
  logged.mock.restore();
  assert.equal(done.status, 200);
  assert.deepEqual(deleted, ['ada']);
  // The deletion leaves one line in the logs, naming the person and their brands, and no address.
  const lines = logged.mock.calls
    .map((logCall) => String(logCall.arguments[0]))
    .filter((line) => line.includes('"security"'));
  assert.deepEqual(
    lines.map((line) => ({ ...JSON.parse(line), at: undefined })),
    [
      { security: 'invite_created', brand: 'solo', by: 'ada', at: undefined },
      { security: 'account_deleted', by: 'ada', brands: ['solo', 'shared'], at: undefined },
    ],
  );
  assert.ok(!lines.join().includes('example'), 'no address is logged');
  const [record] = [...kept].filter(([key]) => key.startsWith('deletions/'));
  assert.match(
    record![1],
    /"forgotten":\["[^"]+","[^"]+","[^"]+"\]/,
    'both addresses and the Instagram account are recorded, as hashes, for a restore to forget again',
  );
  assert.deepEqual(
    objects.get('solo')!.db.prepare('SELECT * FROM users').all(),
    [],
    'her own brand is erased',
  );
  assert.deepEqual(
    objects
      .get('shared')!
      .db.prepare('SELECT person FROM users')
      .all()
      .map((row) => row.person),
    ['bob'],
    'a shared brand keeps its other user',
  );
  assert.deepEqual(
    objects
      .get('cmokit-own')!
      .db.prepare('SELECT email FROM waitlist')
      .all()
      .map((row) => row.email),
    ['bob@example.com'],
  );

  const refused = await remove('to');
  assert.equal(refused.headers.get('location'), '/account?delete=refused');
  assert.deepEqual(deleted, ['ada'], "the account that runs CMOKit's waitlist is not deleted");
  assert.equal(objects.get('cmokit-own')!.db.prepare('SELECT * FROM users').all().length, 1);
});

test("the Worker's cron trigger backs up the issuer and each brand it lists through the brand's own object", async () => {
  const { worker, Customer } = createContentWorker({
    tokens: () => ({ check: async () => undefined }),
  });
  const objects = new Map<string, InstanceType<typeof Customer>>();
  const kept = new Map<string, string>();
  const env = {
    ISSUER_URL: 'https://auth.example',
    AUDIENCE: 'aud',
    CREDENTIAL_KEY: KEY,
    WAITLIST_CUSTOMER: 'cmokit',
    BACKUPS: {
      put: async (key: string, value: string | ReadableStream) =>
        void kept.set(key, typeof value === 'string' ? value : 'stream'),
    },
    ISSUER: { backup: async () => ({ tables: { brand: [{ person: 'ada', slug: 'acme' }] } }) },
    CUSTOMERS: {
      idFromName: (name: string) => name,
      get: (id: unknown) => ({
        fetch: (input: string, init?: RequestInit) => {
          let object = objects.get(id as string);
          if (!object) {
            const state = objectState(new DatabaseSync(':memory:'));
            object = new Customer(
              {
                ...state,
                storage: { ...state.storage, getCurrentBookmark: async () => `bookmark-${id}` },
              },
              env as unknown as ContentEnv,
            );
            objects.set(id as string, object);
          }
          return object.fetch(new Request(input, init));
        },
      }),
    },
  } as unknown as ContentEnv;
  await worker.scheduled({ scheduledTime: Date.parse('2026-12-04T07:00:00Z') }, env);
  assert.deepEqual([...kept.keys()].sort(), [
    '2026-12-04/brands/acme.json',
    '2026-12-04/brands/cmokit.json',
    '2026-12-04/issuer.json',
    '2026-12-04/manifest.json',
    'points/acme/2026-12-04T07:00:00.000Z.json',
    'points/cmokit/2026-12-04T07:00:00.000Z.json',
  ]);
  assert.equal(
    JSON.parse(kept.get('points/acme/2026-12-04T07:00:00.000Z.json')!).bookmark,
    'bookmark-acme',
  );
  assert.ok('migrations' in JSON.parse(kept.get('2026-12-04/brands/acme.json')!).tables);
});

test('a value is the secret only when every character is the same', async () => {
  assert.equal(await sameSecret('operator-token', 'operator-token'), true);
  assert.equal(await sameSecret('operator-tokem', 'operator-token'), false);
  assert.equal(await sameSecret('operator-toke', 'operator-token'), false);
  assert.equal(await sameSecret('operator-tokens', 'operator-token'), false);
  assert.equal(await sameSecret('', 'operator-token'), false);
});

test('the restore path answers only the operator token, and rebuilds a brand from its copy', async () => {
  const { worker, Customer } = createContentWorker({
    tokens: () => ({ check: async () => undefined }),
  });
  const objects = new Map<string, InstanceType<typeof Customer>>();
  const kept = new Map<string, string>();
  const evidence = new Map<string, string>();
  const env = {
    ISSUER_URL: 'https://auth.example',
    AUDIENCE: 'aud',
    CREDENTIAL_KEY: KEY,
    ISSUER: { backup: async () => ({ tables: { brand: [{ person: 'ada', slug: 'acme' }] } }) },
    EVIDENCE: {
      put: async (key: string, value: string) => void evidence.set(key, value),
      get: async () => null,
      list: async () => ({ objects: [], truncated: false }),
    },
    BACKUPS: {
      put: async (key: string, value: string | ReadableStream) =>
        void kept.set(key, typeof value === 'string' ? value : 'stream'),
      get: async (key: string) => (kept.has(key) ? { text: async () => kept.get(key)! } : null),
      list: async ({ prefix }: { prefix: string }) => ({
        objects: [...kept.keys()]
          .filter((k) => k.startsWith(prefix))
          .sort()
          .map((key) => ({ key })),
        truncated: false,
      }),
    },
    CUSTOMERS: {
      idFromName: (name: string) => name,
      get: (id: unknown) => ({
        fetch: (input: string, init?: RequestInit) => {
          let object = objects.get(id as string);
          if (!object) {
            const state = objectState(new DatabaseSync(':memory:'));
            object = new Customer(
              {
                ...state,
                storage: { ...state.storage, getCurrentBookmark: async () => `bookmark-${id}` },
              },
              env as unknown as ContentEnv,
            );
            objects.set(id as string, object);
          }
          return object.fetch(new Request(input, init));
        },
      }),
    },
  } as unknown as ContentEnv;
  kept.set('2026-12-04/manifest.json', JSON.stringify({ at: '2026-12-04T07:00:00.000Z' }));
  kept.set(
    '2026-12-04/brands/acme.json',
    JSON.stringify({ version: 3, tables: { users: [{ person: 'ada', added_at: 1 }] } }),
  );
  {
    // The operator token, as the workflows derive it from the credential key the server holds.
    const good = await operatorToken(KEY);
    const call = (token: string | null) =>
      worker.fetch(
        new Request('https://mcp.example/operator/rebuild', {
          method: 'POST',
          body: JSON.stringify({ brand: 'acme', day: '2026-12-04' }),
          headers: token ? { authorization: `Bearer ${token}`, 'x-operator': 'owner run 1' } : {},
        }),
        env,
      );
    assert.equal((await call(null)).status, 404);
    assert.equal((await call('bad')).status, 404);
    // Only a POST is answered, and a server with no credential key answers nobody, whatever they bear.
    const asking = (method: string, token: string, to: ContentEnv) =>
      worker.fetch(
        new Request('https://mcp.example/operator/points', {
          method,
          ...(method === 'POST' ? { body: '{}' } : {}),
          headers: { authorization: `Bearer ${token}` },
        }),
        to,
      );
    assert.equal((await asking('GET', good, env)).status, 404);
    const unset = { ...env, CREDENTIAL_KEY: undefined } as unknown as ContentEnv;
    for (const bearer of [good, 'undefined', ''])
      assert.equal((await asking('POST', bearer, unset)).status, 404, bearer);
    // Let in, the same request is read, and refused for naming no brand.
    assert.equal((await asking('POST', good, env)).status, 400);
    assert.equal(
      objects.has('acme'),
      false,
      'nothing is restored for a token other than the operator token',
    );
    const done = await call(good);
    assert.equal(done.status, 200);
    assert.deepEqual(await done.json(), {
      copiedAt: '2026-12-04T07:00:00.000Z',
      rows: { users: 1 },
      deletionsRedone: 0,
      // Where the brand's store was before the rebuild, which undoes it.
      undo: 'bookmark-acme',
    });
    const operate = (action: string, body: unknown) =>
      worker.fetch(
        new Request(`https://mcp.example/operator/${action}`, {
          method: 'POST',
          body: JSON.stringify(body),
          headers: { authorization: `Bearer ${good}`, 'x-operator': 'owner run 2' },
        }),
        env,
      );
    const marked = (await (await operate('mark', { reason: 'deploy abc123' })).json()) as {
      marked: number;
      at: string;
    };
    assert.equal(marked.marked, 1);
    const listed = (await (await operate('points', { brand: 'acme' })).json()) as {
      points: { at: string; reason: string; bookmark: string }[];
    };
    assert.deepEqual(
      listed.points.map((p) => [p.reason, p.bookmark]),
      [
        ['deploy abc123', 'bookmark-acme'],
        ['before rebuild from 2026-12-04', 'bookmark-acme'],
      ],
    );
    assert.equal(listed.points[0]?.at, marked.at);
    assert.ok(
      listed.points.every((point) => !('brand' in point)),
      'the answer names no brand, since the run that asked prints it where anyone can read it',
    );
    // The whole record, brand named, is kept privately in the bucket.
    const records = [...kept.keys()].filter((key) => key.startsWith('operator/'));
    assert.deepEqual(
      records.map((key) => key.replace(/^operator\/[^-]+-[^-]+-[^-]+-/, '')),
      ['rebuild.json', 'mark.json', 'points.json'],
    );
    const pointsRecord: unknown = JSON.parse(kept.get(records[2]!)!);
    assert.deepEqual(
      [
        Object(pointsRecord).by,
        Object(pointsRecord).input,
        Object(pointsRecord).result.points.length,
      ],
      ['owner run 2', { brand: 'acme' }, 2],
    );
    assert.ok(
      JSON.stringify(Object(pointsRecord).result).includes('"brand":"acme"'),
      'the kept record names the brand',
    );
    // A drill's result is kept in the evidence bucket too, whatever it found.
    const drilled: unknown = await (await operate('drill', {})).json();
    const at = String(Object(drilled).at);
    assert.equal(typeof Object(drilled).passed, 'boolean');
    assert.deepEqual([...evidence.keys()], [`drills/${at}.json`]);
    assert.deepEqual(JSON.parse(evidence.get(`drills/${at}.json`)!), drilled);
  }
});

test("an operator path's answer leaves out every brand it names, and counts its failures", () => {
  assert.deepEqual(
    publicResult({
      marked: 2,
      error: 'Marked 2 brands and failed 1.',
      failed: [{ slug: 'acme', error: 'gone' }],
      points: [{ brand: 'acme', at: '2026-12-04T07:00:00.000Z', reason: 'nightly', bookmark: 'b' }],
      nested: { deep: [{ slug: 'globex', rows: 3 }] },
    }),
    {
      marked: 2,
      error: 'Marked 2 brands and failed 1.',
      failed: 1,
      points: [{ at: '2026-12-04T07:00:00.000Z', reason: 'nightly', bookmark: 'b' }],
      nested: { deep: [{ rows: 3 }] },
    },
  );
  assert.equal(publicResult(null), null);
  assert.equal(publicResult('text'), 'text');
  assert.deepEqual(publicResult({ failed: 'not a list' }), { failed: 'not a list' });
});

test('every request of one render job reaches the one renderer its files were put in, and jobs spread across them', async () => {
  // Each renderer keeps the files put to it, as a container keeps them in the job's folder, and renders only from them.
  const folders = new Map<string, Map<string, Set<string>>>();
  const RENDERER = {
    idFromName: (name: string) => name,
    get: (id: unknown) => ({
      fetch: async (url: string, init: RequestInit) => {
        const [, , job, what, name] = new URL(url).pathname.split('/');
        const kept = folders.get(id as string) ?? new Map<string, Set<string>>();
        folders.set(id as string, kept);
        const files = kept.get(job!) ?? new Set<string>();
        kept.set(job!, files);
        if (what === 'files') {
          await new Response(init.body).arrayBuffer();
          files.add(decodeURIComponent(name!));
          return new Response('kept');
        }
        const { args } = JSON.parse(init.body as string) as { args: string[] };
        const wanted = args.filter((_, i) => args[i - 1] === '-i');
        const missing = wanted.filter((file) => !files.has(file));
        return missing.length
          ? new Response(`${missing[0]}: No such file or directory`, { status: 422 })
          : new Response('video');
      },
    }),
  };
  const renderer = rendererFor({ RENDERER } as unknown as ContentEnv)!;
  const names = Array.from({ length: 8 }, (_, i) => `b${i + 1}.mp4`);
  const jobs = Array.from({ length: 40 }, (_, i) => `piece${i}-1-${(i * 7919).toString(36)}`);
  for (const id of jobs) {
    const files = names.map((name) => ({ name, open: async () => new Response(name).body! }));
    const video = await renderer.render({
      id,
      files,
      args: names.flatMap((name) => ['-i', name]).concat('out.mp4'),
    });
    assert.equal(
      await new Response(video).text(),
      'video',
      `job ${id} renders from the files sent for it`,
    );
  }
  const holding = (job: string) =>
    [...folders].filter(([, kept]) => kept.has(job)).map(([name]) => name);
  for (const job of jobs)
    assert.equal(holding(job).length, 1, `all of job ${job} went to one renderer`);
  assert.ok(folders.size > 1, 'jobs spread across the renderers');
});

test('deleting a brand on the account page erases it, takes it off every user, and logs who did it', async () => {
  const { worker, Customer } = createContentWorker({
    tokens: () => ({
      check: async (token) => (token === 'ta' ? { person: 'ada', audience: 'aud' } : undefined),
    }),
    portal,
  });
  const objects = new Map<string, { object: InstanceType<typeof Customer>; db: DatabaseSync }>();
  const theirs: Record<string, string[]> = { ada: ['solo', 'shared'], bob: ['shared'] };
  const issuer = {
    fetch: async () => new Response(null, { status: 404 }),
    validateToken: async () => null,
    customers: async (person: string) => theirs[person] ?? [],
    brands: async (person: string) =>
      (theirs[person] ?? []).map((slug) => ({ slug, name: slug === 'solo' ? 'Solo' : null })),
    addCustomer: async () => {},
    nameCustomer: async () => true,
    email: async () => null,
    emails: async () => [],
  };
  const env = {
    ISSUER_URL: 'https://auth.example',
    AUDIENCE: 'aud',
    CREDENTIAL_KEY: KEY,
    APP_URL: 'https://app.example',
    ISSUER: {
      ...issuer,
      removeCustomer: async (person: string, slug: string) => {
        theirs[person] = (theirs[person] ?? []).filter((s) => s !== slug);
      },
    },
    CUSTOMERS: {
      idFromName: (name: string) => name,
      get: (id: unknown) => ({
        fetch: (input: string, init?: RequestInit): Promise<Response> => {
          let entry = objects.get(String(id));
          if (!entry) {
            const db = new DatabaseSync(':memory:');
            entry = { object: new Customer(objectState(db), env), db };
            objects.set(String(id), entry);
          }
          return entry.object.fetch(new Request(input, init));
        },
      }),
    },
  } satisfies ContentEnv;
  const call = (slug: string, method: string, ...args: unknown[]) =>
    env.CUSTOMERS.get(slug).fetch(`https://customer/${method}`, {
      method: 'POST',
      body: JSON.stringify(args),
    });
  await call('solo', 'addUser', 'ada');
  await call('shared', 'addUser', 'ada');
  await call('shared', 'addUser', 'bob');
  const remove = (slug: string, to: ContentEnv) =>
    worker.fetch(
      new Request('https://app.example/brands/delete', {
        method: 'POST',
        body: new URLSearchParams({ confirm: 'delete', shown: slug }),
        headers: {
          cookie: '__Host-cmokit-session=ta',
          origin: 'https://app.example',
          'content-type': 'application/x-www-form-urlencoded',
        },
      }),
      to,
    );

  assert.equal(
    (await remove('shared', { ...env, ISSUER: issuer })).status,
    404,
    'with no way to take a brand off a list, no brand is deleted',
  );
  const logged = mock.method(console, 'log', () => {});
  const done = await remove('shared', env);
  logged.mock.restore();
  assert.equal(done.status, 200);
  assert.match(done.headers.getSetCookie().join('\n'), /__Host-cmokit-brand=solo/);
  assert.deepEqual(theirs, { ada: ['solo'], bob: [] });
  assert.deepEqual(objects.get('shared')!.db.prepare('SELECT * FROM users').all(), []);
  const lines = logged.mock.calls
    .map((logCall) => String(logCall.arguments[0]))
    .filter((line) => line.includes('"security"'));
  assert.deepEqual(
    lines.map((line) => ({ ...JSON.parse(line), at: undefined })),
    [
      {
        security: 'brand_deleted',
        by: 'ada',
        brand: 'shared',
        users: ['ada', 'bob'],
        at: undefined,
      },
    ],
  );
});
