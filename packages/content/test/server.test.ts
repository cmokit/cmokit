import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { toolsContract } from '../../../scripts/contracts.ts';
import { createContentServer, listTools, TOOLS, type Tokens } from '../src/index.ts';
import { brandSave, CALENDAR_KEY, KEY, newCustomer, readyCustomer } from './fixtures.ts';
import { TAP_SECONDS, tapToken } from '../src/taps.ts';

const ORIGIN = 'https://content.example';
const tokens: Tokens = {
  async check(token) {
    if (token === 'ada-token') return { person: 'ada', audience: ORIGIN };
    if (token === 'bob-token') return { person: 'bob', audience: ORIGIN };
    if (token === 'other-audience') return { person: 'ada', audience: 'https://elsewhere.example' };
    if (token === 'ada-chose-acme') return { person: 'ada', audience: ORIGIN, customer: 'acme' };
    if (token === 'ada-chose-globex')
      return { person: 'ada', audience: ORIGIN, customer: 'globex' };
    if (token === 'ada-chose-nothing') return { person: 'ada', audience: ORIGIN };
    if (token === 'ada-chose-a-path')
      return { person: 'ada', audience: ORIGIN, customer: '../acme' };
    return undefined;
  },
};

async function server() {
  const acme = await readyCustomer();
  const globex = newCustomer();
  await globex.customer.addUser('bob');
  const customers: Record<string, typeof acme.customer> = {
    acme: acme.customer,
    globex: globex.customer,
  };
  const handle = createContentServer({
    issuer: 'https://auth.example',
    audience: ORIGIN,
    tokens,
    customer: (slug) => customers[slug] ?? newCustomer().customer,
  });
  const rpc = (
    slug: string | null,
    token: string | undefined,
    method: string,
    params: object = {},
    id: number | null = 1,
  ) =>
    handle(
      new Request(slug === null ? `${ORIGIN}/mcp` : `${ORIGIN}/customers/${slug}/mcp`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json, text/event-stream',
          ...(token ? { authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ jsonrpc: '2.0', ...(id === null ? {} : { id }), method, params }),
      }),
    );
  const call = async (slug: string, token: string, name: string, args: object = {}) => {
    const response = await rpc(slug, token, 'tools/call', { name, arguments: args });
    return (
      (await response.json()) as {
        result: { content: { text: string }[]; structuredContent?: any; isError?: boolean };
      }
    ).result;
  };
  return { handle, rpc, call, acme };
}

test('Protected Resource Metadata names the issuer, and a call without a valid token is pointed at it', async () => {
  const { handle, rpc } = await server();
  const metadata = await handle(
    new Request(`${ORIGIN}/.well-known/oauth-protected-resource/customers/acme/mcp`),
  );
  assert.deepEqual(await metadata.json(), {
    resource: `${ORIGIN}/customers/acme/mcp`,
    authorization_servers: ['https://auth.example'],
    bearer_methods_supported: ['header'],
    resource_name: 'CMOKit',
  });
  for (const token of [undefined, 'forged', 'other-audience']) {
    const refused = await rpc('acme', token, 'tools/list');
    assert.equal(refused.status, 401, `token ${token}`);
    assert.equal(
      refused.headers.get('www-authenticate'),
      `Bearer resource_metadata="${ORIGIN}/.well-known/oauth-protected-resource/customers/acme/mcp"`,
    );
  }
});

test('the hosted address serves the customer chosen at sign-in, and only to its users', async () => {
  const { handle, rpc } = await server();
  const metadata = await handle(new Request(`${ORIGIN}/.well-known/oauth-protected-resource/mcp`));
  assert.deepEqual(await metadata.json(), {
    resource: `${ORIGIN}/mcp`,
    authorization_servers: ['https://auth.example'],
    bearer_methods_supported: ['header'],
    resource_name: 'CMOKit',
  });
  const refused = await rpc(null, undefined, 'tools/list');
  assert.equal(refused.status, 401);
  assert.equal(
    refused.headers.get('www-authenticate'),
    `Bearer resource_metadata="${ORIGIN}/.well-known/oauth-protected-resource/mcp"`,
  );

  const brand = await rpc(null, 'ada-chose-acme', 'tools/call', {
    name: 'brand_read',
    arguments: {},
  });
  assert.equal(brand.status, 200);
  const result = ((await brand.json()) as { result: { structuredContent: { version: number } } })
    .result;
  assert.equal(typeof result.structuredContent.version, 'number');

  assert.equal((await rpc(null, 'ada-chose-globex', 'tools/list')).status, 403);
  assert.equal((await rpc(null, 'ada-chose-a-path', 'tools/list')).status, 403);
  assert.equal((await rpc(null, 'other-audience', 'tools/list')).status, 401);
});

