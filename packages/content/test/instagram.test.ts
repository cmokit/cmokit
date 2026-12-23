import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  Customer,
  MetaError,
  aesGcmVault,
  createContentServer,
  instagramApp,
  metaAdsApp,
  type InstagramApp,
  type MetaAdsApp,
  type ReelComment,
  type Tokens,
} from '../src/index.ts';
import { CALENDAR_KEY, KEY, NO_POSTING, T0, eventsStandIn, sqlite, portal } from './fixtures.ts';

const STARTED = '__Host-cmokit-started';

const APP = 'https://app.example';
const SITE = 'https://brand.example';
const tokens: Tokens = {
  check: async (token) =>
    token === 'ada-token'
      ? { person: 'ada', audience: 'https://mcp.example', customer: 'acme' }
      : undefined,
};

/** A Meta that knows the brand's account by its code, and the comments on the brand's Reels. */
function fakeInstagram() {
  const comments: ReelComment[] = [];
  const read: string[] = [];
  const app: InstagramApp = {
    loginUrl: (state) =>
      `https://www.facebook.com/dialog/oauth?config_id=cfg&state=${encodeURIComponent(state)}`,
    async connect(code) {
      if (code !== 'brand-code')
        throw Object.assign(new Error('Invalid code'), { name: 'MetaError' });
      return { token: 'portfolio-token', id: '999', username: 'acmebrand', page: null };
    },
    reelComments: async (token, account) => {
      read.push(`${token} ${account}`);
      return { reels: 3, comments: [...comments] };
    },
    post: async () => null,
    recent: async () => [],
    threads: async () => [],
    thread: async () => {
      throw new Error('No conversations');
    },
    reply: async () => '',
    ...NO_POSTING,
  };
  const ads: MetaAdsApp = {
    loginUrl: (state) =>
      `https://www.facebook.com/dialog/oauth?config_id=ads&state=${encodeURIComponent(state)}`,
    async connect(code) {
      if (code !== 'ads-code')
        throw Object.assign(new Error('Invalid code'), { name: 'MetaError' });
      return {
        token: 'system-token',
        id: 'su-1',
        adAccounts: [{ id: 'act_1', name: 'Acme ads', currency: 'USD', status: 'active' }],
      };
    },
    assets: async () => ({ pages: [], adAccounts: [] }),
    locales: async () => [],
    partnership: async () => null,
    boostable: async () => ({ eligible: true, reasons: [] }),
    spendCap: async () => {},
    boost: async () => {},
    results: async () => ({
      delivery: 'ACTIVE',
      spend: 0,
      impressions: 0,
      reach: 0,
      clicks: 0,
      link_clicks: 0,
      conversations: 0,
    }),
    change: async () => {},
  };
  return { app, ads, comments, read };
}

function setup(withApp = true) {
  let now = T0;
  const { app, ads, comments, read } = fakeInstagram();
  const customer = new Customer(sqlite(), {
    vault: aesGcmVault(KEY),
    events: eventsStandIn().events,
    instagram: app,
    meta: ads,
    now: () => now,
  });
  const handle = createContentServer({
    issuer: 'https://auth.example',
    audience: 'https://mcp.example',
    tokens,
    portal,
    customer: () => customer,
    account: {
      origin: APP,
      email: async () => 'ada@example.com',
      exchange: async (form) =>
        form.get('code') === 'good-code'
          ? { access_token: 'ada-token', expires_in: 3600 }
          : undefined,
    },
    ...(withApp ? { instagram: app, meta: ads } : {}),
  });
  const join = async (fields: Record<string, string>) =>
    (
      await handle(
        new Request(`${APP}/join/acme`, {
          method: 'POST',
          body: new URLSearchParams(fields),
          headers: { origin: SITE, accept: 'application/json' },
        }),
      )
    ).json() as Promise<{
      referral: string;
      place: number;
      instagram?: { account: string; code: string };
    }>;
  // The cookie this browser holds that marks the connection it started, as a browser keeps it.
  let started: string | undefined;
  const keep = (response: Response) => {
    for (const value of response.headers.getSetCookie()) {
      const [pair = ''] = value.split(';');
      if (!pair.startsWith(`${STARTED}=`)) continue;
      started = /Max-Age=0(;|$)/.test(value) ? undefined : pair;
    }
    return response;
  };
  /** Meta sends the browser back; `from` is the cookie header of another browser, if not this one. */
  const back = async (login: string, code: string | null, from = started) => {
    const callback = new URL(`${APP}/instagram/callback`);
    callback.searchParams.set('state', new URL(login).searchParams.get('state')!);
    if (code) callback.searchParams.set('code', code);
    return keep(await handle(new Request(callback, from ? { headers: { cookie: from } } : {})));
  };
  const post = async (path: string) =>
    keep(
      await handle(
        new Request(`${APP}${path}`, {
          method: 'POST',
          body: new URLSearchParams({ shown: 'acme' }),
          headers: {
            cookie: '__Host-cmokit-session=ada-token',
            origin: APP,
            'content-type': 'application/x-www-form-urlencoded',
          },
        }),
      ),
    );
  const connectBrand = async () =>
    back((await post('/instagram/connect')).headers.get('location')!, 'brand-code');
  return {
    customer,
    handle,
    join,
    back,
    post,
    connectBrand,
    comments,
    read,
    later: (ms: number) => {
      now += ms;
    },
  };
}

