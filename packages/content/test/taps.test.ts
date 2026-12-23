import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createContentServer, type Tokens } from '../src/index.ts';
import { TAP_LAPSED, TAP_SECONDS, TAP_STAY, tapOf, tapToken } from '../src/taps.ts';
import { KEY, newCustomer, readyCustomer, T0 } from './fixtures.ts';

const ORIGIN = 'https://content.example';
/** Where a call carries what the model is not handed. */
const META = '_meta';
const OTHER_KEY = btoa(String.fromCharCode(...new Uint8Array(32).fill(7)));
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

async function drafted() {
  const acme = await readyCustomer();
  const { customer } = acme;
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
  const globex = newCustomer();
  // How many times each of the brand's calls ran, and the next one to break.
  const ran: Record<string, number> = {};
  let broken: string | undefined;
  const counted = new Proxy(customer, {
    get(target, name, receiver) {
      const value = Reflect.get(target, name, receiver);
      if (typeof value !== 'function') return value;
      return (...args: unknown[]) => {
        ran[String(name)] = (ran[String(name)] ?? 0) + 1;
        if (broken === name) {
          broken = undefined;
          throw new Error('the store went away');
        }
        return value.apply(target, args);
      };
    },
  });
  const handle = createContentServer({
    issuer: 'https://auth.example',
    audience: ORIGIN,
    tokens,
    apps,
    tapSecret: KEY,
    customer: (slug) => (slug === 'acme' ? counted : globex.customer),
  });
  const rpc = async (name: string, args: object, meta?: object) =>
    (
      (await (
        await handle(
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
        )
      ).json()) as any
    ).result;
  const tap = async (to: string, call: object) =>
    handle(
      new Request(to, {
        method: 'POST',
        headers: { 'content-type': 'text/plain' },
        body: JSON.stringify(call),
      }),
    );
  const breakNext = (name: string) => {
    broken = name;
  };
  return { customer, handle, rpc, tap, ran, breakNext };
}

test('a tap token names its brand, person and card, lapses on its own, and is refused altered or under another key', async () => {
  const now = Date.parse('2026-12-08T12:00:00Z');
  const token = await tapToken(
    { brand: 'acme', person: 'ada', card: 'brief', use: 'tap' },
    KEY,
    now,
  );
  const { id, ...read } = (await tapOf(token, KEY, now))!;
  assert.deepEqual(read, {
    brand: 'acme',
    person: 'ada',
    card: 'brief',
    use: 'tap',
    expires: now / 1000 + TAP_SECONDS,
  });
  assert.match(id, /^[\w-]{22}$/, 'an id of its own, 16 random bytes');
  const again = await tapToken(
    { brand: 'acme', person: 'ada', card: 'brief', use: 'tap' },
    KEY,
    now,
  );
  assert.notEqual((await tapOf(again, KEY, now))?.id, id, 'each address its own id');
  assert.equal(
    await tapOf(token, KEY, now + TAP_SECONDS * 1000 + 1000),
    undefined,
    'a lapsed token',
  );
  const trace = await tapToken(
    { brand: 'acme', person: 'ada', card: 'brief', use: 'trace' },
    KEY,
    now,
  );
  assert.equal(await tapOf(trace, KEY, now), undefined, "a trace's token is no tap's");
  assert.equal((await tapOf(trace, KEY, now, { use: 'trace' }))?.use, 'trace');
  assert.equal(await tapOf(token, KEY, now, { use: 'trace' }), undefined, "nor a tap's a trace's");
  assert.equal(await tapOf(token, OTHER_KEY, now), undefined, 'another key');
  const altered = token.slice(0, 20) + (token[20] === 'A' ? 'B' : 'A') + token.slice(21);
  assert.equal(await tapOf(altered, KEY, now), undefined, 'an altered token');
  assert.equal(await tapOf('not-a-token', KEY, now), undefined);
  assert.doesNotMatch(token, /ada|acme|brief/, 'nothing it names can be read from it');
});