test('a person who had no customer at sign-in is served the one they have now, or offered a subscription', async () => {
  const acme = await readyCustomer();
  const customers: Record<string, typeof acme.customer> = { acme: acme.customer };
  const theirs: Record<string, string[]> = { ada: [] };
  const asked: object[] = [];
  const handle = createContentServer({
    issuer: 'https://auth.example',
    audience: ORIGIN,
    tokens,
    customer: (slug) => customers[slug] ?? newCustomer().customer,
    customersOf: async (person) => theirs[person] ?? [],
    billing: {
      checkout: async (person, back) => {
        asked.push({ person, ...back });
        return 'https://checkout.example/c/1';
      },
      portal: async (billing, returnUrl) =>
        `https://billing.example/${billing}?back=${encodeURIComponent(returnUrl)}`,
    },
  });
  type Answer = {
    result: {
      tools?: { name: string }[];
      structuredContent?: any;
      isError?: boolean;
      content?: { text: string }[];
    };
  };
  const rpc = async (method: string, params: object = {}): Promise<Answer> => {
    const response = await handle(
      new Request(`${ORIGIN}/mcp`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: 'Bearer ada-chose-nothing' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
      }),
    );
    return response.json() as Promise<Answer>;
  };

  // No customer yet: account_status alone, with a checkout link that comes back to the server's own page.
  assert.deepEqual(
    (await rpc('tools/list')).result.tools!.map((t) => t.name),
    ['account_status'],
  );
  const status = (await rpc('tools/call', { name: 'account_status', arguments: {} })).result
    .structuredContent;
  assert.deepEqual(status, {
    access: 'none',
    connections: [],
    missing: [{ what: 'subscription', label: 'CMOKit', link: 'https://checkout.example/c/1' }],
  });
  assert.deepEqual(asked, [
    {
      person: 'ada',
      successUrl: `${ORIGIN}/subscription?s=started`,
      cancelUrl: `${ORIGIN}/subscription?s=cancelled`,
    },
  ]);
  assert.equal(
    (await rpc('tools/call', { name: 'brand_read', arguments: {} })).result.isError,
    true,
  );
  const page = await handle(new Request(`${ORIGIN}/subscription?s=started`));
  assert.match(await page.text(), /Your trial has started/);

  // After checkout the lifecycle made acme with ada as its user; the same token now reaches it.
  theirs.ada = ['acme'];
  await acme.customer.provision('ada', 'cus_123');
  assert.equal(
    (await rpc('tools/list')).result.tools!.length,
    TOOLS.filter((t) => !t.cardOnly && t.card !== 'probe').length,
  );
  const subscribed = (await rpc('tools/call', { name: 'account_status', arguments: {} })).result
    .structuredContent;
  assert.equal(
    subscribed.subscription.manage,
    `https://billing.example/cus_123?back=${encodeURIComponent(`${ORIGIN}/subscription?s=managed`)}`,
  );

  // A lapsed customer keeps account_status, and every other tool refuses.
  await acme.customer.setAccess('lapsed');
  const closed = (await rpc('tools/call', { name: 'brand_read', arguments: {} })).result;
  assert.equal(closed.isError, true);
  assert.match(closed.content![0]!.text, /lapsed/);
  assert.equal(
    (await rpc('tools/call', { name: 'account_status', arguments: {} })).result.structuredContent
      .access,
    'lapsed',
  );
  await acme.customer.setAccess('active');
  assert.equal(
    (await rpc('tools/call', { name: 'brand_read', arguments: {} })).result.isError,
    undefined,
  );

  // Two customers since sign-in: the same connection serves both, and a call that names neither is
  // asked which (HST-21).
  theirs.ada = ['acme', 'globex'];
  assert.ok((await rpc('tools/list')).result.tools!.some((t) => t.name === 'brands_list'));
  const unnamed = (await rpc('tools/call', { name: 'brand_read', arguments: {} })).result;
  assert.equal(unnamed.isError, true);
  assert.match(unnamed.content![0]!.text, /several brands: acme, globex/);
  assert.match(unnamed.content![0]!.text, /CMOKit brand: acme/);
  const named = (await rpc('tools/call', { name: 'brand_read', arguments: { brand: 'ACME' } }))
    .result;
  assert.equal(named.isError, undefined);
  assert.deepEqual(named.structuredContent.brand, { slug: 'acme', name: 'acme' });
  const listed = (await rpc('tools/call', { name: 'brands_list', arguments: {} })).result
    .structuredContent;
  assert.deepEqual(
    listed.brands.map((b: { line: string }) => b.line),
    ['CMOKit brand: acme', 'CMOKit brand: globex'],
  );
});

test('one connection works on two brands at once, each call naming its own, and a collaborator uses the brand shared with them', async () => {
  const acme = await readyCustomer();
  const globex = newCustomer();
  await globex.customer.addUser('ada');
  await globex.customer.addUser('bob');
  await brandSave(globex.customer, 'ada', {
    base_version: 0,
    reason: 'First version',
    sections: { positioning: 'Robots for bakeries.' },
  });
  const customers: Record<string, typeof acme.customer> = {
    acme: acme.customer,
    globex: globex.customer,
  };
  const theirs: Record<string, string[]> = { ada: ['acme', 'globex'], bob: ['globex'] };
  const names: Record<string, string> = { acme: 'Acme', globex: 'Globex Bakery' };
  const handle = createContentServer({
    issuer: 'https://auth.example',
    audience: ORIGIN,
    tokens,
    customer: (slug) => customers[slug] ?? newCustomer().customer,
    brandsOf: async (person) =>
      (theirs[person] ?? []).map((slug) => ({ slug, name: names[slug]! })),
  });
  const call = async (token: string, name: string, args: object = {}) => {
    const response = await handle(
      new Request(`${ORIGIN}/mcp`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'tools/call',
          params: { name, arguments: args },
        }),
      }),
    );
    return (
      (await response.json()) as {
        result: { structuredContent?: any; isError?: boolean; content: { text: string }[] };
      }
    ).result;
  };

  // Two conversations, one per brand, take turns on the same connection; neither switches the other.
  for (let turn = 0; turn < 2; turn++) {
    const inAcme = await call('ada-token', 'brand_read', { brand: 'Acme' });
    assert.deepEqual(inAcme.structuredContent.brand, { slug: 'acme', name: 'Acme' });
    assert.match(JSON.stringify(inAcme.structuredContent), /A weekly supper for makers/);
    const inGlobex = await call('ada-token', 'brand_read', { brand: 'globex bakery' });
    assert.deepEqual(inGlobex.structuredContent.brand, { slug: 'globex', name: 'Globex Bakery' });
    assert.match(JSON.stringify(inGlobex.structuredContent), /Robots for bakeries/);
    assert.doesNotMatch(JSON.stringify(inGlobex.structuredContent), /breakfast/);
  }

  // A brand that is not theirs is refused, with the brands they have.
  const unknown = await call('ada-token', 'brand_read', { brand: 'Initech' });
  assert.equal(unknown.isError, true);
  assert.match(unknown.content[0]!.text, /Acme/);
  assert.match(unknown.content[0]!.text, /Globex Bakery/);

  // brands_list gives each brand's line for a channel's or project's instructions.
  const listed = (await call('ada-token', 'brands_list')).structuredContent.brands;
  assert.deepEqual(
    listed.map((b: { line: string }) => b.line),
    ['CMOKit brand: Acme', 'CMOKit brand: Globex Bakery'],
  );

  // The collaborator, signed in from their own Claude, reads and changes the one brand shared with
  // them, and cannot reach the owner's other brand (HST-21).
  const shared = await call('bob-token', 'brand_read');
  assert.deepEqual(shared.structuredContent.brand, { slug: 'globex', name: 'Globex Bakery' });
  const proposed = await call('bob-token', 'brand_change', {
    brand: 'Globex Bakery',
    base_version: shared.structuredContent.version,
    reason: 'Sharper',
    sections: { voice: 'Crisp.' },
  });
  assert.equal(proposed.isError, undefined, proposed.content?.[0]?.text);
  assert.equal(proposed.structuredContent.brand.slug, 'globex');
  assert.equal((await call('bob-token', 'brand_read', { brand: 'Acme' })).isError, true);
});