test("the brand connects its Instagram through Meta's login, and its account and token are kept", async () => {
  const { post, back, customer, read } = setup();
  await customer.addUser('ada');
  assert.equal(
    (await post('/instagram/count')).headers.get('location'),
    '/waitlist?instagram=failed',
    'nothing to count before the brand connects',
  );
  const started = await post('/instagram/connect');
  assert.equal(started.status, 303);
  const login = new URL(started.headers.get('location')!);
  assert.equal(`${login.origin}${login.pathname}`, 'https://www.facebook.com/dialog/oauth');
  assert.match(login.searchParams.get('state')!, /^acme\.[A-Za-z0-9_-]{32}$/);
  assert.equal(
    (await back(login.toString(), 'brand-code')).headers.get('location'),
    `${APP}/waitlist?instagram=connected`,
  );
  const nonce = `${STARTED}=${login.searchParams.get('state')!.split('.')[1]}`;
  assert.equal(
    (await back(login.toString(), 'brand-code', nonce)).status,
    410,
    'a start is used once',
  );
  assert.equal((await customer.instagramAccount())!.username, 'acmebrand');
  assert.equal(
    (await post('/instagram/count')).headers.get('location'),
    '/waitlist?instagram=counted',
  );
  assert.deepEqual(
    read,
    ['portfolio-token 999'],
    "the brand's own account is read with the kept token",
  );
});

test('the brand disconnects its Instagram: the account and its token are forgotten, and it can connect again', async () => {
  const { post, customer, connectBrand, handle } = setup();
  await customer.addUser('ada');
  const waitlist = async () =>
    (
      await handle(
        new Request(`${APP}/waitlist`, { headers: { cookie: '__Host-cmokit-session=ada-token' } }),
      )
    ).text();
  await connectBrand();
  const connected = await waitlist();
  assert.match(connected, /Connected: @acmebrand\./);
  assert.match(connected, /<button type="submit"[^>]*>Disconnect Instagram<\/button>/);
  assert.doesNotMatch(connected, />Connect Instagram<\/button>/);
  assert.equal(
    (await post('/instagram/disconnect')).headers.get('location'),
    '/waitlist?instagram=disconnected',
  );
  assert.equal(await customer.instagramAccount(), null);
  assert.equal(
    (await post('/instagram/count')).headers.get('location'),
    '/waitlist?instagram=failed',
    'nothing to count once disconnected',
  );
  assert.match(await waitlist(), /<button type="submit"[^>]*>Connect Instagram<\/button>/);
  await connectBrand();
  assert.equal((await customer.instagramAccount())!.username, 'acmebrand');
});

test('Meta saying no sends the brand back to its account page, and an unknown start is gone', async () => {
  const { post, back, customer } = setup();
  await customer.addUser('ada');
  assert.equal(
    (await back((await post('/instagram/connect')).headers.get('location')!, null)).headers.get(
      'location',
    ),
    `${APP}/waitlist?instagram=failed`,
  );
  assert.equal(
    (
      await back((await post('/instagram/connect')).headers.get('location')!, 'not-a-code')
    ).headers.get('location'),
    `${APP}/waitlist?instagram=failed`,
  );
  assert.equal(
    (await back('https://www.facebook.com/dialog/oauth?state=acme.' + 'x'.repeat(32), 'brand-code'))
      .status,
    410,
  );
  assert.equal(await customer.instagramAccount(), null);
});