test("a card's answer carries where its taps go, for the card and not in what the model reads", async () => {
  const { rpc } = await drafted();
  const shown = await rpc('piece_show', { id: 'p1' });
  const to = shown._meta['cmokit/tap'];
  assert.match(to, new RegExp(`^${ORIGIN}/tap/[A-Za-z0-9_-]+$`));
  assert.doesNotMatch(shown.content[0].text, /\/tap\//, 'the model is not handed it');
  assert.equal(JSON.stringify(shown.structuredContent).includes('/tap/'), false);
  assert.equal((await rpc('brand_read', {}))._meta, undefined, 'a tool no card shows carries none');
});

test("a tap on Approve at the card's address approves the brief as shown, with no call through the host", async () => {
  const { customer, rpc, tap } = await drafted();
  const shown = await rpc('piece_show', { id: 'p1' });
  const to = shown._meta['cmokit/tap'];

  const preflight = await (await drafted()).handle(new Request(to, { method: 'OPTIONS' }));
  assert.equal(preflight.status, 204);
  assert.equal(
    preflight.headers.get('access-control-allow-origin'),
    '*',
    "a card's frame has no origin of its own",
  );

  const answer = await tap(to, {
    name: 'piece_approve',
    arguments: { id: 'p1', seen: shown.structuredContent.piece.updated_at },
  });
  assert.equal(answer.headers.get('access-control-allow-origin'), '*');
  const result = (await answer.json()) as any;
  assert.equal(result.isError, undefined, result.content?.[0]?.text);
  assert.equal(result.structuredContent.piece.status, 'approved');
  assert.match(
    result._meta['cmokit/tap'],
    /\/tap\//,
    "the answer carries the card's address again",
  );
  assert.equal((await customer.pieceShow('p1')).piece.status, 'approved', 'saved');
  assert.equal(
    (await customer.pieceShow('p1')).approved?.by,
    'ada',
    'as the person the address names',
  );
});

test("a tap reaches only its own card's tools, and a forged or lapsed tap, or one for someone not the brand's user, saves nothing", async () => {
  const { customer, rpc, tap } = await drafted();
  const shown = await rpc('piece_show', { id: 'p1' });
  const to: string = shown._meta['cmokit/tap'];
  const approve = {
    name: 'piece_approve',
    arguments: { id: 'p1', seen: shown.structuredContent.piece.updated_at },
  };

  const other = (await (
    await tap(to, { name: 'brand_approve', arguments: { id: 'x' } })
  ).json()) as any;
  assert.equal(other.isError, true, 'the brief card does not approve brand changes');
  const model = (await (
    await tap(to, { name: 'piece_save', arguments: { id: 'p1', signal: 'rejected' } })
  ).json()) as any;
  assert.equal(model.isError, true, 'nor call a tool no card shows');

  const forgery = await tap(`${ORIGIN}/tap/${'A'.repeat(80)}`, approve);
  assert.equal(forgery.status, TAP_LAPSED);
  const forged = (await forgery.json()) as any;
  assert.equal(forged.isError, true);
  assert.match(forged.content[0].text, /Ask Claude to show it again/);

  const lapsed = await tapToken(
    { brand: 'acme', person: 'ada', card: 'brief', use: 'tap' },
    KEY,
    Date.now() - TAP_SECONDS * 1000 - 5000,
  );
  const late = await tap(`${ORIGIN}/tap/${lapsed}`, approve);
  assert.equal(late.status, TAP_LAPSED, 'so the card makes the call through Claude instead');
  assert.equal(((await late.json()) as any).isError, true);

  const stranger = await tapToken({ brand: 'acme', person: 'bob', card: 'brief', use: 'tap' }, KEY);
  const refused = (await (await tap(`${ORIGIN}/tap/${stranger}`, approve)).json()) as any;
  assert.equal(refused.isError, true, "someone who is not the brand's user");

  assert.equal((await customer.pieceShow('p1')).piece.status, 'drafted', 'nothing saved');
});

test("a refused tap still carries the card's address, so its next tap reaches CMOKit itself", async () => {
  const { rpc, tap } = await drafted();
  const shown = await rpc('piece_show', { id: 'p1' });
  const to = shown._meta['cmokit/tap'];
  const stale = (await (
    await tap(to, {
      name: 'piece_approve',
      arguments: { id: 'p1', seen: '2020-01-01T00:00:00.000Z' },
    })
  ).json()) as any;
  assert.equal(stale.isError, true);
  assert.match(stale.content[0].text, /changed after this card showed it/);
  assert.match(
    stale._meta['cmokit/tap'],
    new RegExp(`^${ORIGIN}/tap/`),
    'the refusal carries the address',
  );
  const again = (await (
    await tap(stale._meta['cmokit/tap'], {
      name: 'piece_approve',
      arguments: { id: 'p1', seen: shown.structuredContent.piece.updated_at },
    })
  ).json()) as any;
  assert.equal(
    again.structuredContent.piece.status,
    'approved',
    'the next tap at that address saves',
  );
});

test('a tap that names changes on a brief never approved approves it whole', async () => {
  const { customer, rpc, tap } = await drafted();
  const shown = await rpc('piece_show', { id: 'p1' });
  assert.equal(shown.structuredContent.changes, null);
  const answer = (await (
    await tap(shown._meta['cmokit/tap'], {
      name: 'piece_approve',
      arguments: { id: 'p1', seen: shown.structuredContent.piece.updated_at, accept: [] },
    })
  ).json()) as any;
  assert.equal(answer.isError, undefined, answer.content?.[0]?.text);
  assert.equal(answer.structuredContent.piece.status, 'approved');
  assert.equal((await customer.pieceShow('p1')).approved?.by, 'ada');
});

test("a card opens the next card in place by a tap, and the opened card's answer carries its own address", async () => {
  const { rpc, tap } = await drafted();
  const shown = await rpc('piece_show', { id: 'p1' });
  // Each address works once: each tap goes to the address the last answer gave (ADR-0089).
  const brief0 = addressOf(shown);
  const step = { name: 'piece_step', arguments: { id: 'p1', step: 'clips' } };
  const refusedStep: unknown = await (await tap(brief0, step)).json();
  assert.equal(
    refusedStep && refusal(refusedStep),
    true,
    'the brief card does not mark make steps',
  );
  let brief = addressOf(refusedStep) || brief0;

  const early = (await (
    await tap(brief, { name: 'piece_make', arguments: { id: 'p1' } })
  ).json()) as any;
  assert.equal(early.isError, true, 'a brief not yet approved is not made');
  assert.equal(
    (await tapOf(early._meta['cmokit/tap'].split('/tap/')[1]!, KEY))?.card,
    'brief',
    "a refused open keeps the brief card's address",
  );
  brief = addressOf(early);
  const approved = (await (
    await tap(brief, {
      name: 'piece_approve',
      arguments: { id: 'p1', seen: shown.structuredContent.piece.updated_at },
    })
  ).json()) as any;
  assert.equal(approved.structuredContent.piece.status, 'approved');
  brief = addressOf(approved);

  const made = (await (
    await tap(brief, { name: 'piece_make', arguments: { id: 'p1' } })
  ).json()) as any;
  assert.equal(made.isError, undefined, made.content?.[0]?.text);
  const make: string = made._meta['cmokit/tap'];
  assert.equal(
    (await tapOf(make.split('/tap/')[1]!, KEY))?.card,
    'make',
    'the make card opened in place taps as the make card',
  );
  assert.notEqual(
    ((await (await tap(make, step)).json()) as any).content?.[0]?.text,
    'That is not a tool this card calls.',
  );

  const status = await rpc('work_status', {});
  const listed: string = status._meta['cmokit/tap'];
  const opened = (await (
    await tap(listed, { name: 'piece_show', arguments: { id: 'p1' } })
  ).json()) as any;
  assert.equal(opened.isError, undefined, opened.content?.[0]?.text);
  assert.equal(
    (await tapOf(opened._meta['cmokit/tap'].split('/tap/')[1]!, KEY))?.card,
    'brief',
    'the status card opens the brief card',
  );
  assert.equal(
    ((await (await tap(listed, { name: 'brand_approve', arguments: { id: 'x' } })).json()) as any)
      .isError,
    true,
    'nor anything it does not open',
  );
});

test('Approve all by tap, with a change waiting, approves the brief', async () => {
  const { customer, rpc, tap } = await drafted();
  let shown = await rpc('piece_show', { id: 'p1' });
  await tap(shown._meta['cmokit/tap'], {
    name: 'piece_approve',
    arguments: { id: 'p1', seen: shown.structuredContent.piece.updated_at },
  });
  await customer.pieceSave('ada', {
    id: 'p1',
    signal: 'edited',
    brief: { title: 'The quiet table', beats: [{ beat: 1, text: 'Sit with us, Thursday' }] },
    handoff: { hooks: [{ text: 'Sit with us' }], caption: 'Join us Thursday.' },
  });
  shown = await rpc('piece_show', { id: 'p1' });
  assert.deepEqual(
    shown.structuredContent.changes.map((c: { id: string }) => c.id),
    ['beat-1'],
  );
  const response = await tap(shown._meta['cmokit/tap'], {
    name: 'piece_approve',
    arguments: { id: 'p1', seen: shown.structuredContent.piece.updated_at },
  });
  assert.equal(response.status, 200);
  const answer = (await response.json()) as any;
  assert.equal(answer.isError, undefined, answer.content?.[0]?.text);
  assert.equal(answer.structuredContent.piece.status, 'approved');
});

test("Change by tap saves the person's edit as changes, and Approve all by tap approves them", async () => {
  const { rpc, tap } = await drafted();
  let shown = await rpc('piece_show', { id: 'p1' });
  await tap(shown._meta['cmokit/tap'], {
    name: 'piece_approve',
    arguments: { id: 'p1', seen: shown.structuredContent.piece.updated_at },
  });
  shown = await rpc('piece_show', { id: 'p1' });
  const response = await tap(shown._meta['cmokit/tap'], {
    name: 'piece_edit',
    arguments: {
      id: 'p1',
      seen: shown.structuredContent.piece.updated_at,
      beats: [{ beat: 1, text: 'Sit with us, Thursday' }],
    },
  });
  assert.equal(response.status, 200);
  const edited = (await response.json()) as any;
  assert.equal(edited.isError, undefined, edited.content?.[0]?.text);
  assert.equal(edited.structuredContent.piece.status, 'drafted');
  assert.deepEqual(
    edited.structuredContent.changes.map((c: { id: string }) => c.id),
    ['beat-1'],
  );
  const approved = (await (
    await tap(edited._meta['cmokit/tap'], {
      name: 'piece_approve',
      arguments: { id: 'p1', seen: edited.structuredContent.piece.updated_at },
    })
  ).json()) as any;
  assert.equal(approved.structuredContent.piece.status, 'approved');
});

test('a tap whose call breaks gets an answer the card can read, and the trace says why', async () => {
  const { customer } = await drafted();
  const broken = new Proxy(customer, {
    get(target, key) {
      if (key === 'pieceApprove')
        return async () => {
          throw new TypeError('boom');
        };
      const value = Reflect.get(target, key, target);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
  const handle = createContentServer({
    issuer: 'https://auth.example',
    audience: ORIGIN,
    tokens,
    apps,
    tapSecret: KEY,
    customer: () => broken,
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
  const response = await handle(
    new Request(shown._meta['cmokit/tap'], {
      method: 'POST',
      headers: { 'content-type': 'text/plain' },
      body: JSON.stringify({
        name: 'piece_approve',
        arguments: { id: 'p1', seen: shown.structuredContent.piece.updated_at },
      }),
    }),
  );
  assert.equal(
    response.headers.get('access-control-allow-origin'),
    '*',
    "the card's frame can read it",
  );
  const answer = (await response.json()) as any;
  assert.equal(answer.isError, true);
  assert.match(answer.content[0].text, /saved nothing/);
  assert.doesNotMatch(answer.content[0].text, /boom/, 'the person is not shown the internals');
  const last = (await customer.traceRead()).at(-1)!;
  assert.equal(last.event, 'tap');
  assert.deepEqual(
    [last.fields.tool, last.fields.outcome, last.fields.detail],
    ['piece_approve', 'failed', 'boom'],
  );
});

test('a tap made again through Claude with the same key is applied once, and both get the first answer', async () => {
  const { rpc, tap, ran } = await drafted();
  const shown = await rpc('piece_show', { id: 'p1' });
  const seen = shown.structuredContent.piece.updated_at;
  const key = 'k-0123456789abcdef0123';
  const approve = { name: 'piece_approve', arguments: { id: 'p1', seen } };

  const first: { structuredContent: { piece: { status: string } } } = await (
    await tap(shown[META]['cmokit/tap'], { ...approve, [META]: { 'cmokit/key': key } })
  ).json();
  assert.equal(first.structuredContent.piece.status, 'approved');
  assert.equal(ran.pieceApprove, 1);

  const again = await rpc('piece_approve', approve.arguments, {
    'cmokit/card': true,
    'cmokit/key': key,
  });
  assert.equal(ran.pieceApprove, 1, 'the approval is not made a second time');
  assert.deepEqual(again.structuredContent, first.structuredContent, 'the first answer');

  await rpc('piece_approve', approve.arguments, {
    'cmokit/card': true,
    'cmokit/key': 'k-other-0123456789ab',
  });
  assert.equal(ran.pieceApprove, 2, 'another key is another tap');
  await rpc('piece_approve', approve.arguments);
  assert.equal(ran.pieceApprove, 3, 'a call with no key runs as it always did');
});

test('a tap made again while the first still runs waits for its answer, and runs nothing', async () => {
  const { customer, rpc, ran } = await drafted();
  const key = 'k-running-0123456789ab';
  await customer.cardCallBegin('ada', key, 'piece_approve');
  setTimeout(
    () => void customer.cardCallDone('ada', key, { structuredContent: { first: true } }),
    300,
  );
  const again = await rpc('piece_approve', { id: 'p1' }, { 'cmokit/key': key });
  assert.deepEqual(again.structuredContent, { first: true });
  assert.equal(ran.pieceApprove, undefined);
});

test('a tap whose call broke is not kept, so the same key runs again', async () => {
  const { rpc, ran, breakNext } = await drafted();
  const shown = await rpc('piece_show', { id: 'p1' });
  const args = { id: 'p1', seen: shown.structuredContent.piece.updated_at };
  const key = 'k-broken-0123456789ab';
  breakNext('pieceApprove');
  const broke = await rpc('piece_approve', args, { 'cmokit/key': key });
  assert.equal(broke, undefined, 'the call broke');
  const again = await rpc('piece_approve', args, { 'cmokit/key': key });
  assert.equal(again.structuredContent.piece.status, 'approved');
  assert.equal(ran.pieceApprove, 2);
});

test('a call with a key that gives no answer keeps nothing under it, and its id comes back on a kept answer', async () => {
  const { customer, handle, rpc } = await drafted();
  const key = 'k-unknown-0123456789a';
  const raw = async (id: number, name: string): Promise<{ result?: unknown }> =>
    (
      await handle(
        new Request(`${ORIGIN}/customers/acme/mcp`, {
          method: 'POST',
          headers: { authorization: 'Bearer ada-token', 'content-type': 'application/json' },
          body: JSON.stringify({
            jsonrpc: '2.0',
            id,
            method: 'tools/call',
            params: { name, arguments: {}, [META]: { 'cmokit/key': key } },
          }),
        }),
      )
    ).json();
  const unknown = await raw(5, 'no_such_tool');
  assert.equal(unknown.result, undefined);
  assert.deepEqual(
    await customer.cardCallBegin('ada', key, 'no_such_tool'),
    { state: 'new' },
    'forgotten',
  );

  const other = 'k-shown-0123456789abc';
  await rpc('piece_show', { id: 'p1' }, { 'cmokit/key': other });
  const again: { id: number; jsonrpc: string } = await (
    await handle(
      new Request(`${ORIGIN}/customers/acme/mcp`, {
        method: 'POST',
        headers: { authorization: 'Bearer ada-token', 'content-type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 9,
          method: 'tools/call',
          params: { name: 'piece_show', arguments: { id: 'p1' }, [META]: { 'cmokit/key': other } },
        }),
      }),
    )
  ).json();
  assert.equal(again.id, 9, 'the kept answer comes back under the new call id');
  assert.equal(again.jsonrpc, '2.0');
});

/** The address an answer carries for the card's next tap. */
function addressOf(answer: unknown): string {
  const meta: unknown =
    answer && typeof answer === 'object' ? Reflect.get(answer, META) : undefined;
  const to: unknown =
    meta && typeof meta === 'object' ? Reflect.get(meta, 'cmokit/tap') : undefined;
  return typeof to === 'string' ? to : '';
}
/** What an address's token says, as CMOKit reads it now. */
const sealedOf = (address: string) => tapOf(address.split('/tap/')[1] ?? '', KEY);
/** Whether an answer is a refusal. */
const refusal = (answer: unknown): boolean =>
  !!answer && typeof answer === 'object' && Reflect.get(answer, 'isError') === true;
/** The words of a tap's answer. */
async function text(response: Response): Promise<string> {
  const body: unknown = await response.json();
  const content: unknown = body && typeof body === 'object' ? Reflect.get(body, 'content') : [];
  return Array.isArray(content) ? String(Reflect.get(content[0] ?? {}, 'text')) : '';
}
/** The audit lines a test's taps wrote, from the Worker's log. */
function audited(t: {
  mock: { method: (o: object, name: string, fn: (line: string) => void) => void };
}) {
  const lines: Record<string, unknown>[] = [];
  t.mock.method(console, 'log', (line: string) => {
    try {
      const read: unknown = JSON.parse(line);
      if (read && typeof read === 'object' && Reflect.get(read, 'audit') === 'tap')
        lines.push(Object.fromEntries(Object.entries(read)));
    } catch {
      // A line that is not JSON is no audit line.
    }
  });
  return lines;
}

test('a tap address works once: used again it is refused as lapsed, and every answer carries the next', async (t) => {
  const lines = audited(t);
  const { rpc, tap } = await drafted();
  const first = addressOf(await rpc('piece_show', { id: 'p1' }));
  const read = { name: 'piece_show', arguments: { id: 'p1' } };

  const once = await tap(first, read);
  assert.equal(once.status, 200);
  const next = addressOf(await once.json());
  assert.notEqual(next, first, 'the answer carries a new address');
  assert.equal((await sealedOf(next))?.card, 'brief', "the card's own");

  assert.equal((await tap(first, read)).status, TAP_LAPSED, 'the same address again is refused');
  assert.equal((await tap(next, read)).status, 200, 'and the next one works');

  // A tool that shows no card, as media_play, still answers with the card's next address.
  const fresh = addressOf(await rpc('piece_show', { id: 'p1' }));
  const media = await (await tap(fresh, { name: 'media_play', arguments: { links: [] } })).json();
  assert.equal(
    (await sealedOf(addressOf(media)))?.card,
    'brief',
    "media_play's answer carries the brief card's next address",
  );

  const id = async (address: string) => (await sealedOf(address))?.id;
  assert.deepEqual(
    lines.slice(0, 3).map((l) => [l.outcome, l.address]),
    [
      ['done', await id(first)],
      ['used twice', await id(first)],
      ['done', await id(next)],
    ],
    'each tap is one audit line, by its address',
  );
  assert.deepEqual(
    { ...lines[0], address: undefined },
    {
      audit: 'tap',
      outcome: 'done',
      brand: 'acme',
      person: 'ada',
      card: 'brief',
      address: undefined,
      tool: 'piece_show',
    },
  );
  for (const line of lines)
    for (const address of [first, next, fresh])
      assert.ok(
        !JSON.stringify(line).includes(address.split('/tap/')[1] ?? address),
        'no token is logged',
      );
});

test('a lapsed tap is audited as whose it was, and one not sealed here as nobody', async (t) => {
  const lines = audited(t);
  const { tap } = await drafted();
  const old = await tapToken(
    { brand: 'acme', person: 'ada', card: 'brief', use: 'tap' },
    KEY,
    Date.now() - TAP_SECONDS * 1000 - 60_000,
  );
  const read = { name: 'piece_show', arguments: { id: 'p1' } };
  assert.equal((await tap(`${ORIGIN}/tap/${old}`, read)).status, TAP_LAPSED);
  const foreign = await tapToken(
    { brand: 'acme', person: 'ada', card: 'brief', use: 'tap' },
    OTHER_KEY,
  );
  assert.equal((await tap(`${ORIGIN}/tap/${foreign}`, read)).status, TAP_LAPSED);
  assert.deepEqual(
    lines.map((l) => [l.outcome, l.brand, l.person, l.why]),
    [
      ['lapsed', 'acme', 'ada', 'token lapsed'],
      ['lapsed', undefined, undefined, 'token not sealed here'],
    ],
  );
});

test("a card's read that opens no card answers with the tapping card's next address", async () => {
  const { customer, rpc, tap } = await drafted();
  const shown = await customer.pieceShow('p1');
  await customer.pieceApprove('ada', 'p1', shown.piece.updated_at);
  const at = addressOf(await rpc('piece_show', { id: 'p1' }));
  const make = { name: 'piece_make', arguments: { id: 'p1' } };
  const stayed = await (await tap(at, { ...make, [META]: { [TAP_STAY]: true } })).json();
  assert.equal(refusal(stayed), false);
  assert.equal(
    (await sealedOf(addressOf(stayed)))?.card,
    'brief',
    'the brief card keeps tapping as the brief card',
  );
  const opened = await (await tap(addressOf(stayed), make)).json();
  assert.equal((await sealedOf(addressOf(opened)))?.card, 'make', 'and opening it takes its own');
});

test('a spent address is kept until it lapses, then forgotten', async () => {
  const { customer, later } = newCustomer();
  const until = Math.floor(T0 / 1000) + TAP_SECONDS;
  assert.equal(await customer.tapSpend('a1', until), true, 'the first use');
  assert.equal(await customer.tapSpend('a1', until), false, 'used again');
  assert.equal(await customer.tapSpend('a2', until), true, 'another address is its own');
  later(TAP_SECONDS * 1000 + 1000);
  assert.equal(await customer.tapSpend('a1', until), true, 'forgotten once lapsed');
});

test('a tap refused before it runs keeps its address, and one that ran but failed still carries the next', async (t) => {
  const lines = audited(t);
  const { handle, rpc, tap, breakNext } = await drafted();
  const first = addressOf(await rpc('piece_show', { id: 'p1' }));
  const garbled = await handle(
    new Request(first, {
      method: 'POST',
      headers: { 'content-type': 'text/plain' },
      body: '{not json',
    }),
  );
  assert.equal(garbled.status, 400);
  assert.equal(await text(garbled), 'Send the tool and its arguments as JSON.');
  const other = await tap(first, { name: 'brand_approve', arguments: { id: 'x' } });
  assert.equal(other.status, 403);
  assert.equal(await text(other), 'That is not a tool this card calls.');

  const read = { name: 'piece_show', arguments: { id: 'p1' } };
  const ran = await tap(first, read);
  assert.equal(ran.status, 200, 'a tap refused before it ran did not spend the address');
  const spent = await tap(first, read);
  assert.equal(
    await text(spent),
    'This card has been open too long for CMOKit to take its tap. Ask Claude to show it again.',
  );

  // A media_play with nothing it can play is refused by the tool, and still carries the next address.
  const at = addressOf(await rpc('piece_show', { id: 'p1' }));
  const refused = await (
    await tap(at, { name: 'media_play', arguments: { links: 'none' } })
  ).json();
  assert.equal(refusal(refused), true);
  assert.equal((await sealedOf(addressOf(refused)))?.card, 'brief');

  // A call that breaks inside CMOKit is answered with why, and the card's next address.
  const next = addressOf(await rpc('piece_show', { id: 'p1' }));
  breakNext('pieceShow');
  const broke = await tap(next, read);
  assert.equal(
    await text(broke.clone()),
    'CMOKit did not take the tap: CMOKit hit a problem and saved nothing. It is logged for a fix.',
  );
  assert.equal((await sealedOf(addressOf(await broke.json())))?.card, 'brief');

  assert.deepEqual(
    lines.map((l) => [l.outcome, l.why, l.tool]),
    [
      ['refused', 'not JSON', undefined],
      ['refused', "tool brand_approve is not this card's", 'brand_approve'],
      ['done', undefined, 'piece_show'],
      ['used twice', 'address used before', 'piece_show'],
      ['refused', undefined, 'media_play'],
      ['failed', 'CMOKit hit a problem and saved nothing. It is logged for a fix.', 'piece_show'],
    ],
  );
});

test('a server with no tap secret refuses every tap as lapsed, and audits why', async (t) => {
  const lines = audited(t);
  const { customer } = await drafted();
  const handle = createContentServer({
    issuer: 'https://auth.example',
    audience: ORIGIN,
    tokens,
    apps,
    customer: () => customer,
  });
  const token = await tapToken({ brand: 'acme', person: 'ada', card: 'brief', use: 'tap' }, KEY);
  const response = await handle(
    new Request(`${ORIGIN}/tap/${token}`, {
      method: 'POST',
      headers: { 'content-type': 'text/plain' },
      body: JSON.stringify({ name: 'piece_show', arguments: { id: 'p1' } }),
    }),
  );
  assert.equal(response.status, TAP_LAPSED);
  assert.deepEqual(
    lines.map((l) => [l.outcome, l.why]),
    [['lapsed', 'no tap secret on this server']],
  );
});