test('two brands with the same name are never picked silently: the name is refused, and each has a line by its id', async () => {
  const mine = await readyCustomer();
  const shared = newCustomer();
  await shared.customer.addUser('ada');
  await brandSave(shared.customer, 'ada', {
    base_version: 0,
    reason: 'First version',
    sections: { positioning: 'Robots for bakeries.' },
  });
  const customers: Record<string, typeof mine.customer> = {
    a1b2c3d4: mine.customer,
    e5f6a7b8: shared.customer,
  };
  // A brand of their own and one shared with them, both called Acme.
  const handle = createContentServer({
    issuer: 'https://auth.example',
    audience: ORIGIN,
    tokens,
    customer: (slug) => customers[slug] ?? newCustomer().customer,
    brandsOf: async () => [
      { slug: 'a1b2c3d4', name: 'Acme' },
      { slug: 'e5f6a7b8', name: 'acme' },
    ],
  });
  const call = async (name: string, args: object = {}) => {
    const response = await handle(
      new Request(`${ORIGIN}/mcp`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: 'Bearer ada-token' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'tools/call',
          params: { name, arguments: args },
        }),
      }),
    );
    return (
      (await response.json()) as {
        result: { structuredContent?: any; isError?: boolean; content: { text: string }[] };
      }
    ).result;
  };

  const byName = await call('brand_read', { brand: 'Acme' });
  assert.equal(byName.isError, true);
  assert.match(byName.content[0]!.text, /More than one/);
  assert.match(byName.content[0]!.text, /\(a1b2c3d4\)/);
  assert.match(byName.content[0]!.text, /\(e5f6a7b8\)/);
  assert.match(byName.content[0]!.text, /CMOKit brand: a1b2c3d4/);

  const listed = (await call('brands_list')).structuredContent.brands;
  assert.deepEqual(
    listed.map((b: { line: string }) => b.line),
    ['CMOKit brand: a1b2c3d4', 'CMOKit brand: e5f6a7b8'],
  );

  // Each line's id reaches its own brand.
  const theirOwn = await call('brand_read', { brand: 'a1b2c3d4' });
  assert.equal(theirOwn.structuredContent.brand.slug, 'a1b2c3d4');
  const sharedOne = await call('brand_read', { brand: 'e5f6a7b8' });
  assert.equal(sharedOne.structuredContent.brand.slug, 'e5f6a7b8');
  assert.match(JSON.stringify(sharedOne.structuredContent), /Robots for bakeries/);
});

test("without billing, a person who is no customer's user is told to ask whoever runs the server", async () => {
  const { rpc } = await server();
  const response = await rpc(null, 'ada-chose-nothing', 'tools/call', {
    name: 'account_status',
    arguments: {},
  });
  const { result } = (await response.json()) as {
    result: { isError: boolean; content: { text: string }[] };
  };
  assert.equal(result.isError, true);
  assert.match(result.content[0]!.text, /Ask whoever runs it/);
});

test("a person is refused at another customer's address", async () => {
  const { rpc } = await server();
  assert.equal((await rpc('acme', 'bob-token', 'tools/list')).status, 403);
  assert.equal(
    (await rpc('globex', 'ada-token', 'tools/call', { name: 'brand_read', arguments: {} })).status,
    403,
  );
  assert.equal((await rpc('globex', 'bob-token', 'tools/list')).status, 200);
});

test('MCP over Streamable HTTP, statelessly: initialize, notifications, tools', async () => {
  const { rpc, handle } = await server();
  const init = (await (
    await rpc('acme', 'ada-token', 'initialize', {
      protocolVersion: '2025-06-18',
      capabilities: {},
      clientInfo: { name: 'test', version: '1' },
    })
  ).json()) as any;
  assert.equal(init.result.protocolVersion, '2025-06-18');
  assert.match(init.result.instructions, /brand_read before writing/);
  assert.match(init.result.instructions, /Never accept a credential/);
  assert.equal((await rpc('acme', 'ada-token', 'notifications/initialized', {}, null)).status, 202);
  assert.equal(
    (
      await handle(
        new Request(`${ORIGIN}/customers/acme/mcp`, {
          headers: { authorization: 'Bearer ada-token' },
        }),
      )
    ).status,
    405,
  );
  const listed = (await (await rpc('acme', 'ada-token', 'tools/list')).json()) as any;
  assert.deepEqual(
    listed.result.tools.map((t: { name: string }) => t.name),
    [
      'brands_list',
      'account_status',
      'setup_check',
      'boost_propose',
      'boost_change',
      'boost_results',
      'messages_read',
      'messages_show',
      'brand_read',
      'brand_maker',
      'brand_change',
      'brand_history',
      'offers_list',
      'piece_save',
      'piece_show',
      'piece_make',
      'piece_maker',
      'piece_render',
      'posts_find',
      'work_status',
      'pieces_list',
      'experiment_save',
      'experiments_list',
      'plan_show',
      'experiment_show',
      'results_read',
      'funnel_read',
      'card_trace',
      'waitlist_list',
      'waitlist_activate',
      'waitlist_decline',
    ],
  );
  assert.equal(
    listed.result.tools.find((t: { name: string }) => t.name === 'waitlist_list')._meta,
    undefined,
    'no card without a built card',
  );
  const cardOnly = (await (
    await rpc('acme', 'ada-token', 'tools/call', { name: 'piece_approve', arguments: { id: 'x' } })
  ).json()) as any;
  assert.equal(
    cardOnly.error.code,
    -32602,
    'a tool only a card calls is not there without the cards',
  );
  assert.deepEqual(init.result.capabilities, { tools: {} });
});

