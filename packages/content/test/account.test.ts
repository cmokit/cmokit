import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createContentServer, type Tokens } from '../src/index.ts';
import { deleteBrand, goesWithIt } from '../src/brand-deletion.ts';
import { Refusal } from '../src/customer.ts';
import { portalScript } from '../src/pages.ts';
import { newCustomer, portal, readyCustomer } from './fixtures.ts';

const ORIGIN = 'https://mcp.example';
const APP = 'https://app.example';
const ISSUER = 'https://auth.example';
const tokens: Tokens = {
  async check(token) {
    if (token === 'ada-token') return { person: 'ada', audience: ORIGIN, customer: 'acme' };
    if (token === 'bob-token') return { person: 'bob', audience: ORIGIN, customer: 'acme' };
    if (token === 'new-token') return { person: 'new', audience: ORIGIN };
    if (token === 'other-audience')
      return { person: 'ada', audience: 'https://elsewhere.example', customer: 'acme' };
    return undefined;
  },
};

async function server(
  options: {
    terms?: boolean;
    brands?: boolean;
    cmokit?: string;
    brandsOf?: Record<string, string[]>;
    deletable?: boolean;
    ways?: boolean;
    /** Brands can be deleted, by the real delete, over these stores. */
    deleteBrands?: boolean;
  } = {},
) {
  const acme = await readyCustomer();
  const other = newCustomer().customer;
  const joined: [string, string, string | null][] = [];
  const dropped: [string, string][] = [];
  const exchanged: URLSearchParams[] = [];
  const added: [string, string][] = [];
  const renamed: [string, string, string][] = [];
  const deleted: string[] = [];
  const links: string[] = [];
  const ways: [string, string][] = [];
  const addressChanges: string[] = [];
  const names: Record<string, string> = { 'cfo-kit-0a1b2c': 'CFO Kit' };
  const customerOf = (slug: string) =>
    slug === 'acme' ? acme.customer : slug === 'cfo-kit-0a1b2c' ? other : newCustomer().customer;
  const drop = (person: string, slug: string) => {
    dropped.push([person, slug]);
    if (options.brandsOf)
      options.brandsOf[person] = (options.brandsOf[person] ?? []).filter((s) => s !== slug);
  };
  const handle = createContentServer({
    issuer: ISSUER,
    audience: ORIGIN,
    tokens,
    portal,
    customer: customerOf,
    customersOf: async (person) => options.brandsOf?.[person] ?? [],
    ...(options.terms
      ? { terms: async () => ({ url: 'https://example.com/terms', version: '2026-11-08' }) }
      : {}),
    account: {
      origin: APP,
      exchange: async (form) => {
        exchanged.push(form);
        if (form.get('grant_type') === 'refresh_token')
          return form.get('refresh_token') === 'ada-renew'
            ? { access_token: 'ada-token', expires_in: 3600, refresh_token: 'ada-renew-2' }
            : undefined;
        return form.get('code') === 'good-code'
          ? { access_token: 'ada-token', expires_in: 3600, refresh_token: 'ada-renew' }
          : undefined;
      },
      email: async (person) => (person === 'ada' ? 'ada@example.com' : null),
      ...(options.brands
        ? {
            addBrand: async (person: string, name: string) => {
              added.push([person, name]);
              return 'cfo-kit-0a1b2c';
            },
            brands: async (person: string) =>
              (options.brandsOf?.[person] ?? ['acme']).map((slug) => ({
                slug,
                name: names[slug] ?? null,
              })),
            renameBrand: async (person: string, slug: string, name: string) => {
              renamed.push([person, slug, name]);
              names[slug] = name;
            },
            joinBrand: async (person: string, slug: string, name: string | null) => {
              joined.push([person, slug, name]);
              if (options.brandsOf)
                options.brandsOf[person] = [...(options.brandsOf[person] ?? []), slug];
            },
            dropBrand: async (person: string, slug: string) => drop(person, slug),
          }
        : {}),
      ...(options.cmokit ? { cmokitWaitlist: options.cmokit } : {}),
      ...(options.ways
        ? {
            handle: async (person: string) => (person === 'ada' ? 'ada.makes' : null),
            waysIn: async (person: string) =>
              person === 'ada'
                ? [
                    'email:ada@example.com',
                    'email:ada@work.example',
                    'github:42',
                    'instagram:meta-ada',
                  ]
                : person === 'bob'
                  ? ['instagram:meta-bob']
                  : [],
            makePrimary: async (person: string, address: string) => {
              addressChanges.push(`primary ${person} ${address}`);
              return true;
            },
            removeAddress: async (person: string, address: string) => {
              addressChanges.push(`remove ${person} ${address}`);
              return true;
            },
            addWay: async (person: string) => {
              links.push(person);
              return `1.link-for-${person}`;
            },
            // The issuer's answer depends on whose sign-in came back: a new one joins, a known one goes on as it, another is refused.
            joinWay: async (link: string, way: string) => {
              ways.push([link, way]);
              return way === 'way-new'
                ? { done: 'joined' as const }
                : way === 'way-known'
                  ? { done: 'signedIn' as const }
                  : {
                      problem:
                        'That sign-in already reaches another CMOKit account that has brands, so the two were not joined.',
                    };
            },
          }
        : {}),
      ...(options.deleteBrands
        ? {
            deleteBrand: (person: string, slug: string) =>
              deleteBrand(
                {
                  ...(options.cmokit ? { owner: options.cmokit } : {}),
                  brand: customerOf,
                  brands: async (p) => options.brandsOf?.[p] ?? ['acme'],
                  dropBrand: async (p, s) => drop(p, s),
                },
                person,
                slug,
              ),
          }
        : {}),
      ...(options.deletable
        ? {
            deleteAccount: async (person: string) => {
              if (person === 'ada' && options.cmokit === 'acme')
                throw new Refusal(
                  "This account runs CMOKit's own waitlist, so it cannot be deleted here.",
                );
              deleted.push(person);
            },
          }
        : {}),
    },
  });
  const get = (path: string, cookie?: string) =>
    handle(new Request(`${APP}${path}`, cookie ? { headers: { cookie } } : {}));
  // A form names the brand its page showed, as the page's forms do: the brand the cookie named when
  // the page was drawn, else the one the sign-in serves; a test passes shown to name another, or none.
  const post = (path: string, form: Record<string, string>, cookie: string, origin = APP) => {
    const showing = cookie.match(/__Host-cmokit-brand=([^;]+)/)?.[1] ?? 'acme';
    return handle(
      new Request(`${APP}${path}`, {
        method: 'POST',
        body: new URLSearchParams({ shown: showing, ...form }),
        headers: { cookie, origin, 'content-type': 'application/x-www-form-urlencoded' },
      }),
    );
  };
  return {
    handle,
    get,
    post,
    exchanged,
    added,
    renamed,
    deleted,
    links,
    ways,
    addressChanges,
    joined,
    dropped,
    acme: acme.customer,
    other,
  };
}

const session = (token: string) => `__Host-cmokit-session=${token}`;

