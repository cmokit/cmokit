// Hosted CMOKit's issuer and content server, run together in the local runtime from their own
// wrangler configurations, the content server reaching the issuer over its ISSUER service binding as
// deployed (ADR-0075). Each test here crosses that binding: signing in on the account page, activation
// without a checkout, adding and naming a brand, the nightly backup and a rebuild from it, and deleting
// an account, against the real D1 database and Durable Objects. Email Sending is a stand-in Worker, and
// the internet is a stand-in that answers only the account page's own client document. The local
// runtime keeps no point-in-time history, so a restore to a point and its undo are tested on Node alone.

import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { operatorToken } from '../../packages/content/src/operator.ts';
import { started, type Answer, type Running } from './workerd.ts';

const AUTH = 'https://auth.cmokit.ai';
const APP = 'https://app.cmokit.ai';
const MCP = 'https://mcp.cmokit.ai';
// 32 bytes as base64, as the vault reads its key; made up for the tests.
const KEY = btoa('a made-up key, 32 bytes long....');
// Each test signs in as a person of its own, so none sees another's brands.
const ACTIVATED = ['ada@example.com', 'bea@example.com', 'cy@example.com', 'dee@example.com'];

let registry: string;
let mail: Running;
let issuer: Running;
let content: Running;
before(async () => {
  registry = await mkdtemp(join(tmpdir(), 'cmokit-workers-'));
  mail = await started('test/workers/mail/wrangler.jsonc', {}, { registry });
  content = await started(
    'hosted/content/wrangler.jsonc',
    { TERMS_URL: '', CREDENTIAL_KEY: KEY, ACTIVATED_EMAILS: ACTIVATED.join(' ') },
    { registry, scheduled: true },
  );
  issuer = await started(
    'hosted/issuer/wrangler.jsonc',
    { TERMS_URL: '', CREDENTIAL_KEY: KEY },
    {
      registry,
      services: { EMAIL: 'cmokit-test-mail' },
      // The issuer reads the account page's client document from the content server, as deployed.
      outbound: async (request) => {
        if (new URL(request.url).origin !== APP)
          return new Response('The Worker tests have no internet.', { status: 502 });
        const answer = await content.fetch(request.url, {
          method: request.method,
          headers: Object.fromEntries(request.headers),
        });
        return new Response(await answer.arrayBuffer(), {
          status: answer.status,
          headers: Object.fromEntries(answer.headers),
        });
      },
    },
  );
});
after(async () => {
  await Promise.all([content?.dispose(), issuer?.dispose(), mail?.dispose()]);
  await rm(registry, { recursive: true, force: true });
});

/** The newest sign-in code the stand-in was given for `to`, from its subject. */
async function codeFor(to: string): Promise<string> {
  const sent: { to: string; subject: string }[] = JSON.parse(
    await (await mail.fetch('https://mail.example/')).text(),
  );
  const message = sent.filter((m) => m.to === to).at(-1);
  assert.ok(message, `a code went to ${to}`);
  const code = message.subject.match(/^(\d{6}) is your CMOKit sign-in code$/)?.[1];
  assert.ok(code, message.subject);
  return code;
}

