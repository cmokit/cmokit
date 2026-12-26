import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createContentServer, type Tokens } from '../src/index.ts';
import { byCard, CARD_CALL_META, FRESH_META, freshOf } from '../src/fresh.ts';
import { TOOLS } from '../src/tools.ts';
import { App } from '@modelcontextprotocol/ext-apps';
import { callTool, keepTap, type Result } from '../apps/ui/call.ts';
import { current, freshCall, FRESH_META as CARD_FRESH_META, replaced } from '../apps/ui/fresh.ts';
import { unread } from '../apps/ui/host.ts';
import { TAP_LAPSED, TAP_META, tapToken, TAP_SECONDS } from '../src/taps.ts';
import { briefOf, state, waiting } from '../apps/brief/view.ts';
import { KEY, readyCustomer } from './fixtures.ts';

const ORIGIN = 'https://content.example';
const tokens: Tokens = {
  async check(token) {
    return token === 'ada-token' ? { person: 'ada', audience: ORIGIN } : undefined;
  },
};
/** A tool's result as Claude hands it to a card. */
type Answer = Awaited<ReturnType<App['callServerTool']>>;
/** Where a result carries what the model is not handed. */
const META = '_meta';
const page = '<html><head><title>card</title></head><body></body></html>';

// One answer of each kind each card shows, with the arguments of the call that answered it.
const SHOWN: Record<string, { args?: Record<string, unknown>; data: unknown }[]> = {
  brief: [{ data: { piece: { id: 'p7' } } }],
  make: [{ data: { piece: { id: 'p8' }, steps: [] } }],
  plan: [
    { args: { week: 'next' }, data: { week: { id: '2026-W51' }, experiments: [], pieces: [] } },
    { data: { week: null, experiments: [{ id: 'EXP-004' }], pieces: [] } },
  ],
  boost: [
    { data: { boost: { id: 'b3' } } },
    { args: { piece: 'p9' }, data: { boosts: [] } },
    { args: { experiment: 'EXP-002' }, data: { test: { id: 't4', boosts: [], most: 0 } } },
  ],
  brand: [{ data: { proposal: { id: 'c5' }, before: {}, after: {} } }],
  status: [{ args: { experiment: 'EXP-006' }, data: { sections: [] } }, { data: { sections: [] } }],
  messages: [{ args: { drafts: [{ conversation: 't1', text: 'Hi' }] }, data: { threads: [] } }],
  waitlist: [{ data: { people: [] } }],
  setup: [{ data: { connections: [] } }],
};

test('every card that acts reads what it shows again, by a read its own tap may make', () => {
  const cards = new Set(TOOLS.flatMap((t) => (t.card && t.card !== 'probe' ? [t.card] : [])));
  assert.deepEqual(
    [...cards].sort(),
    Object.keys(SHOWN).sort(),
    "each card that shows a tool's answer has its answers here",
  );
  for (const [card, answers] of Object.entries(SHOWN)) {
    for (const { args = {}, data } of answers) {
      const read = freshOf(card, args, data);
      assert.ok(read, `${card} reads again`);
      const tool = TOOLS.find((t) => t.name === read.name);
      assert.ok(tool, `${read.name} is a tool`);
      assert.equal(tool.annotations.readOnlyHint, true, `${read.name} only reads`);
      assert.equal(
        tool.card,
        card,
        `${read.name} is the ${card} card's own, so its tap may call it`,
      );
      const required = (tool.inputSchema as { required?: string[] }).required ?? [];
      for (const key of required)
        assert.ok(key in read.arguments, `${read.name} is given its ${key}`);
    }
  }
});