test('every tool has a title and read-only and destructive hints, and no input takes a credential', () => {
  const names = (schema: any): string[] =>
    Object.entries(schema.properties ?? {}).flatMap(([name, inner]: [string, any]) => [
      name,
      ...names(inner),
      ...(inner.items ? names(inner.items) : []),
    ]);
  for (const tool of TOOLS) {
    assert.ok(tool.title && tool.annotations.title, `${tool.name} has a title`);
    assert.equal(typeof tool.annotations.readOnlyHint, 'boolean');
    assert.equal(typeof tool.annotations.destructiveHint, 'boolean');
    for (const name of names(tool.inputSchema))
      assert.doesNotMatch(name, /key|token|secret|password|credential/i, `${tool.name}.${name}`);
  }
});

/** A tool input's JSON Schema, as far as descriptions go. */
interface PropertySchema {
  description?: string;
  properties?: Record<string, PropertySchema>;
  items?: PropertySchema;
  anyOf?: PropertySchema[];
  oneOf?: PropertySchema[];
  additionalProperties?: PropertySchema | boolean;
}

/** Where in a schema a property has no description, as tool.property.inner paths, however deep. */
function undescribed(schema: PropertySchema, path: string): string[] {
  const extra = schema.additionalProperties;
  return [
    ...Object.entries(schema.properties ?? {}).flatMap(([name, property]) => [
      ...(property.description?.trim() ? [] : [`${path}.${name}`]),
      ...undescribed(property, `${path}.${name}`),
    ]),
    ...(schema.items ? undescribed(schema.items, `${path}[]`) : []),
    ...[...(schema.anyOf ?? []), ...(schema.oneOf ?? [])].flatMap((option) =>
      undescribed(option, path),
    ),
    ...(extra && typeof extra === 'object' ? undescribed(extra, `${path}{}`) : []),
  ];
}

test('every tool takes exactly the input its published contract records, prose aside', () => {
  // Every card built, as hosted CMOKit runs and as scripts/contracts.ts writes the contract.
  const apps = {
    waitlist: '',
    setup: '',
    boost: '',
    make: '',
    status: '',
    brief: '',
    brand: '',
    plan: '',
    messages: '',
    probe: '',
  };
  const committed = readFileSync(
    join(import.meta.dirname, '..', '..', '..', 'docs', 'contracts', 'mcp-tools.json'),
    'utf8',
  );
  assert.equal(toolsContract(listTools(apps) as { name: string }[]), committed);
  for (const tool of TOOLS)
    assert.ok(
      !('description' in tool.inputSchema),
      `${tool.name}'s input object adds no description of its own`,
    );
});

test('every property of every tool input says what it is, however deep it sits', () => {
  assert.deepEqual(
    undescribed(
      {
        properties: {
          a: { description: 'A.', properties: { b: {} } },
          c: { description: ' ', items: { properties: { d: { description: 'D.' }, e: {} } } },
          f: { description: 'F.', anyOf: [{ properties: { g: {} } }] },
        },
      },
      'sample',
    ),
    ['sample.a.b', 'sample.c', 'sample.c[].e', 'sample.f.g'],
    'the check finds a property missing a description at any depth',
  );
  assert.deepEqual(
    TOOLS.flatMap((tool) => undescribed(tool.inputSchema as PropertySchema, tool.name)),
    [],
  );
});

test("an experiment's metrics each say what they are", () => {
  type Schema = { description?: string; properties?: Record<string, Schema>; items?: Schema };
  const save: Schema | undefined = TOOLS.find((t) => t.name === 'experiment_save')?.inputSchema;
  const design = save?.properties?.design?.properties;
  assert.match(design?.metric?.description ?? '', /primary metric/);
  assert.match(design?.tiebreakers?.items?.description ?? '', /tiebreaker/);
});

test("a tool call reaches only its customer's records, and a refusal is a tool error", async () => {
  const { call } = await server();
  const brand = await call('acme', 'ada-token', 'brand_read');
  assert.equal(brand.structuredContent.version, 1);
  assert.equal((await call('globex', 'bob-token', 'brand_read')).structuredContent.version, 0);
  const planned = await call('acme', 'ada-token', 'piece_save', {
    signal: 'planned',
    week: '2026-W47',
    offer: 'supper',
    format: 'teaser',
    kind: 'reel',
    destination: 'https://luma.com/supper-nov',
  });
  assert.equal(
    planned.structuredContent.links.instagram,
    'https://luma.com/supper-nov?utm_source=instagram&utm_medium=social&utm_campaign=supper&utm_content=p1',
  );
  assert.equal((await call('acme', 'ada-token', 'pieces_list')).structuredContent.items.length, 1);
  assert.equal(
    (await call('globex', 'bob-token', 'pieces_list')).structuredContent.items.length,
    0,
  );
  const refused = await call('acme', 'ada-token', 'brand_change', {
    base_version: 0,
    reason: 'x',
    sections: { voice: 'y' },
  });
  assert.equal(refused.isError, true);
  assert.match(refused.content[0]!.text, /now version 1/);
  const status = await call('acme', 'ada-token', 'account_status');
  assert.doesNotMatch(
    JSON.stringify(status),
    new RegExp(CALENDAR_KEY),
    'no result carries a stored credential',
  );
});