const unescape = (value: string) =>
  value.replace(/&#(\d+);/g, (_, c: string) => String.fromCharCode(Number(c)));
const hidden = (html: string, name: string) =>
  unescape(html.match(new RegExp(`name="${name}" value="([^"]*)"`))?.[1] ?? '');

type Go = (address: string, form?: Record<string, string>) => Promise<Answer>;

/**
 * A browser on both origins: keeps each one's cookies, posts forms from that origin, and follows
 * redirects between the account page and the issuer, saying yes when the issuer asks whether the
 * person is new. `cookie` reads one the browser holds.
 */
let networks = 0;
function browser(): { go: Go; cookie: (origin: string, name: string) => string | undefined } {
  // Each browser on a network of its own, as people are, so the issuer's hourly limits are each one's.
  const network = `203.0.113.${++networks}`;
  const jars = new Map<string, Map<string, string>>();
  const jar = (origin: string) => {
    const found = jars.get(origin) ?? new Map<string, string>();
    jars.set(origin, found);
    return found;
  };
  const go: Go = async (address, form) => {
    let url = new URL(address);
    let body = form;
    for (let hops = 0; hops < 20; hops++) {
      const cookies = jar(url.origin);
      const headers: Record<string, string> = { accept: 'text/html', 'cf-connecting-ip': network };
      if (cookies.size) headers.cookie = [...cookies].map(([k, v]) => `${k}=${v}`).join('; ');
      if (body) {
        headers['content-type'] = 'application/x-www-form-urlencoded';
        headers.origin = url.origin;
      }
      const response = await (url.origin === AUTH ? issuer : content).fetch(url.toString(), {
        method: body ? 'POST' : 'GET',
        headers,
        redirect: 'manual',
        ...(body ? { body: new URLSearchParams(body).toString() } : {}),
      });
      for (const cookie of response.headers.getSetCookie()) {
        const pair = cookie.split(';')[0] ?? '';
        const name = pair.slice(0, pair.indexOf('='));
        const value = pair.slice(pair.indexOf('=') + 1);
        if (/max-age=0/i.test(cookie) || value === '') cookies.delete(name);
        else cookies.set(name, value);
      }
      if (response.status === 200 && url.origin === AUTH) {
        const html = await response.clone().text();
        if (/action="\/new"/.test(html)) {
          url = new URL('/new', AUTH);
          body = { oauth_query: hidden(html, 'oauth_query'), answer: 'new' };
          continue;
        }
      }
      const location = response.headers.get('location');
      if (![301, 302, 303].includes(response.status) || !location) return response;
      url = new URL(location, url);
      body = undefined;
    }
    throw new Error(`Still redirected after 20 hops, at ${url}`);
  };
  return { go, cookie: (origin, name) => jar(origin).get(name) };
}

/** What the account page shows, from the view it hands its script. */
interface View {
  email?: string | null;
  customer?: {
    slug: string;
    brands: { slug: string; name: string | null }[];
    people: { users: { person: string; you: boolean }[] };
    waitlist: { sites: string[] };
  };
}
async function viewOf(page: Answer): Promise<View> {
  const html = await page.text();
  assert.equal(page.status, 200, html.slice(0, 500));
  const json = html.match(
    /<script type="application\/json" id="portal-view">([^<]*)<\/script>/,
  )?.[1];
  assert.ok(json, 'the page hands its script a view');
  const parsed: { view: View } = JSON.parse(json);
  return parsed.view;
}

/** Signs in on the account page by an email code, through the issuer, to the page it lands on. */
async function signIn(address: string) {
  const at = browser();
  const page = await at.go(`${APP}/signin`);
  const html = await page.text();
  assert.equal(page.status, 200, html.slice(0, 500));
  const codePage = await at.go(`${AUTH}/sign-in`, {
    oauth_query: hidden(html, 'oauth_query'),
    way: 'email',
    address,
  });
  const codeHtml = await codePage.text();
  assert.match(codeHtml, /name="code"/, 'the issuer asks for the code it sent');
  const landed = await at.go(`${AUTH}/code`, {
    oauth_query: hidden(codeHtml, 'oauth_query'),
    address: hidden(codeHtml, 'address'),
    code: await codeFor(address),
  });
  return { ...at, view: await viewOf(landed) };
}

/** An activated person's first brand, as the content server names it: from the person's id alone. */
async function activatedSlug(person: string): Promise<string> {
  const digest = new Uint8Array(
    await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`activated ${person}`)),
  );
  return `c${Buffer.from(digest).toString('hex').slice(0, 15)}`;
}

/** The one person a page's brand has, who is the one signed in. */
function onlyUser(view: View): string {
  const users = view.customer?.people.users ?? [];
  assert.equal(users.length, 1, 'the brand has one user');
  assert.ok(users[0]!.you, 'and it is the person signed in');
  return users[0]!.person;
}