test('the read names the same thing the answer showed, never what a relative argument means later', () => {
  assert.deepEqual(freshOf('brief', {}, SHOWN.brief![0]!.data), {
    name: 'piece_show',
    arguments: { id: 'p7' },
  });
  assert.deepEqual(freshOf('make', {}, SHOWN.make![0]!.data), {
    name: 'piece_make',
    arguments: { id: 'p8' },
  });
  assert.deepEqual(
    freshOf('plan', { week: 'next' }, SHOWN.plan![0]!.data),
    { name: 'plan_show', arguments: { week: '2026-W51' } },
    'the week shown, not "next"',
  );
  assert.deepEqual(freshOf('plan', {}, SHOWN.plan![1]!.data), {
    name: 'experiment_show',
    arguments: { id: 'EXP-004' },
  });
  assert.deepEqual(freshOf('boost', {}, SHOWN.boost![0]!.data), {
    name: 'boost_show',
    arguments: { id: 'b3' },
  });
  assert.deepEqual(freshOf('boost', { piece: 'p9' }, SHOWN.boost![1]!.data), {
    name: 'boost_results',
    arguments: { piece: 'p9' },
  });
  assert.deepEqual(
    freshOf('boost', { experiment: 'EXP-002' }, SHOWN.boost![2]!.data),
    { name: 'boost_show', arguments: { id: 't4' } },
    "a paid test's boosts read again by the test's id",
  );
  assert.deepEqual(freshOf('brand', {}, SHOWN.brand![0]!.data), {
    name: 'brand_proposal_show',
    arguments: { id: 'c5' },
  });
  assert.deepEqual(freshOf('status', { experiment: 'EXP-006' }, {}), {
    name: 'work_status',
    arguments: { experiment: 'EXP-006' },
  });
  assert.deepEqual(
    freshOf('messages', SHOWN.messages![0]!.args!, {}),
    { name: 'messages_inbox', arguments: {} },
    'drafts are not given again, so edits on the card stand',
  );
  assert.equal(freshOf('brief', {}, { piece: {} }), undefined, 'nothing to name, nothing to read');
  assert.equal(freshOf('probe', {}, {}), undefined);
  assert.equal(FRESH_META, CARD_FRESH_META, 'the card reads the key the server writes');
});

test("a card shows the read's answer, or that it could not read it, and the one it was handed only when it carries no read", async () => {
  const handed = {
    structuredContent: { piece: { id: 'p1', status: 'drafted' } },
    _meta: { [FRESH_META]: { name: 'piece_show', arguments: { id: 'p1' } } },
  };
  const now = { structuredContent: { piece: { id: 'p1', status: 'approved' } } };
  const asked: unknown[] = [];
  assert.equal(
    await current(handed, async (call) => {
      asked.push(call);
      return now;
    }),
    now,
  );
  assert.deepEqual(asked, [{ name: 'piece_show', arguments: { id: 'p1' } }]);
  const refused = { isError: true, content: [{ type: 'text', text: 'No' }] };
  assert.equal(await current(handed, async () => refused), refused, 'a refused read, as refused');
  const empty = await current(handed, async () => ({ content: [] }));
  assert.equal(empty.isError, true, 'an answer with no record');
  assert.equal(empty.structuredContent, undefined, 'and never the handed brief');
  const offline = await current(handed, async () => {
    throw new Error('offline');
  });
  assert.deepEqual(offline, { content: [{ type: 'text', text: 'offline' }], isError: true });
  assert.deepEqual(
    await current(handed, async () => {
      throw 'gone';
    }),
    { content: [{ type: 'text', text: 'gone' }], isError: true },
  );
  assert.equal(unread(offline), 'Could not reach CMOKit: offline');
  assert.equal(unread(now), null);
  const bare = { structuredContent: { piece: { id: 'p1' } } };
  assert.equal(
    await current(bare, async () => {
      throw new Error('not asked');
    }),
    bare,
    'no read carried, none made',
  );
  assert.equal(freshCall({ _meta: { [FRESH_META]: { name: '' } } }), undefined);
  assert.deepEqual(freshCall({ _meta: { [FRESH_META]: { name: 'waitlist_list' } } }), {
    name: 'waitlist_list',
    arguments: {},
  });
});