test("waitlist_list reads its own customer's waitlist, ranked as the account page ranks it", async () => {
  const { call, acme } = await server();
  const di = await acme.customer.waitlistJoin('di@example.com');
  await acme.customer.waitlistJoin('cy@example.com', { ref: di.code });
  const listed = (await call('acme', 'ada-token', 'waitlist_list')).structuredContent.people;
  assert.deepEqual(
    listed.map((p: { email: string; referrals: number }) => [p.email, p.referrals]),
    [
      ['di@example.com', 1],
      ['cy@example.com', 0],
    ],
  );
  assert.deepEqual(
    (await call('globex', 'bob-token', 'waitlist_list')).structuredContent.people,
    [],
  );
});

test('waitlist_activate and waitlist_decline change one person and answer the whole waitlist', async () => {
  const { call, acme } = await server();
  await acme.customer.waitlistJoin('di@example.com');
  await acme.customer.waitlistJoin('cy@example.com');
  const declined = await call('acme', 'ada-token', 'waitlist_decline', { email: 'cy@example.com' });
  assert.deepEqual(
    declined.structuredContent.people.map((p: { email: string; declined: string | null }) => [
      p.email,
      p.declined !== null,
    ]),
    [
      ['di@example.com', false],
      ['cy@example.com', true],
    ],
  );
  const refused = await call('acme', 'ada-token', 'waitlist_activate', { email: 'cy@example.com' });
  assert.equal(refused.isError, true);
  assert.match(refused.content[0]!.text, /Restore them/);
  await call('acme', 'ada-token', 'waitlist_decline', { email: 'cy@example.com', restore: true });
  const activated = await call('acme', 'ada-token', 'waitlist_activate', {
    email: 'CY@example.com ',
  });
  assert.ok(
    activated.structuredContent.people.find((p: { email: string }) => p.email === 'cy@example.com')
      .activated,
  );
  assert.match(
    (await call('acme', 'ada-token', 'waitlist_decline', { email: 'cy@example.com' })).content[0]!
      .text,
    /already activated/,
  );
  assert.match(
    (await call('acme', 'ada-token', 'waitlist_activate', { email: 'nobody@example.com' }))!
      .content[0]!.text,
    /not on the waitlist/,
  );
  assert.match(
    (await call('acme', 'ada-token', 'waitlist_activate', {})).content[0]!.text,
    /Give the person's address/,
  );
  assert.deepEqual(
    (await call('globex', 'bob-token', 'waitlist_list')).structuredContent.people,
    [],
    'another brand is untouched',
  );
});