test('only the browser that started a connection can finish it', async () => {
  const { post, back, customer } = setup();
  await customer.addUser('ada');
  for (const [path, code, done] of [
    ['/instagram/connect', 'brand-code', `${APP}/waitlist?instagram=connected`],
    ['/meta/connect', 'ads-code', `${APP}/?meta=connected`],
  ] as const) {
    const started = await post(path);
    const login = started.headers.get('location')!;
    const nonce = new URL(login).searchParams.get('state')!.split('.')[1];
    const kept = started.headers.getSetCookie().find((value) => value.startsWith(`${STARTED}=`));
    assert.match(kept!, new RegExp(`^${STARTED}=${nonce}; Max-Age=\\d+; Path=/; Secure; HttpOnly`));
    // Someone who sends the consent link they started to another person's browser gets nothing.
    assert.equal((await back(login, code, '')).status, 410, 'a browser with no start');
    assert.equal(
      (await back(login, code, `${STARTED}=${'y'.repeat(32)}`)).status,
      410,
      'a browser that started another connection',
    );
    assert.equal(await customer.instagramAccount(), null);
    assert.equal(await customer.metaAds(), null);
    // The start isn't used up, so the browser that started it still finishes.
    const finished = await back(login, code);
    assert.equal(finished.headers.get('location'), done);
    assert.ok(
      finished.headers.getSetCookie().some((value) => value.startsWith(`${STARTED}=;`)),
      'the browser forgets the start',
    );
    if (path === '/instagram/connect') await customer.instagramDisconnect();
    else await customer.metaDisconnect();
  }
});

test("once the brand connected, joining answers with its account and the person's code to comment", async () => {
  const { join, customer, connectBrand } = setup();
  await customer.addUser('ada');
  await customer.waitlistSetSites([SITE]);
  assert.equal(
    (await join({ email: 'di@example.com' })).instagram,
    undefined,
    'no Instagram step before the brand connects',
  );
  await connectBrand();
  const cy = await join({ email: 'cy@example.com' });
  assert.deepEqual(cy.instagram, {
    account: 'acmebrand',
    code: new URL(cy.referral).searchParams.get('ref'),
  });
});

test('with no Instagram app set up, joining offers no Instagram step even if an account was kept', async () => {
  const { join, customer } = setup(false);
  await customer.waitlistSetSites([SITE]);
  await customer.instagramSave('ada', '999', 'acmebrand', 'token');
  assert.equal((await join({ email: 'cy@example.com' })).instagram, undefined);
});

test('commenting a code proves the handle, and each Reel that handle commented on moves the person up', async () => {
  const { join, customer, connectBrand, comments, post, later } = setup();
  await customer.addUser('ada');
  await customer.waitlistSetSites([SITE]);
  await connectBrand();
  await join({ email: 'di@example.com' });
  later(1000);
  const cy = await join({ email: 'cy@example.com' });
  assert.equal(cy.place, 2);
  comments.push(
    { reel: 'r1', username: 'cy.makes', text: `Joining! ${cy.instagram!.code}` },
    { reel: 'r2', username: 'cy.makes', text: 'Love this' },
    { reel: 'r1', username: 'stranger', text: 'nice' },
  );
  assert.equal(
    (await post('/instagram/count')).headers.get('location'),
    '/waitlist?instagram=counted',
  );
  assert.deepEqual(
    (await customer.waitlistList()).map((p) => [p.email, p.instagram, p.engaged]),
    [
      ['cy@example.com', 'cy.makes', 2],
      ['di@example.com', null, 0],
    ],
  );
  assert.deepEqual((await customer.instagramAccount())!.counted, {
    at: new Date(T0 + 1000).toISOString(),
    reels: 3,
    people: 1,
  });
  assert.equal(
    (await join({ email: 'cy@example.com' })).place,
    1,
    'commenting on two Reels moved them ahead',
  );
});