test('a brief card drawn again from its first answer after Approve all shows the brief approved, with nothing to approve', async () => {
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
      beats: [
        { beat: 1, text: 'Sit with us' },
        { beat: 2, text: 'Thursday' },
      ],
    },
    handoff: { hooks: [{ text: 'Sit with us' }], caption: 'Join us Thursday.' },
  });
  const first = await customer.pieceShow('p1');
  await customer.pieceApprove('ada', 'p1', first.piece.updated_at);
  const approved = await customer.pieceShow('p1');
  await customer.pieceEdit('ada', 'p1', approved.piece.updated_at, {
    beats: [
      { beat: 1, text: 'Sit with us tonight' },
      { beat: 2, text: 'Thursday at 7' },
    ],
  });

  const handle = createContentServer({
    issuer: 'https://auth.example',
    audience: ORIGIN,
    tokens,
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
    },
    tapSecret: KEY,
    customer: () => customer,
  });
  const shown = (
    (await (
      await handle(
        new Request(`${ORIGIN}/customers/acme/mcp`, {
          method: 'POST',
          headers: { authorization: 'Bearer ada-token', 'content-type': 'application/json' },
          body: JSON.stringify({
            jsonrpc: '2.0',
            id: 1,
            method: 'tools/call',
            params: { name: 'piece_show', arguments: { id: 'p1' } },
          }),
        }),
      )
    ).json()) as any
  ).result;
  const edits = waiting(briefOf(shown.structuredContent)!);
  assert.ok(edits.length > 0, 'the card first shows the edits waiting');
  assert.deepEqual(
    shown._meta[FRESH_META],
    { name: 'piece_show', arguments: { id: 'p1' } },
    'and carries the read of the same brief',
  );
  assert.doesNotMatch(
    shown.content[0].text,
    new RegExp(FRESH_META),
    'which the model is not handed',
  );

  const tap = async (call: { name: string; arguments: object }) =>
    (
      await handle(
        new Request(shown._meta['cmokit/tap'], {
          method: 'POST',
          headers: { 'content-type': 'text/plain' },
          body: JSON.stringify(call),
        }),
      )
    ).json() as any;
  const all = await tap({
    name: 'piece_approve',
    arguments: { id: 'p1', seen: shown.structuredContent.piece.updated_at },
  });
  assert.equal(all.isError, undefined, all.content?.[0]?.text);

  // The host draws the card again from the answer it was first handed. Its address worked once
  // (ADR-0089), so the card reads the brief now through Claude.
  const reused = await handle(
    new Request(shown[META]['cmokit/tap'], {
      method: 'POST',
      headers: { 'content-type': 'text/plain' },
      body: JSON.stringify({ name: 'piece_show', arguments: { id: 'p1' } }),
    }),
  );
  assert.equal(reused.status, TAP_LAPSED, 'an address used once is refused as lapsed');
  const viaClaude = async (call: { name: string; arguments: object }): Promise<Result> => {
    const response = await handle(
      new Request(`${ORIGIN}/customers/acme/mcp`, {
        method: 'POST',
        headers: { authorization: 'Bearer ada-token', 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: call }),
      }),
    );
    const body: { result: Result } = await response.json();
    return body.result;
  };
  const again = briefOf((await current(shown, viaClaude)).structuredContent)!;
  assert.deepEqual(waiting(again), [], 'no change waits');
  assert.equal(
    state(again).text,
    state(briefOf(all.structuredContent)!).text,
    'it reads as Approve all left it',
  );
  assert.notEqual(
    state(again).text,
    state(briefOf(shown.structuredContent)!).text,
    'not as the first answer showed it',
  );
});