test("with the cards built, the waitlist and setup tools name theirs, and a card is read with the look's fonts from this origin", async () => {
  const acme = await readyCustomer();
  const handle = createContentServer({
    issuer: 'https://auth.example',
    audience: ORIGIN,
    tokens,
    customer: () => acme.customer,
    apps: {
      waitlist: '<!doctype html><html><head><title>card</title></head><body>card</body></html>',
      setup: '<!doctype html><html><head><title>setup</title></head><body>setup</body></html>',
      boost: '<!doctype html><html><head><title>boost</title></head><body>boost</body></html>',
      make: '<!doctype html><html><head><title>make</title></head><body>make</body></html>',
      status: '<!doctype html><html><head><title>status</title></head><body>status</body></html>',
      brief: '<!doctype html><html><head><title>brief</title></head><body>brief</body></html>',
      brand: '<!doctype html><html><head><title>brand</title></head><body>brand</body></html>',
      plan: '<!doctype html><html><head><title>plan</title></head><body>plan</body></html>',
      messages:
        '<!doctype html><html><head><title>messages</title></head><body>messages</body></html>',
      probe: '<!doctype html><html><head><title>probe</title></head><body>probe</body></html>',
    },
  });
  const rpc = async (method: string, params: object = {}) =>
    (await (
      await handle(
        new Request(`${ORIGIN}/customers/acme/mcp`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', authorization: 'Bearer ada-token' },
          body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
        }),
      )
    ).json()) as any;
  assert.deepEqual(
    (await rpc('initialize', { protocolVersion: '2025-06-18' })).result.capabilities,
    { tools: {}, resources: {} },
  );
  const tools = (await rpc('tools/list')).result.tools as { name: string; _meta?: any }[];
  for (const name of ['waitlist_list', 'waitlist_activate', 'waitlist_decline']) {
    const meta = tools.find((t) => t.name === name)!._meta;
    assert.equal(meta.ui.resourceUri, 'ui://cmokit/waitlist.html');
    assert.equal(meta['ui/resourceUri'], 'ui://cmokit/waitlist.html');
  }
  assert.equal(tools.find((t) => t.name === 'brand_read')!._meta, undefined);
  assert.deepEqual(tools.find((t) => t.name === 'account_status')!._meta.ui, {
    resourceUri: 'ui://cmokit/setup.html',
  });
  assert.equal(
    tools.find((t) => t.name === 'connection_disconnect'),
    undefined,
    'the setup card disconnects nothing itself; it links to the account page',
  );
  const listed = (await rpc('resources/list')).result.resources;
  assert.deepEqual(
    listed.map((r: { uri: string; mimeType: string }) => [r.uri, r.mimeType]),
    [
      ['ui://cmokit/waitlist.html', 'text/html;profile=mcp-app'],
      ['ui://cmokit/setup.html', 'text/html;profile=mcp-app'],
      ['ui://cmokit/boost.html', 'text/html;profile=mcp-app'],
      ['ui://cmokit/make.html', 'text/html;profile=mcp-app'],
      ['ui://cmokit/status.html', 'text/html;profile=mcp-app'],
      ['ui://cmokit/brief.html', 'text/html;profile=mcp-app'],
      ['ui://cmokit/brand.html', 'text/html;profile=mcp-app'],
      ['ui://cmokit/plan.html', 'text/html;profile=mcp-app'],
      ['ui://cmokit/messages.html', 'text/html;profile=mcp-app'],
      ['ui://cmokit/probe.html', 'text/html;profile=mcp-app'],
    ],
  );
  assert.deepEqual(
    tools.find((t) => t.name === 'boost_approve')!._meta.ui,
    { resourceUri: 'ui://cmokit/boost.html', visibility: ['app'] },
    'only the card spends',
  );
  assert.deepEqual(tools.find((t) => t.name === 'boost_propose')!._meta.ui, {
    resourceUri: 'ui://cmokit/boost.html',
  });
  assert.deepEqual(tools.find((t) => t.name === 'piece_make')!._meta.ui, {
    resourceUri: 'ui://cmokit/make.html',
  });
  assert.deepEqual(
    tools.find((t) => t.name === 'piece_step')!._meta.ui,
    { resourceUri: 'ui://cmokit/make.html', visibility: ['app'] },
    'only the card marks a step done',
  );
  assert.deepEqual(tools.find((t) => t.name === 'work_status')!._meta.ui, {
    resourceUri: 'ui://cmokit/status.html',
  });
  assert.deepEqual(tools.find((t) => t.name === 'piece_show')!._meta.ui, {
    resourceUri: 'ui://cmokit/brief.html',
  });
  assert.deepEqual(
    tools.find((t) => t.name === 'piece_approve')!._meta.ui,
    { resourceUri: 'ui://cmokit/brief.html', visibility: ['app'] },
    'only the card approves a piece',
  );
  assert.deepEqual(
    tools.find((t) => t.name === 'piece_edit')!._meta.ui,
    { resourceUri: 'ui://cmokit/brief.html', visibility: ['app'] },
    "only the card saves the person's own edit",
  );
  assert.deepEqual(
    tools.find((t) => t.name === 'boost_options')!._meta.ui,
    { resourceUri: 'ui://cmokit/make.html', visibility: ['app'] },
    'only the make card reads what a boost can be proposed with',
  );
  assert.deepEqual(tools.find((t) => t.name === 'brand_change')!._meta.ui, {
    resourceUri: 'ui://cmokit/brand.html',
  });
  assert.equal(
    tools.find((t) => t.name === 'messages_read')!._meta,
    undefined,
    'reading messages opens no card',
  );
  assert.deepEqual(tools.find((t) => t.name === 'messages_show')!._meta.ui, {
    resourceUri: 'ui://cmokit/messages.html',
  });
  assert.deepEqual(
    tools.find((t) => t.name === 'message_send')!._meta.ui,
    { resourceUri: 'ui://cmokit/messages.html', visibility: ['app'] },
    'only the card sends a message',
  );
  assert.deepEqual(
    tools.find((t) => t.name === 'brand_approve')!._meta.ui,
    { resourceUri: 'ui://cmokit/brand.html', visibility: ['app'] },
    'only the card saves the brand context',
  );
  assert.deepEqual(tools.find((t) => t.name === 'plan_show')!._meta.ui, {
    resourceUri: 'ui://cmokit/plan.html',
  });
  assert.deepEqual(tools.find((t) => t.name === 'experiment_show')!._meta.ui, {
    resourceUri: 'ui://cmokit/plan.html',
  });
  assert.deepEqual(
    tools.find((t) => t.name === 'experiments_start')!._meta.ui,
    { resourceUri: 'ui://cmokit/plan.html', visibility: ['app'] },
    'only the card starts an experiment',
  );
  assert.deepEqual(
    tools.find((t) => t.name === 'plan_approve')!._meta.ui,
    { resourceUri: 'ui://cmokit/plan.html', visibility: ['app'] },
    'only the card approves the week',
  );
  assert.match(
    (await rpc('resources/read', { uri: 'ui://cmokit/setup.html' })).result.contents[0].text,
    /<title>setup<\/title>/,
  );

  const [content] = (await rpc('resources/read', { uri: 'ui://cmokit/waitlist.html' })).result
    .contents;
  assert.equal(content.mimeType, 'text/html;profile=mcp-app');
  assert.match(
    content.text,
    new RegExp(`url\\(${ORIGIN}/fonts/display.woff2\\)[^<]*</style></head>`),
  );
  assert.deepEqual(
    content._meta.ui.csp,
    { resourceDomains: [ORIGIN, 'https://assets.claude.ai'], connectDomains: [ORIGIN] },
    'every card sends its taps to this server',
  );
  const [make] = (await rpc('resources/read', { uri: 'ui://cmokit/make.html' })).result.contents;
  assert.deepEqual(
    make._meta.ui.csp,
    {
      resourceDomains: [
        ORIGIN,
        'https://assets.claude.ai',
        'https://*.cdninstagram.com',
        'https://*.fbcdn.net',
      ],
      connectDomains: [ORIGIN],
    },
    "the make card shows a found post's cover",
  );
  assert.equal((await rpc('resources/read', { uri: 'ui://cmokit/other.html' })).error.code, -32002);
});

test('the one-time page takes a key once, and never through MCP', async () => {
  const { handle, call } = await server();
  const fresh = await call('globex', 'bob-token', 'account_status');
  const link = fresh.structuredContent.missing[0].link as string;
  assert.ok(link.startsWith(`${ORIGIN}/customers/globex/connect?t=`));
  const page = await handle(new Request(link));
  assert.equal(page.status, 200);
  assert.match(await page.text(), /type="password"/);
  assert.equal(page.headers.get('cache-control'), 'no-store');

  const token = new URL(link).searchParams.get('t')!;
  const post = (key: string) =>
    handle(
      new Request(`${ORIGIN}/customers/globex/connect`, {
        method: 'POST',
        body: new URLSearchParams({ t: token, key }),
      }),
    );
  const wrong = await post('nope');
  assert.equal(wrong.status, 400);
  assert.match(await wrong.text(), /did not accept/);
  const right = await post(CALENDAR_KEY);
  assert.match(await right.text(), /is connected/);
  assert.equal((await post(CALENDAR_KEY)).status, 410);
  assert.equal((await handle(new Request(link))).status, 410);
  assert.equal(
    (await call('globex', 'bob-token', 'account_status')).structuredContent.missing.length,
    0,
  );
  assert.equal(
    (await handle(new Request(`${ORIGIN}/customers/acme/connect?t=${token}`))).status,
    410,
    'a link is for its own customer',
  );
});