/** A call on the restore path, with the operator token derived from the server's key, as the workflows derive it. */
async function operator<T = Record<string, unknown>>(action: string, input: object): Promise<T> {
  const response = await content.fetch(`${MCP}/operator/${action}`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${await operatorToken(KEY)}`,
      'x-operator': 'the Worker tests',
      'content-type': 'application/json',
    },
    body: JSON.stringify(input),
  });
  const text = await response.text();
  assert.equal(response.status, 200, text);
  const result: T = JSON.parse(text);
  return result;
}

/** The nightly run, at `at`, as the cron trigger runs it; answers the day its copies are kept under. */
async function nightly(at: number): Promise<string> {
  const response = await content.fetch(`${MCP}/__scheduled?cron=0+7+*+*+*&time=${at}`);
  assert.equal(response.status, 200, await response.text());
  return new Date(at).toISOString().slice(0, 10);
}

const bySlug = (a: { slug: string }, b: { slug: string }) => a.slug.localeCompare(b.slug);

/** Sets the waitlist's site addresses on the brand a page shows, as its form does. */
async function setSites(go: Go, slug: string, site: string): Promise<View> {
  return viewOf(await go(`${APP}/waitlist/sites`, { sites: site, shown: slug }));
}

test('an activated address signs in on the account page through the issuer, and its first visit makes it one brand, listed by the issuer', async () => {
  const address = ACTIVATED[0]!;
  const { view } = await signIn(address);
  assert.equal(view.email, address, 'the issuer answers the address the code proved');
  const person = onlyUser(view);
  const slug = await activatedSlug(person);
  assert.equal(view.customer?.slug, slug);
  assert.deepEqual(view.customer?.brands, [{ slug, name: null }], 'the issuer lists the brand');

  // Signing in again, in another browser, finds the same brand and makes no second one.
  const again = await signIn(address);
  assert.equal(onlyUser(again.view), person);
  assert.deepEqual(again.view.customer?.brands, [{ slug, name: null }]);
});

test('a person nobody activated signs in, and gets no brand', async () => {
  const { view } = await signIn('nobody@example.com');
  assert.equal(view.email, 'nobody@example.com');
  assert.equal(view.customer, undefined);
});

test('a brand added and named on the account page is made in a store of its own, and the issuer keeps its name', async () => {
  const { go, view } = await signIn(ACTIVATED[1]!);
  const first = view.customer!.slug;
  const added = await viewOf(await go(`${APP}/brands`, { name: 'Acme Studio' }));
  const slug = added.customer!.slug;
  assert.notEqual(slug, first, 'the page shows the new brand');
  assert.match(slug, /^acme-studio-[0-9a-f]{16}$/, "the new brand's slug comes from its name");
  assert.equal(onlyUser(added), onlyUser(view), 'its first user is the person who added it');
  assert.deepEqual(
    added.customer!.brands.toSorted(bySlug),
    [
      { slug: first, name: null },
      { slug, name: 'Acme Studio' },
    ].toSorted(bySlug),
  );

  const renamed = await viewOf(
    await go(`${APP}/brands/name`, { name: 'Acme Works', shown: slug, from: 'account' }),
  );
  assert.equal(renamed.customer!.brands.find((b) => b.slug === slug)?.name, 'Acme Works');
});

test("the nightly backup copies each brand the issuer's records list, and a rebuild from that copy puts the brand back as it was", async () => {
  const { go, view } = await signIn(ACTIVATED[2]!);
  const slug = view.customer!.slug;
  const kept = 'https://kept.example';
  assert.deepEqual((await setSites(go, slug, kept)).customer!.waitlist.sites, [kept]);
  const day = await nightly(Date.now());
  const changed = 'https://changed.example';
  assert.deepEqual((await setSites(go, slug, changed)).customer!.waitlist.sites, [changed]);

  const rebuilt = await operator('rebuild', { brand: slug, day });
  assert.equal(rebuilt.deletionsRedone, 0);
  assert.equal(typeof rebuilt.undo, 'string', 'the rebuild answers the bookmark that undoes it');
  assert.deepEqual((await viewOf(await go(`${APP}/waitlist`))).customer!.waitlist.sites, [kept]);
  // The night marked a restore point, and the rebuild marked where the store was before it.
  const { points } = await operator<{ points: { reason: string }[] }>('points', { brand: slug });
  assert.deepEqual(points.map((p) => p.reason).toSorted(), [
    `before rebuild from ${day}`,
    'nightly',
  ]);
});

test('deleting an account ends its sign-in at the issuer and erases the brand only it used, and a rebuild from before deletes it again', async () => {
  const address = ACTIVATED[3]!;
  const { go, cookie, view } = await signIn(address);
  const person = onlyUser(view);
  const slug = view.customer!.slug;
  await setSites(go, slug, 'https://deleted.example');
  const day = await nightly(Date.now());
  const token = cookie(APP, '__Host-cmokit-session');
  assert.ok(token, 'the account page keeps its token');
  const listTools = () =>
    content.fetch(`${MCP}/mcp`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${token}`,
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    });
  const working = await listTools();
  assert.equal(working.status, 200, 'the token works before the delete');
  await working.arrayBuffer();
  const settingsOf = async () =>
    (await operator<{ tables: { settings: unknown[] } }>('snapshot', { brand: slug })).tables
      .settings;
  assert.ok((await settingsOf()).length > 0, 'the brand holds settings before the delete');

  const deleted = await go(`${APP}/account/delete`, { confirm: 'delete', from: 'account' });
  assert.equal(deleted.status, 200, await deleted.text());
  const afterDelete = await listTools();
  assert.equal(afterDelete.status, 401, "the issuer revoked the person's token");
  await afterDelete.arrayBuffer();
  assert.deepEqual(await settingsOf(), [], 'the brand they alone used is erased');

  // Signing in with the same address now is someone new, with a brand of their own.
  const anew = await signIn(address);
  const newcomer = onlyUser(anew.view);
  assert.notEqual(newcomer, person);
  assert.equal(anew.view.customer?.slug, await activatedSlug(newcomer));

  // Rebuilding the erased brand from the night before the delete deletes the person from it again.
  const rebuilt = await operator('rebuild', { brand: slug, day });
  assert.equal(rebuilt.deletionsRedone, 1);
  assert.deepEqual(await settingsOf(), [], 'the rebuilt brand is erased again');
});
