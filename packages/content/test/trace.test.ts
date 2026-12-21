import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createContentServer, type Tokens } from '../src/index.ts';
import { TAP_LAPSED, TAP_SECONDS, tapToken } from '../src/taps.ts';
import { TRACE_ROWS } from '../src/trace.ts';
import { KEY, readyCustomer } from './fixtures.ts';

/** Where an answer carries what a host hands a card and not the model. */
const META = '_meta';
const ORIGIN = 'https://content.example';
const tokens: Tokens = {
  async check(token) {
    if (token === 'ada-token') return { person: 'ada', audience: ORIGIN };
    return undefined;
  },
};
const page = '<html><head><title>card</title></head><body></body></html>';
const apps = {
  waitlist: page,
  setup: page,
  boost: page,
  make: page,
  status: page,
  brief: page,
  brand: page,
  plan: page,
  messages: page,
};

async function traced() {
  const { customer } = await readyCustomer();
  await customer.pieceSave('ada', {
    signal: 'planned',
    week: '2026-W46',
    offer: 'supper',
    format: 'teaser',
    kind: 'reel',
    destination: 'https://supper.example/',
  });
  await customer.pieceSave('ada', {
    id: 'p1',
    signal: 'drafted',
    brief: {
      title: 'The quiet table',
      emotion: 'calm',
      seconds: 12,
      beats: [{ beat: 1, text: 'Sit with us' }],
    },
    handoff: { hooks: [{ text: 'Sit with us' }], caption: 'Join us Thursday.' },
  });
  const handle = createContentServer({
    issuer: 'https://auth.example',
    audience: ORIGIN,
    tokens,
    apps,
    tapSecret: KEY,
    customer: () => customer,
  });
  const mcp = async (method: string, params: object) =>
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
  return { customer, handle, mcp };
}

test("the trace shows each hop of a tap: the card fetched and its build, the card's own reports, and the tap that saved", async () => {
  const { customer, handle, mcp } = await traced();
  const read = await mcp('resources/read', { uri: 'ui://cmokit/brief.html' });
  const html: string = read.contents[0].text;
  const build = html.match(/<meta name="cmokit-build" content="([0-9a-f]+)">/)?.[1];
  const report = html.match(/<meta name="cmokit-trace" content="([^"]+)">/)?.[1];
  assert.ok(build, 'the page names its build');
  assert.match(
    report!,
    new RegExp(`^${ORIGIN}/trace/[A-Za-z0-9_-]+$`),
    'and where the card reports, sealed',
  );
  assert.equal(read.contents[0]._meta['cmokit/build'], build);

  const shown = await mcp('tools/call', { name: 'piece_show', arguments: { id: 'p1' } });
  const card = (event: string, fields: object = {}) =>
    handle(
      new Request(report!, {
        method: 'POST',
        headers: { 'content-type': 'text/plain' },
        body: JSON.stringify({ event, build, ...fields }),
      }),
    );
  assert.equal((await card('load')).status, 204);
  await card('result', {
    tap: true,
    host: 'Claude 1.0',
    server_tools: true,
    person: 'ada@example.com',
  });
  await card('click', { button: 'approve' });
  // A card whose connections are blocked reports by an image's address instead.
  const image = btoa(JSON.stringify({ event: 'unreached', detail: 'fetch failed: blocked' }))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
  assert.equal((await handle(new Request(`${report}?r=${image}`))).status, 204);
  await handle(
    new Request(shown._meta['cmokit/tap'], {
      method: 'POST',
      body: JSON.stringify({
        name: 'piece_approve',
        arguments: { id: 'p1', seen: shown.structuredContent.piece.updated_at },
      }),
    }),
  );

  const rows = (await mcp('tools/call', { name: 'card_trace', arguments: {} })).structuredContent
    .rows;
  assert.deepEqual(
    rows.map((r: any) => `${r.source} ${r.event}`),
    [
      'server card-fetched',
      'server call',
      'card load',
      'card result',
      'card click',
      'card unreached',
      'server tap',
    ],
  );
  assert.deepEqual(rows[0].fields, { card: 'ui://cmokit/brief.html', build });
  assert.deepEqual(rows[1].fields, {
    tool: 'piece_show',
    by: 'host',
    card: 'brief',
    outcome: 'done',
    tap_address: true,
  });
  assert.equal(rows[3].fields.host, 'Claude 1.0');
  assert.equal(rows[3].fields.person, undefined, 'a card reports only the fields the trace keeps');
  assert.equal(rows[3].fields.via, 'fetch');
  assert.equal(rows[4].fields.button, 'approve', 'the click names the button');
  assert.equal(rows[5].fields.via, 'image');
  assert.deepEqual(rows[6].fields, {
    tool: 'piece_approve',
    by: 'tap',
    card: 'brief',
    outcome: 'done',
    tap_address: true,
  });
  assert.equal(
    (await mcp('tools/call', { name: 'card_trace', arguments: {} })).structuredContent.rows.length,
    rows.length,
    'reading the trace adds nothing to it',
  );
  assert.equal((await customer.pieceShow('p1')).piece.status, 'approved');
});