test('a user who has not accepted the terms is offered account_status alone, whose link accepts them once', async () => {
  const acme = await readyCustomer();
  const terms = { url: 'https://cmokit.example/beta-terms', version: '2026-11-10' };
  const handle = createContentServer({
    issuer: 'https://auth.example',
    audience: ORIGIN,
    tokens,
    customer: () => acme.customer,
    terms: async () => terms,
  });
  const rpc = async (method: string, params: object = {}) => {
    const response = await handle(
      new Request(`${ORIGIN}/customers/acme/mcp`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: 'Bearer ada-token' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
      }),
    );
    return ((await response.json()) as { result: any }).result;
  };

  assert.deepEqual(
    (await rpc('tools/list')).tools.map((t: { name: string }) => t.name),
    ['account_status'],
  );
  const brand = await rpc('tools/call', { name: 'brand_read', arguments: {} });
  assert.equal(brand.isError, true);
  assert.match(brand.content[0].text, /beta terms/);

  const status = (await rpc('tools/call', { name: 'account_status', arguments: {} }))
    .structuredContent;
  const item = status.missing[0];
  assert.equal(item.what, 'terms');
  assert.equal(item.terms, terms.url);
  const link = new URL(item.link);
  assert.equal(link.pathname, '/customers/acme/terms');

  const page = await handle(new Request(link));
  assert.equal(page.status, 200);
  assert.match(await page.text(), /https:\/\/cmokit\.example\/beta-terms/);
  const post = (fields: Record<string, string>) =>
    handle(
      new Request(`${ORIGIN}/customers/acme/terms`, {
        method: 'POST',
        body: new URLSearchParams(fields),
      }),
    );
  assert.equal(
    (await post({ t: link.searchParams.get('t')! })).status,
    400,
    'the box must be ticked',
  );
  assert.equal((await post({ t: 'forged', accept: 'yes' })).status, 410);
  assert.equal((await post({ t: link.searchParams.get('t')!, accept: 'yes' })).status, 200);
  assert.equal(
    (await post({ t: link.searchParams.get('t')!, accept: 'yes' })).status,
    410,
    'a link works once',
  );
  assert.equal(
    (await handle(new Request(`${ORIGIN}/customers/acme/connect?t=${link.searchParams.get('t')}`)))
      .status,
    410,
    'a terms link connects nothing',
  );

  assert.ok((await rpc('tools/list')).tools.length > 1);
  assert.equal((await rpc('tools/call', { name: 'brand_read', arguments: {} })).isError, undefined);
  assert.equal(
    (
      await rpc('tools/call', { name: 'account_status', arguments: {} })
    ).structuredContent.missing.some((m: { what: string }) => m.what === 'terms'),
    false,
  );

  // A new version of the terms is accepted again.
  const renewed = createContentServer({
    issuer: 'https://auth.example',
    audience: ORIGIN,
    tokens,
    customer: () => acme.customer,
    terms: async () => ({ ...terms, version: '2026-12-01' }),
  });
  const listed = await renewed(
    new Request(`${ORIGIN}/customers/acme/mcp`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer ada-token' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    }),
  );
  const list = (await listed.json()) as { result: { tools: unknown[] } };
  assert.equal(list.result.tools.length, 1);
});

test('without terms, the terms page does not exist', async () => {
  const { handle } = await server();
  assert.equal((await handle(new Request(`${ORIGIN}/customers/acme/terms?t=x`))).status, 404);
  const acme = await readyCustomer();
  const unset = createContentServer({
    issuer: 'https://auth.example',
    audience: ORIGIN,
    tokens,
    customer: () => acme.customer,
    terms: async () => undefined,
  });
  assert.equal(
    (await unset(new Request(`${ORIGIN}/customers/acme/terms?t=x`))).status,
    404,
    'nor when no terms are published',
  );
});

test('terms ticked at sign-in are kept with the customer at the first call, and an older version still asks', async () => {
  const acme = await readyCustomer();
  const terms = { url: 'https://cmokit.example/beta-terms', version: '2026-11-11' };
  const signedIn: Tokens = {
    async check(token) {
      if (token === 'ticked') return { person: 'ada', audience: ORIGIN, terms: '2026-11-11' };
      if (token === 'ticked-before')
        return { person: 'ada', audience: ORIGIN, terms: '2026-10-01' };
      return undefined;
    },
  };
  const handle = createContentServer({
    issuer: 'https://auth.example',
    audience: ORIGIN,
    tokens: signedIn,
    customer: () => acme.customer,
    terms: async () => terms,
  });
  const list = async (token: string) => {
    const response = await handle(
      new Request(`${ORIGIN}/customers/acme/mcp`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
      }),
    );
    return ((await response.json()) as { result: { tools: unknown[] } }).result.tools.length;
  };
  assert.equal(
    await list('ticked-before'),
    1,
    'a sign-in that ticked another version accepts nothing',
  );
  assert.equal(await acme.customer.termsAccepted('ada', '2026-11-11'), false);
  assert.equal(await list('ticked'), TOOLS.filter((t) => !t.cardOnly && t.card !== 'probe').length);
  assert.equal(await acme.customer.termsAccepted('ada', '2026-11-11'), true);
  const kept = JSON.parse((await acme.customer.exportAll()).json).terms;
  assert.deepEqual(
    kept.map((t: { person: string; version: string }) => [t.person, t.version]),
    [['ada', '2026-11-11']],
  );
});