test('the first proof stands: a handle already tied, or a person already tied, does not move', async () => {
  const { customer, connectBrand, comments } = setup();
  await customer.addUser('ada');
  await connectBrand();
  const a = await customer.waitlistJoin('a@example.com');
  const b = await customer.waitlistJoin('b@example.com');
  comments.push({ reel: 'r1', username: 'cy.makes', text: a.code });
  await customer.instagramCount();
  comments.push(
    { reel: 'r2', username: 'cy.makes', text: b.code },
    { reel: 'r2', username: 'someone', text: a.code },
  );
  await customer.instagramCount();
  assert.deepEqual(
    (await customer.waitlistList()).map((p) => [p.email, p.instagram, p.engaged]),
    [
      ['a@example.com', 'cy.makes', 2],
      ['b@example.com', null, 0],
    ],
  );
});

test("the brand connects its Meta ad accounts through Meta's login with the ads configuration, from the home tab", async () => {
  const { post, back, customer } = setup();
  await customer.addUser('ada');
  const started = await post('/meta/connect');
  assert.equal(started.status, 303);
  const login = new URL(started.headers.get('location')!);
  assert.equal(login.searchParams.get('config_id'), 'ads');
  assert.match(login.searchParams.get('state')!, /^acme\.[A-Za-z0-9_-]{32}$/);
  assert.equal(
    (await back(login.toString(), 'ads-code')).headers.get('location'),
    `${APP}/?meta=connected`,
  );
  assert.deepEqual(await customer.metaAds(), {
    adAccounts: [{ id: 'act_1', name: 'Acme ads', currency: 'USD', status: 'active' }],
  });
  assert.equal(
    await customer.instagramAccount(),
    null,
    'connecting ads connects no Instagram account',
  );
  assert.equal(
    (
      await back(
        login.toString(),
        'ads-code',
        `${STARTED}=${login.searchParams.get('state')!.split('.')[1]}`,
      )
    ).status,
    410,
    'the start is used up',
  );

  assert.equal(
    (await back((await post('/meta/connect')).headers.get('location')!, 'wrong')).headers.get(
      'location',
    ),
    `${APP}/?meta=failed`,
  );
  assert.equal((await post('/meta/disconnect')).headers.get('location'), '/?meta=disconnected');
  assert.equal(await customer.metaAds(), null);
});

test('the Meta ads link opens its connect step for the brand, after signing in, and Home lists Meta ads once', async () => {
  const { handle, customer } = setup();
  await customer.addUser('ada');
  const get = (path: string, cookie?: string) =>
    handle(new Request(`${APP}${path}`, cookie ? { headers: { cookie } } : {}));
  const cookies = (response: Response) =>
    response.headers.getSetCookie().map((c) => c.split(';')[0]!);

  // Signed out, the link goes to the sign-in and keeps the step, and the callback comes back to it.
  const out = await get('/meta/connect?b=acme');
  assert.equal(new URL(out.headers.get('location')!).pathname, '/oauth2/authorize');
  const kept = cookies(out);
  assert.ok(kept.includes('__Host-cmokit-connect=meta.acme'));
  const state = new URL(out.headers.get('location')!).searchParams.get('state')!;
  const callback = await get(`/callback?code=good-code&state=${state}`, kept.join('; '));
  assert.equal(callback.headers.get('location'), '/meta/connect?b=acme');
  assert.ok(cookies(callback).includes('__Host-cmokit-connect='), 'the kept step is cleared');
  assert.equal(
    (await get('/meta/connect?b=../evil')).headers
      .getSetCookie()
      .some((c) => c.startsWith('__Host-cmokit-connect=')),
    false,
    'a malformed brand is never kept',
  );

  // Signed in, it is one button that starts Meta's login, for the brand the link names.
  const step = await get('/meta/connect?b=acme', '__Host-cmokit-session=ada-token');
  assert.equal(step.status, 200);
  assert.ok(cookies(step).includes('__Host-cmokit-brand=acme'));
  const page = await step.text();
  assert.match(page, /<form method="post" action="\/meta\/connect">/);
  assert.match(page, /Use a computer\./);
  assert.equal(
    (await get('/meta/connect?b=other', '__Host-cmokit-session=ada-token')).headers.get('location'),
    '/',
    'not a brand of theirs',
  );
  assert.match(
    await (await get('/instagram/connect?b=acme', '__Host-cmokit-session=ada-token')).text(),
    /action="\/instagram\/connect"/,
  );

  // Home offers Meta ads in its own section, not again under Not connected yet, while Instagram links to its step.
  const home = (await (await get('/', '__Host-cmokit-session=ada-token')).text()).replace(
    /<!-- -->/g,
    '',
  );
  assert.equal(home.match(/Connect Meta ads/g)?.length, 1);
  assert.match(
    home,
    /Instagram \(optional\): <a[^>]*href="https:\/\/app\.example\/instagram\/connect\?b=acme"/,
  );
});