/** A page's words as a person reads them: no tags, React's text separators or entities, one space between words. */
const words = (html: string) =>
  html
    .replace(/<script[^>]*>.*?<\/script>/gs, '')
    .replace(/<style>.*?<\/style>/gs, '')
    .replace(/<!-- -->/g, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();

test('the account page describes itself as a public OAuth client by its metadata document', async () => {
  const { get } = await server();
  assert.deepEqual(await (await get('/client.json')).json(), {
    client_id: `${APP}/client.json`,
    client_name: 'CMOKit account',
    client_uri: APP,
    redirect_uris: [`${APP}/callback`],
    grant_types: ['authorization_code', 'refresh_token'],
    response_types: ['code'],
    token_endpoint_auth_method: 'none',
  });
});

test('signing in sends the person to the issuer with PKCE, and the callback keeps the token in an HttpOnly cookie', async () => {
  const { get, exchanged } = await server();
  const start = await get('/signin');
  assert.equal(start.status, 302);
  const authorize = new URL(start.headers.get('location')!);
  assert.equal(`${authorize.origin}${authorize.pathname}`, `${ISSUER}/oauth2/authorize`);
  assert.equal(authorize.searchParams.get('client_id'), `${APP}/client.json`);
  assert.equal(authorize.searchParams.get('redirect_uri'), `${APP}/callback`);
  assert.equal(authorize.searchParams.get('code_challenge_method'), 'S256');
  assert.equal(authorize.searchParams.get('resource'), ORIGIN);
  const state = authorize.searchParams.get('state')!;
  const signin = start.headers.get('set-cookie')!;
  assert.match(signin, /^__Host-cmokit-signin=[^;]+; .*HttpOnly/);
  const pair = signin.split(';')[0];

  // A callback whose state is not the one this browser started is refused, and no code is traded.
  const forged = await get(`/callback?code=good-code&state=other`, pair);
  assert.equal(forged.headers.get('location'), '/signin');
  assert.equal(exchanged.length, 0);

  const done = await get(`/callback?code=good-code&state=${state}`, pair);
  assert.equal(done.status, 302);
  assert.equal(done.headers.get('location'), '/');
  const sent = exchanged[0];
  assert.equal(sent!.get('grant_type'), 'authorization_code');
  assert.equal(sent!.get('client_id'), `${APP}/client.json`);
  assert.equal(sent!.get('code_verifier'), pair!.split('=')[1]!.split('.')[1]);
  const cookies = done.headers.getSetCookie();
  const kept = cookies.find((c) => c.startsWith('__Host-cmokit-session=ada-token'))!;
  assert.match(kept, /HttpOnly/);
  assert.match(kept, /Secure/);
  assert.match(kept, /SameSite=Lax/);
  assert.match(kept, /Max-Age=3600/);

  const refused = await get(`/callback?code=bad-code&state=${state}`, pair);
  assert.equal(refused.headers.get('location'), '/signin');
});

test('a sign-in the person refused ends there: signed out, they are told so, and signed in, they go back to their account', async () => {
  const { get, exchanged } = await server();
  const start = await get('/signin');
  const state = new URL(start.headers.get('location')!).searchParams.get('state')!;
  const pair = start.headers.get('set-cookie')!.split(';')[0]!;
  const refused = `/callback?error=access_denied&state=${state}`;

  const signedOut = await get(refused, pair);
  assert.equal(signedOut.status, 200);
  assert.match(words(await signedOut.text()), /You are signed out/);
  assert.ok(
    signedOut.headers.getSetCookie().some((c) => c.startsWith('__Host-cmokit-signin=;')),
    'the sign-in this browser started is forgotten',
  );

  const back = await get(refused, `${pair}; ${session('ada-token')}`);
  assert.equal(back.status, 302);
  assert.equal(back.headers.get('location'), '/');

  // A refusal that names another browser's sign-in starts a new one, as any broken callback does.
  const other = await get('/callback?error=access_denied&state=other', pair);
  assert.equal(other.headers.get('location'), '/signin');
  assert.equal(exchanged.length, 0, 'no code is traded for a refusal');
});

test('Home shows the brand, its brand context and connections, and changes none of them; Account shows who is signed in', async () => {
  const { get } = await server({ terms: true });
  const page = await get('/', session('ada-token'));
  assert.equal(page.status, 200);
  const html = await page.text();
  assert.match(await (await get('/account', session('ada-token'))).text(), /ada@example\.com/);
  assert.match(html, /A weekly supper for makers\./);
  assert.match(
    html,
    /<li><strong[^>]*>No<\/strong> hype<\/li>/,
    "a section's Markdown is shown formatted",
  );
  assert.match(html, /Supper/);
  // React marks where one text node ends and the next begins; the person reads the text alone.
  assert.match(html.replaceAll('<!-- -->', ''), /not accepted .*the beta terms/);
  assert.match(html, /\/customers\/acme\/terms\?t=/);
  assert.match(html, /ask Claude/);
  assert.doesNotMatch(html, /<form/, 'Home changes nothing');
  // With no Meta app, the event platform is the one connection Home offers.
  const rows = html.match(/<ul aria-label="Connections".*?<\/ul>/)?.[0] ?? '';
  assert.equal((rows.match(/<li/g) ?? []).length, 1);
  assert.doesNotMatch(rows, /Instagram|Meta ads/);
});

test('the page is three tabs at paths of their own, with a tab bar that marks the one shown', async () => {
  const { get } = await server();
  for (const [path, label] of [
    ['/', 'Home'],
    ['/waitlist', 'Waitlist'],
    ['/account', 'Account'],
  ]) {
    const html = await (await get(path!, session('ada-token'))).text();
    const nav = html.match(/<nav aria-label="Account".*?<\/nav>/)?.[0] ?? '';
    assert.deepEqual(
      [...nav.matchAll(/<a href="([^"]+)"/g)].map((m) => m[1]),
      ['/', '/waitlist', '/account'],
      path,
    );
    assert.match(nav, new RegExp(`aria-current="page"[^>]*>${label}<`), path);
    assert.equal((html.match(/aria-current="page"/g) ?? []).length, 1, path);
  }
  assert.doesNotMatch(
    await (await get('/', session('new-token'))).text(),
    /<nav aria-label="Account"/,
    'no tabs before there is a brand',
  );
});

test('without a valid session, the page and the export send the person to sign in', async () => {
  const { get } = await server();
  for (const cookie of [undefined, session('forged'), session('other-audience')]) {
    for (const path of ['/', '/waitlist', '/account', '/export']) {
      const response = await get(path, cookie);
      assert.equal(response.status, 302, `${path} ${cookie}`);
      assert.equal(response.headers.get('location'), '/signin');
    }
  }
});

test('a person who is not a user of the customer is refused, and one nobody activated is told so, with the way to the waitlist', async () => {
  const { get, acme } = await server({ cmokit: 'acme' });
  assert.equal((await get('/', session('bob-token'))).status, 403);
  assert.equal((await get('/export', session('bob-token'))).status, 403);
  const empty = await get('/', session('new-token'));
  assert.equal(empty.status, 200);
  const before = await empty.text();
  assert.match(before, /<h1[^>]*>You&#x27;re not activated yet<\/h1>/);
  assert.doesNotMatch(before, />Join the waitlist</, 'no link while CMOKit lists no site');
  await acme.waitlistSetSites(['https://cmokit.example']);
  assert.match(
    await (await get('/', session('new-token'))).text(),
    /<a href="https:\/\/cmokit\.example"[^>]*>Join the waitlist<\/a>/,
  );
  assert.equal((await get('/export', session('new-token'))).status, 404);
});

test('Home leads a new brand through setup, marking each step done from what the server holds', async () => {
  const { get, post, acme } = await server({ brands: true });
  const step = async () => await (await get('/', session('ada-token'))).text();

  // An unnamed brand is named first, on Home, and naming it returns there.
  let html = await step();
  assert.match(words(html), /Setup: step 2 of 7/);
  assert.match(
    html,
    /<form[^>]* action="\/brands\/name" method="post"><input type="hidden" name="shown" value="acme"\/><input type="hidden" name="from" value="home"\/>/,
  );
  assert.match(
    words(html),
    /1\. Sign in Done 2\. Name your brand Next 3\. Add CMOKit to Claude Desktop Later/,
  );
  const named = await post(
    '/brands/name',
    { name: 'Acme Breakfasts', from: 'home' },
    session('ada-token'),
  );
  assert.equal(named.status, 303);
  assert.equal(named.headers.get('location'), '/?brand=named');
  assert.equal(
    (await post('/brands/name', { name: '!', from: 'home' }, session('ada-token'))).headers.get(
      'location',
    ),
    '/?brand=invalid',
  );

  // Then Claude Desktop, with the steps to email to oneself, until the person's Claude connects.
  html = await step();
  assert.match(words(html), /Setup: step 3 of 7/);
  assert.match(html, /Finish setup on a computer/);
  assert.match(html, /href="mailto:ada%40example\.com\?subject=Set%20up%20CMOKit/);
  assert.match(words(html), /3\. Add CMOKit to Claude Desktop Next 4\. Sign in from Claude Next/);
  // The address Claude connects to is on the page to copy, and in the emailed steps.
  assert.match(html, /<code[^>]*>https:\/\/mcp\.example<\/code>/);
  assert.match(html, />Copy the address</);
  assert.match(words(html), /pick Acme Breakfasts at "Which brand\?"/);
  assert.match(html, /address%20in%20Claude%3A%20https%3A%2F%2Fmcp\.example%0A/);
  await acme.claudeSeen('ada');

  // The brand context is already approved, so measuring the page is next, done once a visit is counted.
  html = await step();
  assert.match(words(html), /Setup: step 6 of 7 Measure your page/);
  assert.match(html, /<a href="\/waitlist"[^>]*>Go to the Waitlist tab<\/a>/);
  await acme.funnelVisit('https://brand.example/', {});

  // Then the first Reel, and setup ends once one is planned.
  html = await step();
  assert.match(words(html), /Setup: step 7 of 7 Plan your first Reel/);
  await acme.pieceSave('ada', {
    signal: 'planned',
    week: '2026-W47',
    offer: 'supper',
    format: 'teaser',
    kind: 'reel',
    destination: 'https://luma.com/supper-nov',
  });
  html = await step();
  assert.doesNotMatch(html, /Setup: step/);
  assert.doesNotMatch(html, /<form/, 'a set-up Home changes nothing');
});

test('the export downloads everything held for the customer', async () => {
  const { get } = await server();
  const response = await get('/export', session('ada-token'));
  assert.equal(response.status, 200);
  assert.match(
    response.headers.get('content-disposition')!,
    /attachment; filename="cmokit-export\.json"/,
  );
  assert.match(await response.text(), /A weekly supper for makers\./);
});

test('signing out clears the session, and other paths at the account origin fall through to the content server', async () => {
  const { handle, get } = await server();
  const out = await handle(
    new Request(`${APP}/signout`, { method: 'POST', headers: { cookie: session('ada-token') } }),
  );
  assert.ok(
    out.headers
      .getSetCookie()
      .some((c) => c.startsWith('__Host-cmokit-session=;') && /Max-Age=0/.test(c)),
  );
  assert.equal((await get('/.well-known/oauth-protected-resource/mcp')).status, 200);
  // At the MCP origin the account paths are not served.
  assert.notEqual((await handle(new Request(`${ORIGIN}/client.json`))).status, 200);
});

test("any user of a brand adds another, from the account page's own form only", async () => {
  const { get, post, added } = await server({ brands: true });
  const page = await (await get('/account', session('ada-token'))).text();
  assert.match(page, /<form[^>]* action="\/brands" method="post">/);
  // Under no-referrer, Safari sends the form's Origin as "null" and every change would be refused.
  assert.match(page, /<meta name="referrer" content="same-origin">/);
  const made = await post('/brands', { name: 'CFO Kit' }, session('ada-token'));
  assert.equal(made.status, 303);
  assert.equal(
    made.headers.get('location'),
    '/?brand=added',
    'the page shows the new brand at once',
  );
  assert.ok(
    made.headers.getSetCookie().some((c) => c.startsWith('__Host-cmokit-brand=cfo-kit-0a1b2c;')),
  );
  assert.deepEqual(added, [['ada', 'CFO Kit']]);
  assert.match(
    await (await get('/account?brand=added', session('ada-token'))).text(),
    /Your new brand is ready/,
  );
  const refused = await post(
    '/brands',
    { name: 'CFO Kit' },
    session('ada-token'),
    'https://evil.example',
  );
  assert.equal(refused.status, 403);
  assert.match(
    refused.headers.get('content-type') ?? '',
    /^text\/plain/,
    'a refusal is shown, not offered as a download',
  );
  assert.match(await refused.text(), /account page/);
  assert.equal(
    (await post('/brands', { name: '<script>' }, session('ada-token'))).headers.get('location'),
    '/account?brand=invalid',
  );
  assert.equal(
    (await post('/brands', { name: 'CFO Kit' }, session('bob-token'))).status,
    403,
    'not a user of this brand',
  );
  assert.equal(
    (await post('/brands', { name: 'CFO Kit' }, session('new-token'))).status,
    404,
    'no brand yet, so nothing to add from',
  );
  assert.equal(added.length, 1);
});

test("a brand's users list its sites, get the form to paste, and activate people from its ranked waitlist", async () => {
  const { get, post, handle, acme } = await server();
  let html = await (await get('/waitlist', session('ada-token'))).text();
  assert.match(html, /<h1[^>]*>Waitlist<\/h1>/);
  assert.match(words(html), /Add your site's address first/);
  assert.doesNotMatch(
    html,
    /lets them sign in and use CMOKit/,
    "only CMOKit's own brand grants CMOKit",
  );

  const saved = await post(
    '/waitlist/sites',
    { sites: 'brand.example\nhttps://www.brand.example' },
    session('ada-token'),
  );
  assert.equal(saved.headers.get('location'), '/waitlist?sites=saved');
  assert.deepEqual(await acme.waitlistSites(), [
    'https://brand.example',
    'https://www.brand.example',
  ]);
  assert.equal(
    (
      await post('/waitlist/sites', { sites: 'http://brand.example' }, session('ada-token'))
    ).headers.get('location'),
    '/waitlist?sites=invalid',
  );
  assert.equal(
    (
      await post(
        '/waitlist/sites',
        { sites: 'evil.example' },
        session('ada-token'),
        'https://evil.example',
      )
    ).status,
    403,
  );

  const joined = await handle(
    new Request(`${APP}/join/acme`, {
      method: 'POST',
      body: new URLSearchParams({
        email: 'cy@example.com',
        page: 'https://brand.example/?utm_content=reel-1',
      }),
      headers: { origin: 'https://brand.example', accept: 'application/json' },
    }),
  );
  assert.equal(joined.status, 200);
  html = await (await get('/waitlist', session('ada-token'))).text();
  assert.match(
    html,
    /action=&quot;https:\/\/app\.example\/join\/acme&quot;/,
    "the snippet names this brand's join address",
  );
  assert.match(html, />Copy the form</, 'the form comes with a button that copies it');
  const row = html.match(/<ul aria-label="Waitlist".*?<\/ul>/)?.[0] ?? '';
  assert.match(
    words(row),
    /^cy@example\.com joined \d{4}-\d{2}-\d{2}, 0 referrals, came from utm_content=reel-1 Activate$/,
  );
  assert.match(
    row,
    /<form action="\/waitlist\/activate" method="post"><input type="hidden" name="shown" value="acme"\/><input type="hidden" name="email" value="cy@example\.com"\/>/,
  );

  const done = await post('/waitlist/activate', { email: 'cy@example.com' }, session('ada-token'));
  assert.equal(done.status, 303);
  assert.equal(done.headers.get('location'), '/waitlist?activated=done');
  assert.ok((await acme.waitlistList())[0]!.activated);
  assert.match(
    await (await get('/waitlist?activated=done', session('ada-token'))).text(),
    /CMOKit sends no email yet/,
  );
  assert.equal(
    (
      await post('/waitlist/activate', { email: 'zed@example.com' }, session('ada-token'))
    ).headers.get('location'),
    '/waitlist?activated=missing',
  );
  assert.equal(
    (await post('/waitlist/activate', { email: 'cy@example.com' }, session('bob-token'))).status,
    403,
    'not a user of this brand',
  );

  await handle(
    new Request(`${APP}/join/acme`, {
      method: 'POST',
      body: new URLSearchParams({ email: 'di@example.com' }),
      headers: { origin: 'https://brand.example', accept: 'application/json' },
    }),
  );
  await acme.waitlistDecline('di@example.com');
  assert.match(
    words(await (await get('/waitlist', session('ada-token'))).text()),
    /di@example\.com joined \d{4}-\d{2}-\d{2}, 0 referrals Declined \d{4}-\d{2}-\d{2}/,
  );
  assert.equal(
    (
      await post('/waitlist/activate', { email: 'di@example.com' }, session('ada-token'))
    ).headers.get('location'),
    '/waitlist?activated=declined',
  );
  assert.equal(
    (await acme.waitlistList()).find((p) => p.email === 'di@example.com')!.activated,
    null,
  );
});

test("on CMOKit's own brand, the page says activating someone lets them use CMOKit", async () => {
  const { get } = await server({ cmokit: 'acme' });
  assert.match(
    await (await get('/waitlist', session('ada-token'))).text(),
    /Activating someone here lets them sign in and use CMOKit/,
  );
});

test('the account page lists every brand of the person by name, and a sign-in that chose none signs in again to choose', async () => {
  const { get, post, renamed } = await server({
    brands: true,
    brandsOf: { ada: ['acme', 'cfo-kit-0a1b2c'], new: ['acme', 'cfo-kit-0a1b2c'] },
  });
  const page = await (await get('/account?brand=added', session('ada-token'))).text();
  assert.match(
    words(page),
    /Brand: Unnamed brand\./,
    'a brand never named, such as the first one made at activation',
  );
  assert.match(words(page), /Unnamed brand \(shown on this page\) CFO Kit Switch/);
  assert.match(page, /<form[^>]* action="\/brands\/switch" method="post">/);
  assert.match(page, /now shows it/);
  // Naming the brand the page shows.
  assert.match(page, /<form[^>]* action="\/brands\/name" method="post">/);
  const named = await post('/brands/name', { name: 'CMOKit' }, session('ada-token'));
  assert.equal(named.headers.get('location'), '/account?brand=renamed');
  assert.deepEqual(renamed, [['ada', 'acme', 'CMOKit']]);
  assert.match(
    words(await (await get('/account?brand=renamed', session('ada-token'))).text()),
    /Brand: CMOKit\./,
  );
  assert.equal(
    (await post('/brands/name', { name: '<b>' }, session('ada-token'))).headers.get('location'),
    '/account?brand=invalid',
  );
  assert.equal(
    (await post('/brands/name', { name: 'CMOKit' }, session('ada-token'), 'https://evil.example'))
      .status,
    403,
  );
  assert.equal(renamed.length, 1);
  // A session from before the second brand names no brand: the page asks again rather than refusing.
  const again = await get('/', session('new-token'));
  assert.equal(again.status, 303);
  assert.equal(again.headers.get('location'), '/signin');
});

test("the account page's script is served from its own origin, cached for good at its versioned address", async () => {
  const { get } = await server();
  const versioned = await get(portalScript(portal));
  assert.equal(versioned.status, 200);
  assert.equal(versioned.headers.get('content-type'), 'text/javascript; charset=utf-8');
  assert.equal(versioned.headers.get('cache-control'), 'public, max-age=31536000, immutable');
  assert.equal(await versioned.text(), portal.script);
  assert.equal(
    (await get('/portal.js?v=old')).headers.get('cache-control'),
    'no-cache',
    'an older address is not cached for good',
  );
});

test('a person deletes their account only with the word typed, from the account page, and is signed out', async () => {
  const { get, post, deleted } = await server({ deletable: true });
  assert.match(
    words(await (await get('/account', session('ada-token'))).text()),
    /Delete your account/,
  );
  assert.match(
    words(await (await get('/', session('new-token'))).text()),
    /Delete your account/,
    'offered before there is a brand too',
  );

  const unconfirmed = await post(
    '/account/delete',
    { confirm: 'yes', from: 'account' },
    session('ada-token'),
  );
  assert.equal(unconfirmed.headers.get('location'), '/account?delete=unconfirmed');
  assert.match(
    words(await (await get('/account?delete=unconfirmed', session('ada-token'))).text()),
    /Nothing was deleted\. Type delete in the box to confirm\./,
  );
  assert.equal(
    (
      await post(
        '/account/delete',
        { confirm: 'delete' },
        session('ada-token'),
        'https://evil.example',
      )
    ).status,
    403,
  );
  assert.equal(
    (await post('/account/delete', { confirm: 'delete' }, session('forged'))).headers.get(
      'location',
    ),
    '/signin',
    'no session, no delete',
  );
  assert.deepEqual(deleted, []);

  const done = await post(
    '/account/delete',
    { confirm: ' Delete ', from: 'account' },
    session('ada-token'),
  );
  assert.equal(done.status, 200);
  assert.match(words(await done.text()), /Your account is deleted/);
  assert.match(done.headers.getSetCookie().join('\n'), /__Host-cmokit-session=;.*Max-Age=0/);
  assert.deepEqual(deleted, ['ada']);
});

test("the account that runs CMOKit's own waitlist is offered no delete, and is refused one", async () => {
  const { get, post, deleted } = await server({ deletable: true, cmokit: 'acme' });
  assert.doesNotMatch(
    words(await (await get('/account', session('ada-token'))).text()),
    /Delete your account/,
  );
  const refused = await post(
    '/account/delete',
    { confirm: 'delete', from: 'account' },
    session('ada-token'),
  );
  assert.equal(refused.headers.get('location'), '/account?delete=refused');
  assert.deepEqual(deleted, []);
});

test('there is no delete where the account page is not given one', async () => {
  const { get, post } = await server();
  assert.doesNotMatch(
    words(await (await get('/account', session('ada-token'))).text()),
    /Delete your account/,
  );
  assert.equal(
    (await post('/account/delete', { confirm: 'delete' }, session('ada-token'))).status,
    404,
  );
});

/** The cookie a response sets, as a browser sends it back. */
const sent = (response: Response, name: string) =>
  response.headers
    .getSetCookie()
    .find((c) => c.startsWith(`${name}=`))!
    .split(';')[0]!;

test('Account lists the ways in to this account, and adding one goes to the sign-in, with the link that names this person kept in this browser alone', async () => {
  const { get, post, links } = await server({ ways: true });
  const account = words(await (await get('/account', session('ada-token'))).text());
  assert.match(
    account,
    /Email addresses Each address signs you in to this account\. Your primary address is the one people on your brands see\. ada@example\.com Primary ada@work\.example Make primary Remove Add an email address Ways in Each of these signs you in to this same account\. GitHub Instagram \(@ada\.makes\) Add a way in/,
  );
  assert.doesNotMatch(account, /Add a second way in/, 'she has four');

  assert.equal((await post('/ways', {}, session('ada-token'), 'https://evil.example')).status, 403);
  assert.equal(
    (await post('/ways', {}, session('forged'))).headers.get('location'),
    '/signin',
    'no session, no link',
  );
  assert.deepEqual(links, []);

  const away = await post('/ways', {}, session('ada-token'));
  assert.equal(away.status, 302);
  const authorize = new URL(away.headers.get('location')!);
  assert.equal(`${authorize.origin}${authorize.pathname}`, `${ISSUER}/oauth2/authorize`);
  assert.equal(authorize.searchParams.get('add_way'), '1');
  assert.ok(
    !authorize.search.includes('link-for-ada'),
    "the sign-in's address carries no link, so it cannot be sent to someone else",
  );
  assert.equal(authorize.searchParams.get('code_challenge_method'), 'S256');
  assert.match(
    away.headers.getSetCookie().find((c) => c.startsWith('__Host-cmokit-addway='))!,
    /^__Host-cmokit-addway=1\.link-for-ada; .*HttpOnly/,
  );
  assert.match(sent(away, '__Host-cmokit-signin'), /^__Host-cmokit-signin=/);
  assert.deepEqual(links, ['ada']);
});

test('Account adds an email address through the sign-in, makes one primary and removes one, and asks a person with one way in for a second', async () => {
  const { get, post, addressChanges, acme } = await server({ ways: true });
  await acme.addUser('bob');
  const away = await post('/ways', { kind: 'email' }, session('ada-token'));
  const authorize = new URL(away.headers.get('location')!);
  assert.equal(authorize.searchParams.get('add_way'), '1');
  assert.equal(authorize.searchParams.get('add_email'), '1');
  const plain = new URL((await post('/ways', {}, session('ada-token'))).headers.get('location')!);
  assert.equal(plain.searchParams.get('add_email'), null, 'a way in is any way');

  const primary = await post(
    '/emails/primary',
    { address: 'ada@work.example' },
    session('ada-token'),
  );
  assert.equal(primary.headers.get('location'), '/account');
  const removed = await post(
    '/emails/remove',
    { address: 'ada@work.example' },
    session('ada-token'),
  );
  assert.equal(removed.headers.get('location'), '/account');
  assert.equal(
    (await post('/emails/remove', { address: 'x' }, session('ada-token'), 'https://evil.example'))
      .status,
    403,
  );
  assert.deepEqual(addressChanges, ['primary ada ada@work.example', 'remove ada ada@work.example']);

  // Bob signs in with Instagram alone.
  assert.match(
    words(await (await get('/account', session('bob-token'))).text()),
    /Email addresses You don't need an email address\. Add one to sign in with a code\. Add an email address Ways in Each of these signs you in to this same account\. Instagram Add a second way in, so you can still sign in if you can't use Instagram\. Add a way in/,
  );
});

test('without the issuer to change them, addresses are listed with no way to change them', async () => {
  const { get, post } = await server({});
  assert.equal((await post('/emails/primary', { address: 'a' }, session('ada-token'))).status, 404);
  assert.doesNotMatch(
    words(await (await get('/account', session('ada-token'))).text()),
    /Make primary/,
  );
});

test('the sign-in that adds a way in finishes only in the browser that asked, and goes where joining leads', async () => {
  const { get, post, ways, exchanged } = await server({ ways: true });
  const start = async () => {
    const away = await post('/ways', {}, session('ada-token'));
    const state = new URL(away.headers.get('location')!).searchParams.get('state')!;
    return {
      state,
      cookies: `${session('ada-token')}; ${sent(away, '__Host-cmokit-signin')}; ${sent(away, '__Host-cmokit-addway')}`,
    };
  };

  // A browser that holds no link, as when the sign-in's address was opened by someone else, joins nothing.
  const asked = await start();
  const elsewhere = await get(
    `/callback?state=${asked.state}&way=way-new`,
    `${session('bea-token')}; ${asked.cookies.split('; ')[1]}`,
  );
  assert.equal(elsewhere.headers.get('location'), '/signin');
  const strange = await get(`/callback?state=other&way=way-new`, asked.cookies);
  assert.equal(
    strange.headers.get('location'),
    '/signin',
    'nor does a state this browser did not start',
  );
  assert.deepEqual(ways, []);

  // The browser that asked: the new way in joins, the cookies end, and the person goes back to their account.
  const joined = await get(`/callback?state=${asked.state}&way=way-new`, asked.cookies);
  assert.equal(joined.headers.get('location'), '/');
  assert.deepEqual(ways, [['1.link-for-ada', 'way-new']]);
  assert.match(sent(joined, '__Host-cmokit-addway'), /^__Host-cmokit-addway=$/);
  assert.equal(exchanged.length, 0, 'adding a way in trades no code');

  // A sign-in that reaches the account its person already uses goes on as it: the account page signs in again.
  const known = await start();
  const goOn = await get(`/callback?state=${known.state}&way=way-known`, known.cookies);
  const authorize = new URL(goOn.headers.get('location')!);
  assert.equal(`${authorize.origin}${authorize.pathname}`, `${ISSUER}/oauth2/authorize`);
  assert.equal(authorize.searchParams.get('add_way'), null);
  assert.notEqual(authorize.searchParams.get('state'), known.state);

  // A sign-in that is not joined says why, in the sign-in's words, with the way back to the account.
  const other = await start();
  const refused = await get(`/callback?state=${other.state}&way=way-taken`, other.cookies);
  assert.equal(refused.status, 409);
  assert.match(
    words(await refused.text()),
    /This sign-in can't go on That sign-in already reaches another CMOKit account that has brands, so the two were not joined\. Account/,
  );
});

test('a new sign-in nobody activated can join the account its person already uses, the same way', async () => {
  const { get, post, links } = await server({ ways: true, cmokit: 'acme' });
  const page = await (await get('/', session('new-token'))).text();
  assert.match(page, /<h1[^>]*>You&#x27;re not activated yet<\/h1>/);
  assert.match(page, /action="\/ways"/);
  assert.match(
    words(page),
    /Already use CMOKit with another way in\? Sign in with it, and this sign-in joins that account\. I already use CMOKit/,
  );
  const away = await post('/ways', {}, session('new-token'));
  assert.equal(new URL(away.headers.get('location')!).searchParams.get('add_way'), '1');
  assert.equal(sent(away, '__Host-cmokit-addway'), '__Host-cmokit-addway=1.link-for-new');
  assert.deepEqual(links, ['new']);
});

test('there are no ways in to add where the account page is not given them', async () => {
  const { get, post } = await server();
  assert.doesNotMatch(words(await (await get('/account', session('ada-token'))).text()), /Ways in/);
  assert.equal((await post('/ways', {}, session('ada-token'))).status, 404);
});

test('a brand the issuer lists for a person is not switched to while its own records do not name them a user', async () => {
  const { get, post } = await server({
    brands: true,
    brandsOf: { ada: ['acme', 'cfo-kit-0a1b2c'], new: ['acme', 'cfo-kit-0a1b2c'], bob: ['acme'] },
  });
  await (await get('/', session('ada-token'))).text();
  const switched = await post('/brands/switch', { brand: 'cfo-kit-0a1b2c' }, session('ada-token'));
  assert.equal(
    switched.status,
    303,
    "a user of the brand in the issuer's list but not in its records is refused below",
  );
  assert.equal(
    switched.headers.get('location'),
    '/account?brand=unknown',
    "ada is not yet among the new brand's users",
  );
});

test('a change acts on the brand its page showed, though another tab switched brands since', async () => {
  const { handle, post, other, renamed } = await server({
    brands: true,
    brandsOf: { ada: ['acme', 'cfo-kit-0a1b2c'] },
  });
  await other.addUser('ada');
  // The first tab showed acme; a second tab has switched the cookie to CFO Kit since.
  const tabs = `${session('ada-token')}; __Host-cmokit-brand=cfo-kit-0a1b2c`;
  const named = await post('/brands/name', { shown: 'acme', name: 'Acme Two' }, tabs);
  assert.equal(named.headers.get('location'), '/account?brand=renamed');
  assert.deepEqual(renamed, [['ada', 'acme', 'Acme Two']], 'acme, the brand the page showed');
  const refused = await post('/brands/name', { shown: 'someone-else', name: 'Nope' }, tabs);
  assert.equal(refused.headers.get('location'), '/account?brand=unknown');
  const unnamed = await handle(
    new Request(`${APP}/brands/name`, {
      method: 'POST',
      body: new URLSearchParams({ name: 'Nope' }),
      headers: { cookie: tabs, origin: APP, 'content-type': 'application/x-www-form-urlencoded' },
    }),
  );
  assert.equal(unnamed.headers.get('location'), '/account?brand=unknown');
  assert.equal(renamed.length, 1, 'a form naming no brand of theirs changes nothing');
});

test("every change made on a brand's page is refused when its form names a brand not the person's", async () => {
  const { post } = await server({ brands: true });
  for (const path of [
    '/brands/invite',
    '/brands/invite/cancel',
    '/brands/remove',
    '/brands/name',
    '/waitlist/activate',
    '/waitlist/sites',
    '/events/connect',
    '/events/disconnect',
    '/instagram/connect',
    '/instagram/count',
    '/instagram/disconnect',
    '/meta/connect',
    '/meta/disconnect',
  ]) {
    const refused = await post(path, { shown: 'someone-else' }, session('ada-token'));
    assert.equal(refused.headers.get('location'), '/account?brand=unknown', path);
  }
});

test("the brand switched to is shown from then on, while it stays the person's", async () => {
  const { get, post, other } = await server({
    brands: true,
    brandsOf: { ada: ['acme', 'cfo-kit-0a1b2c'], new: ['acme', 'cfo-kit-0a1b2c'] },
  });
  await other.addUser('ada');
  await other.addUser('new');
  const switched = await post('/brands/switch', { brand: 'cfo-kit-0a1b2c' }, session('ada-token'));
  assert.equal(switched.headers.get('location'), '/?brand=switched');
  const brand = switched.headers.getSetCookie().find((c) => c.startsWith('__Host-cmokit-brand='))!;
  assert.match(brand, /^__Host-cmokit-brand=cfo-kit-0a1b2c;.*HttpOnly/);
  const shown = words(
    await (
      await get(
        '/account?brand=switched',
        `${session('ada-token')}; __Host-cmokit-brand=cfo-kit-0a1b2c`,
      )
    ).text(),
  );
  assert.match(shown, /Brand: CFO Kit\./);
  assert.match(shown, /This page now shows this brand/);
  // A sign-in that named no brand, as from before the second brand, needs no new sign-in once one is chosen here.
  assert.equal(
    (await post('/brands/switch', { brand: 'cfo-kit-0a1b2c' }, session('new-token'))).headers.get(
      'location',
    ),
    '/?brand=switched',
  );
  assert.equal(
    (await get('/', `${session('new-token')}; __Host-cmokit-brand=cfo-kit-0a1b2c`)).status,
    200,
  );
  // A brand that is not theirs is never shown, whatever the cookie says.
  assert.equal(
    (await post('/brands/switch', { brand: 'someone-else' }, session('ada-token'))).headers.get(
      'location',
    ),
    '/account?brand=unknown',
  );
  assert.match(
    words(
      await (
        await get('/account', `${session('ada-token')}; __Host-cmokit-brand=someone-else`)
      ).text(),
    ),
    /Brand: Unnamed brand\./,
  );
  assert.equal(
    (
      await post(
        '/brands/switch',
        { brand: 'cfo-kit-0a1b2c' },
        session('ada-token'),
        'https://evil.example',
      )
    ).status,
    403,
  );
});

test("a brand's user invites someone by a one-time link, and the invitee joins it with their own account after signing in", async () => {
  const { get, post, joined, acme, handle } = await server({
    brands: true,
    brandsOf: { ada: ['acme'], bob: [] },
  });
  const page = await (await get('/account', session('ada-token'))).text();
  assert.match(page, /<form[^>]* action="\/brands\/invite" method="post">/);
  const made = await post('/brands/invite', {}, session('ada-token'));
  assert.equal(made.status, 200);
  const shown = await made.text();
  assert.match(shown, /CMOKit sends no email yet/);
  // The link shows whole in a block with a button that copies it, and the page has no tab bar.
  assert.match(shown, /<code[^>]*>https:\/\/app\.example\/invite\?/);
  assert.match(shown, />Copy link</);
  assert.doesNotMatch(shown, /aria-label="Account"/);
  const link = new URL(
    shown!
      .match(/<code[^>]*>(https:\/\/app\.example\/invite\?[^<]+)<\/code>/)![1]!
      .replace(/&amp;/g, '&'),
  );
  assert.equal(link.searchParams.get('b'), 'acme');
  assert.equal(
    (await post('/brands/invite', {}, session('ada-token'), 'https://evil.example')).status,
    403,
  );

  // The invitee opens the link before signing in: it is kept while they sign in, then shown.
  const opened = await get(`${link.pathname}${link.search}`);
  assert.equal(opened.headers.get('location'), '/invite');
  const kept = opened.headers.get('set-cookie')!.split(';')[0];
  assert.equal(kept, `__Host-cmokit-invite=acme.${link.searchParams.get('t')}`);
  assert.equal(
    (await get('/invite', kept)).headers.get('location'),
    '/signin',
    'signing in comes first',
  );
  // Before joining, Bob's own Claude cannot use the brand.
  const mcp = (token: string, method: string, params: object = {}) =>
    handle(
      new Request(`${ORIGIN}/mcp`, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${token}`,
          'content-type': 'application/json',
          accept: 'application/json, text/event-stream',
        },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
      }),
    );
  assert.equal((await mcp('bob-token', 'tools/list')).status, 403);

  const asked = await get('/invite', `${session('bob-token')}; ${kept}`);
  assert.equal(asked.status, 200);
  assert.match(words(await asked.text()), /Join this brand on CMOKit\?/);
  assert.equal(await acme.isUser('bob'), false, 'opening the link changes nothing');

  assert.equal(
    (await post('/invite', {}, `${session('bob-token')}; ${kept}`, 'https://evil.example')).status,
    403,
  );
  const accepted = await post('/invite', {}, `${session('bob-token')}; ${kept}`);
  assert.equal(accepted.status, 303);
  assert.equal(accepted.headers.get('location'), '/?invite=joined');
  assert.ok(accepted.headers.getSetCookie().some((c) => c.startsWith('__Host-cmokit-brand=acme;')));
  assert.ok(accepted.headers.getSetCookie().some((c) => c.startsWith('__Host-cmokit-invite=;')));
  assert.equal(await acme.isUser('bob'), true);
  assert.deepEqual(joined, [['bob', 'acme', null]]);

  // Once joined, Bob uses the brand from his own Claude: it reads Ada's brand, and his proposal waits on it (HST-21).
  const listed = (await (await mcp('bob-token', 'tools/list')).json()) as {
    result: { tools: { name: string }[] };
  };
  assert.ok(listed.result.tools.some((t) => t.name === 'brand_read'));
  const read = (await (
    await mcp('bob-token', 'tools/call', { name: 'brand_read', arguments: {} })
  ).json()) as { result: { isError?: boolean; structuredContent?: { version?: number } } };
  assert.notEqual(read.result.isError, true, JSON.stringify(read));
  const proposed = (await (
    await mcp('bob-token', 'tools/call', {
      name: 'brand_change',
      arguments: {
        base_version: read.result.structuredContent?.version ?? 0,
        reason: 'Bob tightens the voice.',
        signals: [],
        sections: { voice: 'Warm and plain.' },
      },
    })
  ).json()) as { result: { isError?: boolean } };
  assert.notEqual(proposed.result.isError, true, JSON.stringify(proposed));

  // The link works once.
  assert.equal((await post('/invite', {}, `${session('ada-token')}; ${kept}`)).status, 410);
  assert.equal((await get('/invite', `${session('ada-token')}; ${kept}`)).status, 410);
});

test("the account page lists a brand's people and pending invites, and any user removes another or cancels an invite", async () => {
  const { get, post, dropped, acme } = await server({
    brands: true,
    brandsOf: { ada: ['acme'], bob: ['acme'] },
  });
  await acme.addUser('bob');
  await post('/brands/invite', {}, session('ada-token'));
  const page = words(await (await get('/account', session('ada-token'))).text());
  assert.match(
    page,
    /People on Unnamed brand ada@example\.com \(you\) Someone with no email or Instagram on file Remove Invites not yet accepted: Made by ada@example\.com, works until \d{4}-\d{2}-\d{2} Cancel/,
  );

  const [pending] = await acme.invites();
  assert.equal(
    (
      await post(
        '/brands/invite/cancel',
        { invite: pending!.id },
        session('ada-token'),
        'https://evil.example',
      )
    ).status,
    403,
  );
  assert.equal(
    (
      await post('/brands/invite/cancel', { invite: pending!.id }, session('bob-token'))
    ).headers.get('location'),
    '/account?invite=cancelled',
  );
  assert.equal(
    (
      await post('/brands/invite/cancel', { invite: pending!.id }, session('ada-token'))
    ).headers.get('location'),
    '/account?invite=gone',
  );
  assert.deepEqual(await acme.invites(), []);

  assert.equal(
    (await post('/brands/remove', { person: 'ada' }, session('ada-token'))).headers.get('location'),
    '/account?people=refused',
  );
  assert.equal(
    (await post('/brands/remove', { person: 'bob' }, session('ada-token'), 'https://evil.example'))
      .status,
    403,
  );
  const removed = await post('/brands/remove', { person: 'bob' }, session('ada-token'));
  assert.equal(removed.headers.get('location'), '/account?people=removed');
  assert.equal(await acme.isUser('bob'), false);
  assert.deepEqual(dropped, [['bob', 'acme']]);
  const after = await get('/account', session('bob-token'));
  assert.equal(after.status, 200, 'the removed person still opens their own account page');
  assert.doesNotMatch(
    words(await after.text()),
    /People on Unnamed brand/,
    'it no longer shows the brand they were removed from',
  );
});

test('a person removed from the brand their sign-in names opens the account page on their other brand', async () => {
  const { get, post, acme, other } = await server({
    brands: true,
    brandsOf: { ada: ['acme'], bob: ['acme', 'cfo-kit-0a1b2c'] },
  });
  await acme.addUser('bob');
  await other.addUser('bob');
  const brand = '__Host-cmokit-brand=acme';
  await post('/brands/remove', { person: 'bob' }, session('ada-token'));
  for (const cookie of [session('bob-token'), `${session('bob-token')}; ${brand}`]) {
    const page = await get('/account', cookie);
    assert.equal(page.status, 200);
    assert.match(words(await page.text()), /People on CFO Kit/);
  }
});

test('the callback goes back to an invite the person opened before signing in', async () => {
  const { get } = await server();
  const start = await get('/signin');
  const state = new URL(start.headers.get('location')!).searchParams.get('state');
  const signin = start.headers.get('set-cookie')!.split(';')[0];
  const back = await get(
    `/callback?code=good-code&state=${state}`,
    `${signin}; __Host-cmokit-invite=acme.${'a'.repeat(32)}`,
  );
  assert.equal(back.headers.get('location'), '/invite');
});

test('a malformed invite link is never kept, and an invite page without one says it expired', async () => {
  const { get } = await server({ brands: true });
  const opened = await get('/invite?b=acme&t=short');
  assert.match(opened.headers.get('set-cookie')!, /^__Host-cmokit-invite=;/);
  assert.equal((await get('/invite', session('ada-token'))).status, 410);
});

test('a session whose access token expired is renewed with its refresh token, without signing in again', async () => {
  const { get, exchanged } = await server();
  const done = await get('/callback?code=good-code&state=s', '__Host-cmokit-signin=s.v');
  const renew = done.headers
    .getSetCookie()
    .find((c) => c.startsWith('__Host-cmokit-renew=ada-renew;'))!;
  assert.match(renew, /HttpOnly/);
  assert.match(renew, /Max-Age=2592000/);

  // The access token's cookie is gone; the refresh token renews it and the page is shown.
  exchanged.length = 0;
  const page = await get('/', '__Host-cmokit-renew=ada-renew');
  assert.equal(page.status, 200);
  assert.equal(exchanged[0]!.get('grant_type'), 'refresh_token');
  assert.equal(exchanged[0]!.get('client_id'), `${APP}/client.json`);
  assert.equal(exchanged[0]!.get('resource'), ORIGIN);
  const cookies = page.headers.getSetCookie();
  assert.ok(
    cookies.some((c) => c.startsWith('__Host-cmokit-session=ada-token;')),
    'a new access token is kept',
  );
  assert.ok(
    cookies.some((c) => c.startsWith('__Host-cmokit-renew=ada-renew-2;')),
    'and the rotated refresh token',
  );

  // A live access token needs no renewal.
  exchanged.length = 0;
  await get('/', `${session('ada-token')}; __Host-cmokit-renew=ada-renew-2`);
  assert.equal(exchanged.length, 0);

  // A refresh token the issuer refuses is forgotten, and the person signs in again.
  const refused = await get('/', '__Host-cmokit-renew=revoked');
  assert.equal(refused.headers.get('location'), '/signin');
  assert.ok(
    refused.headers.getSetCookie().some((c) => /^__Host-cmokit-renew=;.*Max-Age=0/.test(c)),
  );
});

test('signing out forgets the refresh token too', async () => {
  const { post } = await server();
  const out = await post('/signout', {}, session('ada-token'));
  assert.ok(out.headers.getSetCookie().some((c) => /^__Host-cmokit-renew=;.*Max-Age=0/.test(c)));
});

test('any user deletes a brand for everyone on it, after seeing what goes with it and typing delete', async () => {
  const { get, post, dropped, acme, other } = await server({
    brands: true,
    deleteBrands: true,
    brandsOf: { ada: ['acme', 'cfo-kit-0a1b2c'], bob: ['acme'] },
  });
  await acme.addUser('bob');
  await other.addUser('ada');
  const ada = `${session('ada-token')}; __Host-cmokit-brand=acme`;
  assert.match(
    words(await (await get('/account', ada)).text()),
    /Delete this brand Deletes Unnamed brand for everyone on it\. Delete Unnamed brand/,
  );

  // What goes with it is worked out from the brand's own connections and people.
  const connected = (await acme.status('ada', 'https://content.example')).connections.map(
    (c) => c.label,
  );
  const ask = words(await (await get('/brands/delete', ada)).text());
  assert.match(ask, / Delete Unnamed brand\? Its brand context/);
  for (const line of goesWithIt(connected, ['Someone with no email or Instagram on file']))
    assert.ok(ask.includes(line), line);
  assert.match(
    ask,
    /Your other brands and your sign-in stay\. Download its data first Continue Cancel/,
  );
  const confirm = await (await get('/brands/delete?step=confirm', ada)).text();
  assert.match(words(confirm), /This can't be undone Type delete to confirm\. Delete brand Cancel/);
  assert.match(confirm, /name="shown" value="acme"/, 'the form names the brand its page showed');

  const unconfirmed = await post('/brands/delete', { confirm: 'yes' }, ada);
  assert.equal(
    unconfirmed.headers.get('location'),
    '/brands/delete?step=confirm&delete=unconfirmed',
  );
  assert.equal(
    (await post('/brands/delete', { confirm: 'delete' }, ada, 'https://evil.example')).status,
    403,
  );
  assert.deepEqual(dropped, []);
  assert.equal(await acme.isUser('bob'), true, 'nothing was deleted yet');

  const done = await post('/brands/delete', { confirm: ' Delete ' }, ada);
  assert.equal(done.status, 200);
  assert.match(
    words(await done.text()),
    /Unnamed brand is deleted You're on CFO Kit now\. Go to CFO Kit/,
  );
  assert.match(done.headers.getSetCookie().join('\n'), /__Host-cmokit-brand=cfo-kit-0a1b2c/);
  assert.deepEqual(dropped, [
    ['bob', 'acme'],
    ['ada', 'acme'],
  ]);
  assert.deepEqual(await acme.users(), [], "the brand's records are erased");
  assert.equal((await acme.brandRead()).version, 0);
  assert.match(words(await (await get('/account', session('ada-token'))).text()), /CFO Kit/);
});

test("a person's last brand and CMOKit's own are offered no delete, and are refused one", async () => {
  const last = await server({ brands: true, deleteBrands: true, brandsOf: { ada: ['acme'] } });
  assert.doesNotMatch(
    words(await (await last.get('/account', session('ada-token'))).text()),
    /Delete this brand/,
  );
  assert.equal(
    (await last.get('/brands/delete', session('ada-token'))).headers.get('location'),
    '/account?brand=undeletable',
  );
  const refused = await last.post('/brands/delete', { confirm: 'delete' }, session('ada-token'));
  assert.equal(refused.headers.get('location'), '/account?brand=undeletable');
  assert.match(
    words(await (await last.get('/account?brand=undeletable', session('ada-token'))).text()),
    /Nothing was deleted\. This brand can't be deleted here\./,
  );
  assert.equal(await last.acme.isUser('ada'), true);

  const own = await server({
    brands: true,
    deleteBrands: true,
    cmokit: 'acme',
    brandsOf: { ada: ['acme', 'cfo-kit-0a1b2c'] },
  });
  await own.other.addUser('ada');
  const ada = `${session('ada-token')}; __Host-cmokit-brand=acme`;
  assert.doesNotMatch(words(await (await own.get('/account', ada)).text()), /Delete this brand/);
  assert.equal(
    (await own.post('/brands/delete', { confirm: 'delete' }, ada)).headers.get('location'),
    '/account?brand=undeletable',
  );
  assert.deepEqual(own.dropped, []);
});

test('there is no brand delete where the account page is not given one', async () => {
  const { get, post, other } = await server({
    brands: true,
    brandsOf: { ada: ['acme', 'cfo-kit-0a1b2c'] },
  });
  await other.addUser('ada');
  assert.doesNotMatch(
    words(await (await get('/account', session('ada-token'))).text()),
    /Delete this brand/,
  );
  assert.equal(
    (await post('/brands/delete', { confirm: 'delete' }, session('ada-token'))).status,
    404,
  );
});

test('a named brand is deleted by its name, and a page with no brand of the person offers no delete', async () => {
  const { get, post, other } = await server({
    brands: true,
    deleteBrands: true,
    brandsOf: { ada: ['acme', 'cfo-kit-0a1b2c'] },
  });
  await other.addUser('ada');
  const done = await post(
    '/brands/delete',
    { confirm: 'delete' },
    `${session('ada-token')}; __Host-cmokit-brand=cfo-kit-0a1b2c`,
  );
  assert.match(
    words(await done.text()),
    /CFO Kit is deleted You're on Unnamed brand now\. Go to Unnamed brand/,
  );
  assert.equal(
    (await get('/brands/delete', session('new-token'))).headers.get('location'),
    '/account?brand=undeletable',
  );
});
