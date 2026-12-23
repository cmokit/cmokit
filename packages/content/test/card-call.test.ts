// A card's own call (apps/ui/call.ts, ADR-0049): a tap goes to CMOKit at the card's address, and through
// Claude when CMOKit says that address lapsed, as on a card drawn again long after it was shown, so the
// card still reads what stands now. Any other refusal is the answer. The host is a real App, never
// connected, and CMOKit's answers to the card's fetch are stood in for.

import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { App } from '@modelcontextprotocol/ext-apps';
import { callTool, keepTap, lapsed } from '../apps/ui/call.ts';
import { current } from '../apps/ui/fresh.ts';
import { CARD_CALL_KEY, CARD_CALL_META } from '../src/fresh.ts';
import { TAP_LAPSED } from '../src/taps.ts';

type Call = {
  name: string;
  arguments?: Record<string, unknown> | undefined;
  _meta?: Record<string, unknown> | undefined;
};
type Answer = Awaited<ReturnType<App['callServerTool']>>;

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

/** CMOKit at the card's address: answers each tap with `answer`, and records where each went. */
function cmokit(answer: (url: string) => { status: number; body: unknown }) {
  const taps: string[] = [];
  globalThis.fetch = async (to: string | URL | Request) => {
    const url = typeof to === 'string' ? to : to instanceof URL ? to.href : to.url;
    taps.push(url);
    const { status, body } = answer(url);
    return new Response(JSON.stringify(body), { status });
  };
  return taps;
}

/** A card's host that answers each tool call with `answer`, and records the calls. */
function host(answer: (call: Call) => Answer) {
  const app = new App({ name: 'card', version: '1' });
  const calls: Call[] = [];
  app.callServerTool = async (call) => {
    calls.push(call);
    return answer(call);
  };
  return { app, calls };
}

const refusal = (text: string) => ({ content: [{ type: 'text', text }], isError: true });

/** Where a call carries what the model is not handed. */
const META = '_meta';

test('only the status CMOKit gives a lapsed address sends a call through Claude', () => {
  assert.equal(lapsed(TAP_LAPSED), true);
  for (const status of [200, 400, 403, 500]) assert.equal(lapsed(status), false, String(status));
});

test("a lapsed address sends the call through Claude, and the answer's new address takes the next tap", async () => {
  const old = 'https://cmokit.example/tap/old';
  const renewed = 'https://cmokit.example/tap/new';
  keepTap({ _meta: { 'cmokit/tap': old } });
  const taps = cmokit((url) =>
    url === old
      ? { status: TAP_LAPSED, body: refusal('This card has been open too long.') }
      : { status: 200, body: { structuredContent: { piece: { state: 'tapped' } } } },
  );
  const now = { piece: { id: 'p1', state: 'approved' } };
  const { app, calls } = host(() => ({
    structuredContent: now,
    content: [],
    _meta: { 'cmokit/tap': renewed },
  }));
  const read = { name: 'piece_show', arguments: { id: 'p1' } };

  const first = await callTool(app, read);
  assert.deepEqual(first.structuredContent, now, "Claude's answer, not the refusal");
  assert.deepEqual(
    calls.map(({ name, arguments: args }) => ({ name, arguments: args })),
    [read],
  );
  assert.equal(
    calls[0]?.[META]?.[CARD_CALL_META],
    true,
    "marked as the card's own, never Claude showing a new copy",
  );
  assert.deepEqual(taps, [old]);

  const second = await callTool(app, read);
  assert.deepEqual(second.structuredContent, { piece: { state: 'tapped' } });
  assert.deepEqual(taps, [old, renewed], 'the next tap goes to the new address');
  assert.equal(calls.length, 1, 'and not through Claude');
});

test("any other refusal at the card's address is the answer, and Claude makes no call", async () => {
  keepTap({ _meta: { 'cmokit/tap': 'https://cmokit.example/tap/live' } });
  cmokit(() => ({ status: 403, body: refusal('That is not a tool this card calls.') }));
  const { app, calls } = host(() => ({ structuredContent: { saved: true }, content: [] }));
  const result = await callTool(app, { name: 'piece_save', arguments: {} });
  assert.equal(result.isError, true);
  assert.equal(result.content?.[0]?.text, 'That is not a tool this card calls.');
  assert.deepEqual(calls, []);
});