test('a tap CMOKit refuses is traced with why, a lapsed card still reports, marked so, and a forged address adds nothing', async () => {
  const { customer, handle, mcp } = await traced();
  const ago = Date.now() - TAP_SECONDS * 1000 - 5000;
  const lapsedTap = await tapToken(
    { brand: 'acme', person: 'ada', card: 'brief', use: 'tap' },
    KEY,
    ago,
  );
  const lapsed = await tapToken(
    { brand: 'acme', person: 'ada', card: 'brief', use: 'trace' },
    KEY,
    ago,
  );
  await handle(
    new Request(`${ORIGIN}/tap/${lapsedTap}`, { method: 'POST', body: '{"name":"piece_approve"}' }),
  );
  const fresh = await tapToken({ brand: 'acme', person: 'ada', card: 'brief', use: 'tap' }, KEY);
  await handle(
    new Request(`${ORIGIN}/tap/${fresh}`, { method: 'POST', body: '{"name":"brand_approve"}' }),
  );
  assert.equal(
    (
      await handle(
        new Request(`${ORIGIN}/trace/${lapsed}`, { method: 'POST', body: '{"event":"click"}' }),
      )
    ).status,
    204,
  );
  assert.equal(
    (
      await handle(
        new Request(`${ORIGIN}/trace/${'A'.repeat(80)}`, {
          method: 'POST',
          body: '{"event":"click"}',
        }),
      )
    ).status,
    404,
  );
  assert.equal(
    (
      await handle(
        new Request(
          `${ORIGIN}/trace/${await tapToken({ brand: 'acme', person: 'ada', card: 'brief', use: 'trace' }, KEY)}`,
          { method: 'POST', body: '{"event":"<script>"}' },
        ),
      )
    ).status,
    400,
  );

  const rows = await customer.traceRead();
  assert.deepEqual(
    rows.map((r) => [r.event, r.fields]),
    [
      ['tap-refused', { why: "tool brand_approve is not this card's", card: 'brief' }],
      ['click', { card: 'brief', via: 'fetch', lapsed: true }],
    ],
    "a lapsed tap names no brand it can be kept for; the lapsed card's report is kept",
  );
  assert.equal(
    (await mcp('tools/call', { name: 'card_trace', arguments: { since: 'yesterday' } })).isError,
    true,
  );
});

test("a card page's trace address never works as a tap, and a tap address never reports to the trace", async () => {
  const { customer, handle, mcp } = await traced();
  const read = await mcp('resources/read', { uri: 'ui://cmokit/brief.html' });
  const cardHtml: string = read.contents[0].text;
  const report = cardHtml.match(/<meta name="cmokit-trace" content="[^"]+\/trace\/([^"]+)">/)?.[1];
  assert.ok(report, 'the page carries its trace address');
  const shown = await mcp('tools/call', { name: 'piece_show', arguments: { id: 'p1' } });
  const asTap = await handle(
    new Request(`${ORIGIN}/tap/${report}`, {
      method: 'POST',
      body: JSON.stringify({
        name: 'piece_approve',
        arguments: { id: 'p1', seen: shown.structuredContent.piece.updated_at },
      }),
    }),
  );
  assert.equal(asTap.status, TAP_LAPSED);
  assert.equal((await customer.pieceShow('p1')).piece.status, 'drafted', 'nothing saved');
  const meta: Record<string, string> = shown[META];
  const tapping = meta['cmokit/tap']!.split('/tap/')[1];
  const asTrace = await handle(
    new Request(`${ORIGIN}/trace/${tapping}`, { method: 'POST', body: '{"event":"click"}' }),
  );
  assert.equal(asTrace.status, 404);
});

test('the trace keeps only its latest rows', async () => {
  const { customer } = await traced();
  for (let i = 0; i < TRACE_ROWS + 5; i++)
    await customer.traceAdd({ source: 'server', event: 'call', fields: { i } });
  const rows = await customer.traceRead({ limit: TRACE_ROWS });
  assert.equal(rows.length, TRACE_ROWS);
  assert.equal(rows[0]!.fields.i, 5);
  assert.equal(rows.at(-1)!.fields.i, TRACE_ROWS + 4);
});