test("each connection's page connects it, and once it is there shows what it is connected as and disconnects it", async () => {
  const { handle, post, connectBrand, customer } = setup();
  await customer.addUser('ada');
  const page = async (path: string) =>
    (
      await handle(
        new Request(`${APP}${path}`, { headers: { cookie: '__Host-cmokit-session=ada-token' } }),
      )
    ).text();

  // The event platform: Connect makes a one-time link to its key page, on the account page's origin.
  assert.match(
    await page('/events/connect?b=acme'),
    /<form method="post" action="\/events\/connect">\s*<input type="hidden" name="shown" value="acme">[\s\S]*Connect Stand-in Events/,
    'the form names the brand the page shows',
  );
  const started = await post('/events/connect');
  assert.equal(started.status, 303);
  const link = new URL(started.headers.get('location')!);
  assert.equal(`${link.origin}${link.pathname}`, `${APP}/customers/acme/connect`);
  assert.equal((await customer.connect(link.searchParams.get('t')!, CALENDAR_KEY)).ok, true);
  const events = await page('/events/connect?b=acme');
  assert.match(events, /Connected: Supper calendar\./);
  assert.match(events, /<form method="post" action="\/events\/disconnect">/);
  assert.equal((await post('/events/disconnect')).headers.get('location'), '/?events=disconnected');
  assert.deepEqual(await customer.connection('events'), { label: 'Stand-in Events', name: null });

  // Instagram and Meta ads: their page disconnects them once they are there.
  await connectBrand();
  const instagram = await page('/instagram/connect?b=acme');
  assert.match(instagram, /Connected: @acmebrand\./);
  assert.match(instagram, /action="\/instagram\/disconnect"/);
  await customer.metaSave('ada', 'su-1', 'system-token', [
    { id: 'act_1', name: 'Acme ads', currency: 'USD', status: 'active' },
  ]);
  assert.match(
    await page('/meta/connect?b=acme'),
    /Connected: Acme ads\.[\s\S]*action="\/meta\/disconnect"/,
  );

  // Messages come with Instagram: its page connects or disconnects them with it, and offers nothing else.
  await customer.instagramSave('ada', '999', 'acmebrand', 'portfolio-token');
  assert.doesNotMatch(await page('/instagram/connect?b=acme'), /Reconnect/);
  await customer.instagramSave('ada', '999', 'acmebrand', 'portfolio-token', {
    id: 'page-1',
    name: 'Acme',
    token: 'page-token',
  });
  const withMessages = await page('/instagram/connect?b=acme');
  assert.match(withMessages, /count comments on them, or read your messages/);
  assert.doesNotMatch(withMessages, /Reconnect/);
  assert.doesNotMatch(
    await page('/messages/connect?b=acme'),
    /Instagram messages/,
    'messages have no page of their own',
  );
});

test('account_status links each connection to its page on the account page, for the brand Claude serves', async () => {
  const { handle, customer } = setup();
  await customer.addUser('ada');
  await customer.instagramSave('ada', '999', 'acmebrand', 'token');
  const answer = (await (
    await handle(
      new Request('https://mcp.example/customers/acme/mcp', {
        method: 'POST',
        headers: {
          authorization: 'Bearer ada-token',
          'content-type': 'application/json',
          accept: 'application/json, text/event-stream',
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'tools/call',
          params: { name: 'account_status', arguments: {} },
        }),
      }),
    )
  ).json()) as any;
  const status = answer.result.structuredContent;
  assert.equal(
    status.connections.find((c: any) => c.vendor === 'instagram').page,
    `${APP}/instagram/connect?b=acme`,
  );
  assert.equal(
    status.missing.find((m: any) => m.what === 'event platform').link,
    `${APP}/events/connect?b=acme`,
  );
  assert.equal(
    status.missing.find((m: any) => m.what === 'meta ads').link,
    `${APP}/meta/connect?b=acme`,
  );
  assert.equal(
    status.missing.some((m: any) => m.what === 'instagram messages'),
    false,
    "messages are part of Instagram's row",
  );
  assert.equal(
    'messages' in status.connections.find((c: any) => c.vendor === 'instagram'),
    false,
    'the row is Connect or Disconnect, nothing more',
  );
});

