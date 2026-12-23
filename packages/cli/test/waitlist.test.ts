import assert from 'node:assert/strict';
import { test } from 'node:test';
import { run } from '../src/command.ts';

const LIST = [
  {
    email: 'ada@example.com',
    joined: '2026-11-10T10:00:00.000Z',
    code: 'aaaa',
    referredBy: null,
    referrals: 2,
    activated: null,
  },
  {
    email: 'bo@example.com',
    joined: '2026-11-10T11:00:00.000Z',
    code: 'bbbb',
    referredBy: 'aaaa',
    referrals: 0,
    activated: '2026-11-11T09:00:00.000Z',
  },
];

function cli(
  answer: (url: URL, init: RequestInit) => Response,
  env: Record<string, string> = { CMOKIT_WAITLIST_KEY: 'k' },
) {
  const lines: string[] = [];
  const asked: { url: string; init: RequestInit }[] = [];
  const fetch = (async (url: URL, init: RequestInit) => {
    asked.push({ url: String(url), init });
    return answer(url, init);
  }) as typeof globalThis.fetch;
  return {
    lines,
    asked,
    go: (...args: string[]) => run(args, { env, fetch, out: (l) => lines.push(l) }),
  };
}

test('lists the waitlist, ranked as the site ranks it, with the waitlist key', async () => {
  const c = cli(() => Response.json({ waitlist: LIST }));
  assert.equal(await c.go('waitlist', '--site', 'https://site.example/any/page'), 0);
  assert.equal(c.asked[0]!.url, 'https://site.example/_cmokit/waitlist');
  assert.equal((c.asked[0]!.init.headers as Record<string, string>).authorization, 'Bearer k');
  assert.match(c.lines[0]!, /1\. ada@example\.com\s+2 referrals, joined 2026-11-10, waiting/);
  assert.match(
    c.lines[1]!,
    /2\. bo@example\.com\s+0 referrals, joined 2026-11-10, activated 2026-11-11/,
  );
});

test('activates a person and says whether the message went out', async () => {
  const c = cli(() => Response.json({ email: 'ada@example.com', activated: true, sent: true }));
  assert.equal(
    await c.go('waitlist', 'activate', 'ada@example.com', '--site', 'https://site.example'),
    0,
  );
  assert.equal(c.asked[0]!.url, 'https://site.example/_cmokit/waitlist/activate');
  assert.equal(c.asked[0]!.init.method, 'POST');
  assert.equal(c.asked[0]!.init.body, JSON.stringify({ email: 'ada@example.com' }));
  assert.equal(c.lines[0], 'Activated ada@example.com, and sent the activation message.');
});

test('says plainly what went wrong', async () => {
  const missing = cli(() => Response.json({ problem: 'not on the waitlist' }, { status: 404 }));
  assert.equal(
    await missing.go('waitlist', 'activate', 'zed@example.com', '--site', 'https://site.example'),
    1,
  );
  assert.equal(missing.lines[0], 'cmokit: not on the waitlist');
  const refused = cli(() => new Response(null, { status: 401 }));
  assert.equal(await refused.go('waitlist', '--site', 'https://site.example'), 1);
  assert.equal(refused.lines[0], 'cmokit: the site refused CMOKIT_WAITLIST_KEY');
  const unset = cli(() => Response.json({}), {});
  assert.equal(await unset.go('waitlist', '--site', 'https://site.example'), 1);
  assert.equal(unset.lines[0], 'cmokit: CMOKIT_WAITLIST_KEY is not set');
  assert.equal(unset.asked.length, 0);
  const plain = cli(() => Response.json({}));
  assert.equal(await plain.go('waitlist', '--site', 'http://site.example'), 1);
  assert.equal(plain.asked.length, 0, 'the key is never sent over plain http');
});

test('needs a site, and an address to activate', async () => {
  const c = cli(() => Response.json({}));
  assert.equal(await c.go('waitlist'), 2);
  assert.equal(await c.go('waitlist', 'activate', '--site', 'https://site.example'), 2);
  assert.equal(c.asked.length, 0);
});

test('a site without a waitlist, or one that answers with no problem, is named for what it is', async () => {
  const none = cli(() => new Response(null, { status: 404 }));
  assert.equal(await none.go('waitlist', '--site', 'https://site.example'), 1);
  assert.equal(
    none.lines[0],
    'cmokit: the site has no waitlist, or its lifecycle has no waitlist key',
  );
  for (const status of [500, 503]) {
    const failing = cli(() => new Response('oops', { status }));
    assert.equal(await failing.go('waitlist', '--site', 'https://site.example'), 1);
    assert.equal(failing.lines[0], `cmokit: the site answered ${status}`);
  }
});

test('an empty waitlist says so, and one referral reads as one', async () => {
  const empty = cli(() => Response.json({ waitlist: [] }));
  assert.equal(await empty.go('waitlist', '--site', 'https://site.example'), 0);
  assert.deepEqual(empty.lines, ['Nobody has joined the waitlist yet.']);
  const one = [{ ...LIST[0]!, referrals: 1 }];
  const single = cli(() => Response.json({ waitlist: one }));
  assert.equal(await single.go('waitlist', '--site', 'https://site.example'), 0);
  assert.match(single.lines[0]!, new RegExp(`${one[0]!.email.replace('.', '\\.')}\\s+1 referral,`));
});

test('the json listing is the waitlist the site gave', async () => {
  const c = cli(() => Response.json({ waitlist: LIST }));
  assert.equal(await c.go('waitlist', '--site', 'https://site.example', '--json'), 0);
  assert.deepEqual(JSON.parse(c.lines.join('\n')), LIST);
});

test('a development site on localhost may use plain http', async () => {
  const c = cli(() => Response.json({ waitlist: [] }));
  assert.equal(await c.go('waitlist', '--site', 'http://localhost:8787'), 0);
  assert.equal(c.asked[0]!.url, 'http://localhost:8787/_cmokit/waitlist');
});

test('an activation that sent nothing says why it may not have', async () => {
  const c = cli(() => Response.json({ email: 'bo@example.com', activated: true, sent: false }));
  assert.equal(
    await c.go('waitlist', 'activate', 'bo@example.com', '--site', 'https://site.example'),
    0,
  );
  assert.match(c.lines[0]!, /^Activated bo@example\.com\. No activation message was sent/);
});