test('a card drawn again after its address lapsed shows the brief as it stands, not as first handed', async () => {
  keepTap({ _meta: { 'cmokit/tap': 'https://cmokit.example/tap/lapsed' } });
  cmokit(() => ({ status: TAP_LAPSED, body: refusal('This card has been open too long.') }));
  const before = { piece: { id: 'p1' }, beats: [{ beat: 4, line: 'what it said when shown' }] };
  const after = { piece: { id: 'p1' }, beats: [{ beat: 4, line: 'what it says now' }] };
  const { app } = host(() => ({ structuredContent: after, content: [] }));
  const handed = {
    structuredContent: before,
    _meta: { 'cmokit/fresh': { name: 'piece_show', arguments: { id: 'p1' } } },
  };
  const shown = await current(handed, (call) => callTool(app, call));
  assert.deepEqual(shown.structuredContent, after);
});

test("each tap goes to the address the last answer gave, one at a time, and a read that opens no card keeps the card's own", async () => {
  keepTap({ [META]: { 'cmokit/tap': 'https://cmokit.example/tap/brief-0' } });
  // CMOKit gives each answer the next address: the make card's for a call that opens it, else the
  // brief card's next one.
  let given = 0;
  let open = 0;
  let most = 0;
  const taps: string[] = [];
  globalThis.fetch = async (to: string | URL | Request, init?: RequestInit) => {
    taps.push(typeof to === 'string' ? to : to instanceof URL ? to.href : to.url);
    open++;
    most = Math.max(most, open);
    await new Promise((settle) => setTimeout(settle, 5));
    open--;
    const body = typeof init?.body === 'string' ? init.body : '';
    const opens = body.includes('"piece_make"') && !body.includes('"cmokit/stay":true');
    const tap = opens
      ? 'https://cmokit.example/tap/make'
      : `https://cmokit.example/tap/brief-${++given}`;
    return Response.json({
      structuredContent: { piece: { id: 'p1' } },
      content: [],
      [META]: { 'cmokit/tap': tap },
    });
  };
  const { app } = host(() => ({ content: [] }));
  const next = { name: 'piece_make', arguments: { id: 'p1' } };
  await Promise.all([
    callTool(app, next, { stay: true }),
    callTool(app, { name: 'media_play', arguments: { links: [] } }),
    callTool(app, { name: 'piece_edit', arguments: { id: 'p1' } }),
  ]);
  assert.equal(most, 1, 'one call at a time');
  assert.deepEqual(
    taps,
    [0, 1, 2].map((n) => `https://cmokit.example/tap/brief-${n}`),
    "each at the address the answer before it gave, the brief card's own",
  );
  await callTool(app, next);
  await callTool(app, next);
  assert.deepEqual(
    taps.slice(3),
    ['https://cmokit.example/tap/brief-3', 'https://cmokit.example/tap/make'],
    'a call that opens the other card takes its address',
  );
});

test("a tap whose answer can't be read goes through Claude with the same key, so CMOKit applies it once", async () => {
  keepTap({ _meta: { 'cmokit/tap': 'https://cmokit.example/tap/live' } });
  const sent: string[] = [];
  globalThis.fetch = async (_to: string | URL | Request, init?: RequestInit) => {
    sent.push(typeof init?.body === 'string' ? init.body : '');
    // CMOKit took the tap, but its answer was cut off on the way back.
    return new Response('{"structuredContent":', { status: 200 });
  };
  const { app, calls } = host(() => ({
    structuredContent: { piece: { status: 'approved' } },
    content: [],
  }));
  const approve = { name: 'piece_approve', arguments: { id: 'p1' } };

  const result = await callTool(app, approve);
  assert.deepEqual(result.structuredContent, { piece: { status: 'approved' } });
  const tapped: Call = JSON.parse(sent[0]!);
  const key = tapped[META]?.[CARD_CALL_KEY];
  assert.equal(typeof key, 'string');
  const relayed = calls[0]?.[META];
  assert.equal(relayed?.[CARD_CALL_KEY], key, "the call through Claude carries the tap's key");

  await callTool(app, approve);
  const again: Call = JSON.parse(sent[1]!);
  assert.notEqual(again[META]?.[CARD_CALL_KEY], key, 'a new tap is a new key');
});