test('without the ads configuration, Meta ads are not offered', async () => {
  const { app } = fakeInstagram();
  const customer = new Customer(sqlite(), {
    vault: aesGcmVault(KEY),
    events: eventsStandIn().events,
    instagram: app,
  });
  await customer.addUser('ada');
  const handle = createContentServer({
    issuer: 'https://auth.example',
    audience: 'https://mcp.example',
    tokens,
    portal,
    customer: () => customer,
    account: { origin: APP, exchange: async () => undefined, email: async () => 'ada@example.com' },
    instagram: app,
  });
  const started = await handle(
    new Request(`${APP}/meta/connect`, {
      method: 'POST',
      body: new URLSearchParams({ shown: 'acme' }),
      headers: {
        cookie: '__Host-cmokit-session=ada-token',
        origin: APP,
        'content-type': 'application/x-www-form-urlencoded',
      },
    }),
  );
  assert.equal(started.status, 404);
});

test("the ads client logs in with the ads configuration and reads the ad accounts the portfolio's system user was given", async () => {
  const asked: string[] = [];
  const answers: Record<string, unknown> = {
    'https://graph.facebook.com/v27.0/oauth/access_token': {
      access_token: 'system',
      token_type: 'bearer',
    },
    'https://graph.facebook.com/v27.0/me': { id: 'su-1' },
    'https://graph.facebook.com/v27.0/su-1/assigned_ad_accounts': {
      data: [
        { id: 'act_1', name: 'Acme ads', currency: 'USD', account_status: 1 },
        { id: 'act_2', name: 'Old', currency: 'EUR', account_status: 101 },
      ],
    },
  };
  const options = {
    appId: 'app',
    appSecret: 'secret',
    configId: 'cfg',
    redirectUri: `${APP}/instagram/callback`,
    fetch: (async (input: string) => {
      const url = new URL(input);
      asked.push(input);
      const answer = answers[`${url.origin}${url.pathname}`];
      return Response.json(answer ?? { error: { message: 'unknown' } }, {
        status: answer ? 200 : 400,
      });
    }) as typeof fetch,
  };
  const ads = metaAdsApp({ ...options, configId: 'ads-cfg' });
  const login = new URL(ads.loginUrl('acme.state'));
  assert.equal(login.searchParams.get('config_id'), 'ads-cfg');
  assert.equal(
    login.searchParams.get('override_default_response_type'),
    'true',
    'as Meta asks of a system-user login',
  );
  assert.equal(login.searchParams.get('response_type'), 'code');
  assert.equal(login.searchParams.get('redirect_uri'), `${APP}/instagram/callback`);
  assert.deepEqual(await ads.connect('the-code'), {
    token: 'system',
    id: 'su-1',
    adAccounts: [
      { id: 'act_1', name: 'Acme ads', currency: 'USD', status: 'active' },
      { id: 'act_2', name: 'Old', currency: 'EUR', status: 'closed' },
    ],
  });
  assert.equal(new URL(asked[2]!).searchParams.get('fields'), 'id,name,currency,account_status');
});