test('every copy of the brief card in the chat shows the lines saved now, however old its address', async () => {
  const { customer } = await readyCustomer();
  await customer.pieceSave('ada', {
    signal: 'planned',
    week: '2026-W46',
    offer: 'supper',
    format: 'teaser',
    kind: 'reel',
    destination: 'https://supper.example/',
  });
  const save = (lines: string[]) =>
    customer.pieceSave('ada', {
      id: 'p1',
      signal: 'drafted',
      brief: {
        title: 'The quiet table',
        beats: lines.map((line, i) => ({ beat: i + 1, text: `Beat ${i + 1}`, line })),
      },
      handoff: { hooks: [{ text: 'Beat 1' }], caption: 'Join us.', script: lines.join(' ') },
    });
  const handle = createContentServer({
    issuer: 'https://auth.example',
    audience: ORIGIN,
    tokens,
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
    },
    tapSecret: KEY,
    customer: () => customer,
  });
  const mcp = async (
    name: string,
    args: Record<string, unknown>,
    meta?: Record<string, unknown>,
  ): Promise<Answer> => {
    const response = await handle(
      new Request(`${ORIGIN}/customers/acme/mcp`, {
        method: 'POST',
        headers: { authorization: 'Bearer ada-token', 'content-type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'tools/call',
          params: { name, arguments: args, ...(meta ? { [META]: meta } : {}) },
        }),
      }),
    );
    const body: { result: Answer } = await response.json();
    return body.result;
  };
  // The card's own taps reach the server; Claude's calls go through its connection as the person.
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (to: string | URL | Request, init?: RequestInit) =>
    handle(new Request(typeof to === 'string' ? to : to instanceof URL ? to.href : to.url, init));
  const host = new App({ name: 'card', version: '1' });
  let viaClaude = 0;
  host.callServerTool = async (call) => {
    viaClaude++;
    return mcp(call.name, call.arguments ?? {}, call[META]);
  };

  try {
    const older = ['Short.', 'Lines.', 'Here.'];
    await save(older);
    const first = await mcp('piece_show', { id: 'p1' });
    // A copy shown more than its address lasts ago: its address has lapsed.
    const lapsed = await tapToken(
      { brand: 'acme', person: 'ada', card: 'brief', use: 'tap' },
      KEY,
      Date.now() - TAP_SECONDS * 1000 - 60_000,
    );
    const oldest: Result = {
      ...first,
      [META]: { ...first[META], [TAP_META]: `${ORIGIN}/tap/${lapsed}` },
    };
    const recent = await mcp('piece_show', { id: 'p1' });
    const saved = ['The whole first line.', 'The whole second line.', 'The whole third line.'];
    await save(saved);
    const newest = await mcp('piece_show', { id: 'p1' });

    const copies = { oldest, recent, newest };
    for (const [copy, handed] of Object.entries(copies)) {
      keepTap(handed);
      const now = await current(handed, (call) => callTool(host, call));
      const shown = briefOf(now.structuredContent);
      assert.ok(shown, copy);
      assert.equal(
        replaced(handed, now),
        handed !== newest,
        `the ${copy} copy says it was replaced only if Claude showed a newer one`,
      );
      assert.deepEqual(
        shown.beats.map((b) => b.line),
        saved,
        `the ${copy} copy shows the lines saved now`,
      );
    }
    assert.equal(viaClaude, 1, 'only the copy whose address lapsed read through Claude');
    keepTap(newest);
    assert.equal(
      replaced(newest, await current(newest, (call) => callTool(host, call))),
      false,
      "an older copy's read, through Claude or by tap, never makes the newest one look replaced",
    );

    // When neither CMOKit nor Claude can be reached, the copy says so and shows no brief at all.
    keepTap(oldest);
    host.callServerTool = async () => {
      throw new Error('Claude is offline');
    };
    const cut = await current(oldest, (call) => callTool(host, call));
    assert.equal(cut.isError, true);
    assert.equal(cut.structuredContent, undefined, 'never the lines it was first handed');
    assert.match(unread(cut) ?? '', /^Could not reach CMOKit: /);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test("a call is a card's own when it came by the card's tap or carries the card's mark, and Claude's otherwise", () => {
  assert.equal(byCard(undefined, 'make'), true, "a tap at the card's address");
  assert.equal(
    byCard({ [CARD_CALL_META]: true }, undefined),
    true,
    'a call the card asked Claude to make',
  );
  assert.equal(byCard(undefined, undefined), false, "Claude's own call");
  assert.equal(byCard({}, undefined), false);
  assert.equal(
    byCard({ [CARD_CALL_META]: 'yes' }, undefined),
    false,
    'only the mark the card sets',
  );
  assert.equal(byCard('cmokit/card', undefined), false);
});