test("the first time a user's Claude connects is noted, and nothing else is", async () => {
  const { rpc, acme } = await server();
  assert.equal(await acme.customer.claudeConnected('ada'), false);
  await rpc('acme', 'ada-token', 'tools/list');
  assert.equal(await acme.customer.claudeConnected('ada'), false, 'only initializing counts');
  await rpc('acme', 'ada-token', 'initialize', {
    protocolVersion: '2025-11-25',
    capabilities: {},
    clientInfo: { name: 'claude', version: '1' },
  });
  assert.equal(await acme.customer.claudeConnected('ada'), true);
  assert.equal(JSON.parse((await acme.customer.exportAll()).json).claude.length, 1);
});

/** A token sealed for acme's upload test card, for one use, as of `now`. */
const sealed = (use: 'tap' | 'trace' | 'probe', now = Date.now()) =>
  tapToken({ brand: 'acme', person: 'ada', card: 'probe', use }, KEY, now);

test('the upload probe counts what its card sends to the address sealed for it, and keeps nothing', async () => {
  const acme = await readyCustomer();
  const page = '<!doctype html><html><head><title>card</title></head><body>card</body></html>';
  const handle = createContentServer({
    issuer: 'https://auth.example',
    audience: ORIGIN,
    tokens,
    customer: () => acme.customer,
    apps: {
      waitlist: page,
      setup: page,
      boost: page,
      make: page,
      status: page,
      brief: page,
      brand: page,
      plan: page,
      messages: page,
      probe: page,
    },
    tapSecret: KEY,
  });
  const rpc = async (method: string, params: object = {}) =>
    (
      (await (
        await handle(
          new Request(`${ORIGIN}/customers/acme/mcp`, {
            method: 'POST',
            headers: { authorization: 'Bearer ada-token', 'content-type': 'application/json' },
            body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
          }),
        )
      ).json()) as any
    ).result;
  const called = await rpc('tools/call', { name: 'upload_probe', arguments: {} });
  const address: string = called.structuredContent.probe;
  assert.deepEqual(called.structuredContent.brand, { slug: 'acme', name: 'acme' });
  assert.match(address, new RegExp(`^${ORIGIN}/probe/upload/[A-Za-z0-9_-]{40,600}$`));
  const read = async (uri: string) =>
    (await rpc('resources/read', { uri })).contents[0]._meta.ui.csp;
  assert.deepEqual((await read('ui://cmokit/probe.html')).connectDomains, [ORIGIN]);

  const preflight = await handle(new Request(address, { method: 'OPTIONS' }));
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('access-control-allow-origin'), '*');
  const clip = new Uint8Array(3 * 1024 * 1024).fill(7);
  clip.set([0, 0, 0, 0x20, 0x66, 0x74, 0x79, 0x70], 0);
  const send = (to: string) =>
    handle(
      new Request(to, {
        method: 'POST',
        headers: { 'content-type': 'video/quicktime' },
        body: clip,
      }),
    );
  const sent = await send(address);
  assert.deepEqual(await sent.json(), {
    bytes: clip.byteLength,
    type: 'video/quicktime',
    head: '0000002066747970' + '07070707',
  });
  assert.equal((await handle(new Request(address))).status, 405);

  // Only an address sealed for the upload test, and not lapsed, takes a file.
  const refused = async (to: string) => {
    const answer = await send(to);
    assert.equal(answer.status, 401, to);
    assert.equal(answer.headers.get('access-control-allow-origin'), '*');
    const body: { error: string } = await answer.json();
    assert.match(body.error, /lapsed/);
  };
  await refused(`${ORIGIN}/probe/upload/${await sealed('tap')}`);
  await refused(`${ORIGIN}/probe/upload/${await sealed('trace')}`);
  await refused(
    `${ORIGIN}/probe/upload/${await sealed('probe', Date.now() - (TAP_SECONDS + 60) * 1000)}`,
  );
  await refused(`${ORIGIN}/probe/upload/${'x'.repeat(48)}`);
  assert.notEqual((await send(`${ORIGIN}/probe/upload`)).status, 200, 'no address, no upload');
});

test('a server that seals no addresses refuses the upload test', async () => {
  const acme = await readyCustomer();
  const page = '<!doctype html><html><body>card</body></html>';
  const handle = createContentServer({
    issuer: 'https://auth.example',
    audience: ORIGIN,
    tokens,
    customer: () => acme.customer,
    apps: {
      waitlist: page,
      setup: page,
      boost: page,
      make: page,
      status: page,
      brief: page,
      brand: page,
      plan: page,
      messages: page,
      probe: page,
    },
  });
  const answer: { result: { isError?: boolean; content: { text: string }[] } } = await (
    await handle(
      new Request(`${ORIGIN}/customers/acme/mcp`, {
        method: 'POST',
        headers: { authorization: 'Bearer ada-token', 'content-type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'tools/call',
          params: { name: 'upload_probe', arguments: {} },
        }),
      }),
    )
  ).json();
  assert.equal(answer.result.isError, true);
  assert.match(answer.result.content[0]!.text, /takes no uploads from a card/);
  const upload = await handle(
    new Request(`${ORIGIN}/probe/upload/${'x'.repeat(48)}`, { method: 'POST', body: 'x' }),
  );
  assert.equal(upload.status, 401);
});

test('a person removed from a brand can no longer reach it, and its other users still can', async () => {
  const { rpc, call, acme } = await server();
  await acme.customer.addUser('bob');
  assert.equal((await call('acme', 'bob-token', 'brand_read')).isError, undefined);
  assert.equal(await acme.customer.userRemove('ada', 'bob'), true);
  for (const method of ['tools/list', 'tools/call']) {
    const refused = await rpc('acme', 'bob-token', method, { name: 'brand_read', arguments: {} });
    assert.equal(refused.status, 403, method);
    assert.equal(await refused.text(), 'This account is not a user of this customer.');
  }
  assert.equal((await call('acme', 'ada-token', 'brand_read')).isError, undefined);
});