test('the Instagram client logs in with the configuration, trades the code for a long-lived user token, finds the account through its Page, and reads Reel comments', async () => {
  const asked: string[] = [];
  const answers: Record<string, unknown> = {
    'https://graph.facebook.com/v27.0/me/accounts': {
      data: [
        { id: 'p-none', name: 'No Instagram', access_token: 'none-token' },
        {
          id: 'p-acme',
          name: 'Acme',
          access_token: 'page-token',
          instagram_business_account: { id: '17841', username: 'AcmeBrand' },
        },
      ],
    },
    'https://graph.facebook.com/v27.0/17841/media': {
      data: [
        { id: 'r1', media_product_type: 'REELS' },
        { id: 'p1', media_product_type: 'FEED' },
        { id: 'r2', media_product_type: 'REELS' },
      ],
    },
    'https://graph.facebook.com/v27.0/r1/comments': {
      data: [{ username: 'A', text: 'code1' }, { username: 'b' }],
    },
    'https://graph.facebook.com/v27.0/r2/comments': { data: [{ username: 'a', text: 'again' }] },
  };
  const app = instagramApp({
    appId: 'app',
    appSecret: 'secret',
    configId: 'cfg',
    redirectUri: `${APP}/instagram/callback`,
    fetch: (async (input: string) => {
      const url = new URL(input);
      asked.push(input);
      // Meta's one address for both trades: the code for a short-lived token, then that for a long-lived one.
      if (url.pathname.endsWith('/oauth/access_token'))
        return Response.json({
          access_token:
            url.searchParams.get('grant_type') === 'fb_exchange_token' ? 'long' : 'short',
        });
      const answer = answers[`${url.origin}${url.pathname}`];
      return Response.json(answer ?? { error: { message: 'unknown' } }, {
        status: answer ? 200 : 400,
      });
    }) as typeof fetch,
  });
  const login = new URL(app.loginUrl('acme.state'));
  assert.equal(`${login.origin}${login.pathname}`, 'https://www.facebook.com/dialog/oauth');
  assert.equal(login.searchParams.get('client_id'), 'app');
  assert.equal(login.searchParams.get('config_id'), 'cfg');
  assert.equal(login.searchParams.get('redirect_uri'), `${APP}/instagram/callback`);
  assert.equal(login.searchParams.get('response_type'), 'code');
  assert.equal(login.searchParams.get('state'), 'acme.state');
  assert.equal(
    login.searchParams.get('override_default_response_type'),
    null,
    "a user-token login keeps Meta's default response type",
  );

  assert.deepEqual(await app.connect('the-code'), {
    token: 'long',
    id: '17841',
    username: 'acmebrand',
    page: { id: 'p-acme', name: 'Acme', token: 'page-token' },
  });
  const [exchange, longLived, pages] = asked.map((a) => new URL(a));
  assert.equal(exchange!.searchParams.get('code'), 'the-code');
  assert.equal(exchange!.searchParams.get('client_secret'), 'secret');
  assert.equal(exchange!.searchParams.get('redirect_uri'), `${APP}/instagram/callback`);
  assert.equal(longLived!.searchParams.get('grant_type'), 'fb_exchange_token');
  assert.equal(
    longLived!.searchParams.get('fb_exchange_token'),
    'short',
    "the code's token is traded",
  );
  assert.equal(longLived!.searchParams.get('client_secret'), 'secret');
  assert.equal(pages!.searchParams.get('access_token'), 'long', 'the Pages are read as the person');
  assert.equal(
    pages!.searchParams.get('fields'),
    'id,name,access_token,instagram_business_account{id,username}',
  );
  assert.equal(
    pages!.searchParams.get('limit'),
    '100',
    'every Page the person shared, in one read',
  );

  assert.equal(await app.renew!('long'), 'long');
  assert.equal(new URL(asked.at(-1)!).searchParams.get('fb_exchange_token'), 'long');

  assert.deepEqual(await app.reelComments('long', '17841'), {
    reels: 2,
    comments: [
      { reel: 'r1', username: 'a', text: 'code1' },
      { reel: 'r1', username: 'b', text: '' },
      { reel: 'r2', username: 'a', text: 'again' },
    ],
  });
  await assert.rejects(app.reelComments('long', 'nobody'), { name: 'MetaError' });
});

test('a login that shared no Page linked to an Instagram account connects nothing, and says why', async () => {
  const app = instagramApp({
    appId: 'app',
    appSecret: 'secret',
    configId: 'cfg',
    redirectUri: `${APP}/instagram/callback`,
    fetch: (async (input: string) => {
      const url = new URL(input);
      if (url.pathname.endsWith('/oauth/access_token')) return Response.json({ access_token: 't' });
      return Response.json({
        data: [
          { id: 'p1', access_token: 'a' },
          { id: 'p3', access_token: 'c', instagram_business_account: { id: '2' } },
        ],
      });
    }) as typeof fetch,
  });
  await assert.rejects(app.connect('code'), {
    name: 'MetaError',
    message: /No Instagram professional account linked to a Facebook Page/,
  });
});

