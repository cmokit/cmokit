// What a card asks of its host (apps/ui/host.ts): the next card opened in place on the brand the card
// shows, a page opened outside Claude once for a burst of taps, and an answer read again as it stands.
// The host is a real App, never connected, whose calls to the host are stood in for.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { App } from '@modelcontextprotocol/ext-apps';
import { keepBrand, withBrand } from '../apps/ui/brand.ts';
import { NOT_YET, openCard, openHost, shownNow, textOf, type Result } from '../apps/ui/host.ts';
import { FRESH_META } from '../apps/ui/fresh.ts';
import { CARD_CALL_KEY, CARD_CALL_META } from '../src/fresh.ts';
import { openLink } from '../apps/ui/open.ts';

type Call = {
  name: string;
  arguments?: Record<string, unknown> | undefined;
  _meta?: Record<string, unknown> | undefined;
};
/** What the stand-in host answers: the parts of a tool's result a card reads. */
type Answer = Awaited<ReturnType<App['callServerTool']>>;

/** A card's host that answers each tool call with `answer`, and records the calls. */
function host(answer: (call: Call) => Answer | Promise<Answer>) {
  const app = new App({ name: 'card', version: '1' });
  const calls: Call[] = [];
  app.callServerTool = async (call) => {
    calls.push(call);
    return answer(call);
  };
  return { app, calls };
}

const answer = (structuredContent: Record<string, unknown>): Answer => ({
  structuredContent,
  content: [],
});

/** Where a call carries what the model is not handed, and how a card marks its own. */
const META = '_meta';
const MARKED = { [CARD_CALL_META]: true };
/** A card's call as these tests compare it: with its tap's key, which is new each time, set aside. */
const unkeyed = (calls: Call[]) =>
  calls.map((call) => {
    const { [CARD_CALL_KEY]: key, ...meta } = call[META] ?? {};
    assert.equal(typeof key, 'string', "each call carries its tap's key");
    return { ...call, [META]: meta };
  });

test('a call names the brand the last answer named, and none before any did', () => {
  const call = { name: 'piece_show', arguments: { piece: 'p1' } };
  assert.equal(withBrand(call), call);
  keepBrand({ structuredContent: { brand: { slug: 42 } } });
  keepBrand(null);
  assert.equal(withBrand(call), call, 'an answer naming no brand changes nothing');
  keepBrand({ structuredContent: { brand: { slug: 'acme' } } });
  assert.deepEqual(withBrand(call), {
    name: 'piece_show',
    arguments: { piece: 'p1', brand: 'acme' },
  });
  assert.deepEqual(withBrand({ name: 'plan_show' }), {
    name: 'plan_show',
    arguments: { brand: 'acme' },
  });
});

test('the next card opens on the shown brand, keeping the videos its answer signs', async () => {
  keepBrand({ structuredContent: { brand: { slug: 'acme' } } });
  const { app, calls } = host(() => answer({ piece: { id: 'p2' }, plays: {} }));
  const opened = await openCard(app, { name: 'piece_show', arguments: { piece: 'p2' } });
  assert.deepEqual(unkeyed(calls), [
    { name: 'piece_show', arguments: { piece: 'p2', brand: 'acme' }, [META]: MARKED },
  ]);
  assert.ok('opened' in opened);
  assert.deepEqual(opened.opened.structuredContent, { piece: { id: 'p2' }, plays: {} });
});

test('a card that cannot open the next one says why', async () => {
  assert.deepEqual(await openCard(null, { name: 'piece_show', arguments: {} }), {
    failed: NOT_YET,
  });
  const refused = host(() => ({
    isError: true,
    content: [{ type: 'text', text: 'No such piece.' }],
  }));
  assert.deepEqual(await openCard(refused.app, { name: 'piece_show', arguments: {} }), {
    failed: { tone: 'error', text: 'No such piece.' },
  });
  const down = host(() => Promise.reject(new Error('host gone')));
  const failed = await openCard(down.app, { name: 'piece_show', arguments: {} });
  assert.ok('failed' in failed);
  assert.match(failed.failed.text, /host gone/);
  assert.equal(textOf({}), 'That did not work.');
});

test('a page opens once for a burst of taps, and says when the host did not open it', async () => {
  const app = new App({ name: 'card', version: '1' });
  const asked: string[] = [];
  let open = true;
  app.openLink = async ({ url }) => {
    asked.push(url);
    return { isError: !open };
  };
  const [first, second] = await Promise.all([
    openHost(app, 'https://a.example/'),
    openHost(app, 'https://a.example/'),
  ]);
  assert.deepEqual([first, second, asked], [null, null, ['https://a.example/']]);
  open = false;
  assert.deepEqual(await openHost(app, 'https://b.example/'), {
    tone: 'error',
    text: 'Claude did not open the link.',
  });
  app.openLink = () => Promise.reject(new Error('refused'));
  assert.equal(await openLink(app, 'https://c.example/'), false);
  assert.deepEqual(await openHost(null, 'https://a.example/'), NOT_YET);
});

test('a handed answer that carries a read is shown as it stands now', async () => {
  keepBrand({ structuredContent: { brand: { slug: 'acme' } } });
  const handed: Result = {
    structuredContent: { piece: { id: 'p3', state: 'old' } },
    _meta: { [FRESH_META]: { name: 'piece_show', arguments: { piece: 'p3' } } },
  };
  const { app, calls } = host(() => answer({ piece: { id: 'p3', state: 'new' } }));
  const now = await shownNow(app, handed);
  assert.deepEqual(now.structuredContent, { piece: { id: 'p3', state: 'new' } });
  assert.deepEqual(unkeyed(calls), [
    { name: 'piece_show', arguments: { piece: 'p3', brand: 'acme' }, [META]: MARKED },
  ]);
});