test('a Page linked to the account that Meta gave no token for connects nothing', async () => {
  const app = instagramApp({
    appId: 'app',
    appSecret: 'secret',
    configId: 'cfg',
    redirectUri: `${APP}/instagram/callback`,
    fetch: (async (input: string) =>
      new URL(input).pathname.endsWith('/oauth/access_token')
        ? Response.json({ access_token: 't' })
        : Response.json({
            data: [{ id: 'p2', instagram_business_account: { id: '1', username: 'x' } }],
          })) as typeof fetch,
  });
  await assert.rejects(app.connect('code'), {
    name: 'MetaError',
    message: /no token for the linked Page/,
  });
});

test('Meta giving no token in a trade is a refusal, not a connection', async () => {
  const app = instagramApp({
    appId: 'app',
    appSecret: 'secret',
    configId: 'cfg',
    redirectUri: `${APP}/instagram/callback`,
    fetch: (async (input: string) =>
      Response.json(
        new URL(input).searchParams.get('grant_type') === 'fb_exchange_token'
          ? {}
          : { access_token: 'short' },
      )) as typeof fetch,
  });
  await assert.rejects(app.connect('code'), { name: 'MetaError', message: 'Meta gave no token' });
  await assert.rejects(app.renew!('long'), { name: 'MetaError', message: 'Meta gave no token' });
});

test('an activated person who proved their handle is let in by the Instagram account that signs in with it, which keeps their place by its ID', async () => {
  const { customer, connectBrand, comments } = setup();
  await customer.addUser('ada');
  await connectBrand();
  const cy = await customer.waitlistJoin('cy@example.com');
  const di = await customer.waitlistJoin('di@example.com');
  comments.push(
    { reel: 'r1', username: 'cy.makes', text: cy.code },
    { reel: 'r1', username: 'di.draws', text: di.code },
  );
  await customer.instagramCount();
  assert.equal(
    await customer.waitlistActivatedInstagram('ig-cy', 'cy.makes'),
    false,
    'proved, but not activated yet',
  );
  await customer.waitlistActivate('cy@example.com');

  assert.equal(await customer.waitlistActivatedInstagram('ig-cy', '@Cy.Makes'), true);
  assert.equal(
    await customer.waitlistActivatedInstagram('ig-cy', 'cy.renamed'),
    true,
    'a changed handle is found by the account ID',
  );
  assert.equal(
    await customer.waitlistActivatedInstagram('ig-other', 'cy.makes'),
    false,
    'another account that takes the handle later is not let in',
  );
  assert.equal(
    await customer.waitlistActivatedInstagram('ig-di', 'di.draws'),
    false,
    'Di proved her handle but nobody activated her',
  );
  assert.equal(await customer.waitlistActivatedInstagram('ig-x', 'nobody'), false);
});

test("Meta's code, subcode and trace come with its refusal, so the cause is known from the first try", async () => {
  const app = instagramApp({
    appId: 'app',
    appSecret: 'secret',
    configId: 'cfg',
    redirectUri: `${APP}/instagram/callback`,
    fetch: (async () =>
      Response.json(
        {
          error: {
            message: 'Authorization Error',
            type: 'OAuthException',
            code: 10,
            error_subcode: 2207050,
            fbtrace_id: 'AbcTrace',
          },
        },
        { status: 403 },
      )) as typeof fetch,
  });
  const refused = await app
    .post('portfolio', '17841', 'm-1')
    .catch((error: unknown) => error as MetaError);
  assert.ok(refused instanceof MetaError);
  assert.deepEqual(
    [refused.message, refused.code, refused.subcode, refused.trace],
    ['Authorization Error', 10, 2207050, 'AbcTrace'],
  );
  assert.equal(refused.detail, 'code 10, subcode 2207050, trace AbcTrace');
  assert.equal(new MetaError('No token').detail, '', 'nothing to add when Meta gave none');
});
