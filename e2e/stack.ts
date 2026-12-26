// The stack the recorded flows run against (ADR-0057): the open-source content server on two local
// ports, one for the content server and one for the account page, as hosted CMOKit runs them on two
// origins. Each flow seeds a demo brand of its own, so flows that change records never meet. Beside
// the server it serves a stand-in host that shows a card the way Claude does, and a stand-in sign-in
// page for Instagram and Meta. Started by Playwright as its web server: `npm run e2e`.
//
// Started with RECORD_COPY naming a file that holds a copy of a brand, as the recorder starts it
// (ADR-0058), a seed that asks for the copy loads a fresh brand from it instead of the demo, with the
// clips its pieces link to, named in RECORD_MEDIA, kept here so its cards play them. A seed that
// gives a beat's example shows its made-up boosts in place of the brand's own.

import { readFile } from 'node:fs/promises';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { fontResponse, type Fonts } from '@cmokit/issuer/look';
import {
  Customer,
  aesGcmVault,
  createContentServer,
  type Apps,
  type BrandCopy,
  type Example,
  type Tokens,
} from '../packages/content/src/index.ts';
import type { Portal } from '../packages/content/src/pages.ts';
import { deleteBrand } from '../packages/content/src/brand-deletion.ts';
import { KEY, mediaStore, sqlite } from '../packages/content/test/fixtures.ts';
import { demoBrand, eventsStandIn, instagramStandIn, metaStandIn } from './demo.ts';
import { APP_ORIGIN, MCP_ORIGIN, type Seeded } from './names.ts';
import { copiedBrand, localMedia, type CopiedMedia } from './recorder/copied.ts';
import { withExample } from './recorder/example.ts';

const root = (path: string) => fileURLToPath(new URL(`../${path}`, import.meta.url));
const CARDS = [
  'waitlist',
  'setup',
  'boost',
  'make',
  'status',
  'brief',
  'brand',
  'plan',
  'messages',
  'probe',
] as const;
const BRAND = 'Brightwater Studio';
const EMAIL = 'sam@brightwater.example';

const bytes = async (path: string) => {
  const file = await readFile(root(path));
  return file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer;
};
const fonts: Fonts = {
  display: await bytes(
    'node_modules/@fontsource-variable/schibsted-grotesk/files/schibsted-grotesk-latin-wght-normal.woff2',
  ),
  body: await bytes(
    'node_modules/@fontsource-variable/instrument-sans/files/instrument-sans-latin-wght-normal.woff2',
  ),
};
const apps = Object.fromEntries(
  await Promise.all(
    CARDS.map(async (card) => [
      card,
      await readFile(root(`packages/content/dist/apps/${card}.html`), 'utf8'),
    ]),
  ),
) as unknown as Apps;
const { portal } = (await import(root('packages/content/dist/apps/portal.js'))) as {
  portal: Portal;
};
const copy = process.env.RECORD_COPY
  ? (JSON.parse(await readFile(process.env.RECORD_COPY, 'utf8')) as BrandCopy)
  : undefined;
const copiedMedia = process.env.RECORD_MEDIA
  ? (JSON.parse(await readFile(process.env.RECORD_MEDIA, 'utf8')) as CopiedMedia)
  : {};
const [{ text: host } = { text: '' }] = (
  await build({
    entryPoints: [root('e2e/host/host.ts')],
    bundle: true,
    format: 'esm',
    target: 'es2022',
    write: false,
    conditions: ['cmokit-source'],
    // A covering run (e2e/coverage.ts) maps the host page's coverage back to this file.
    ...(process.env.CMOKIT_COVERAGE === '1' ? { sourcemap: 'inline' as const } : {}),
  })
).outputFiles;

// Each seeded brand, by its slug, with the person who uses it. A token is `demo-<slug>`.
const brands = new Map<string, { customer: Customer; person: string; seeded: Seeded }>();
let made = 0;
// Any slug no flow seeded is a brand with nothing in it.
const blank = new Customer(sqlite(), {
  vault: aesGcmVault(KEY),
  events: eventsStandIn(Date.now()),
});

const tokens: Tokens = {
  async check(token) {
    const slug = token.startsWith('demo-') ? token.slice(5) : '';
    const brand = brands.get(slug);
    return brand ? { person: brand.person, audience: MCP_ORIGIN, customer: slug } : undefined;
  },
};
const personOf = (person: string) => [...brands].find(([, brand]) => brand.person === person)?.[0];
// A person's further brands, by slug, with their names: a flow that deletes one seeds it (HST-21).
const further = new Map<string, { slug: string; name: string }[]>();
const brandsOf = (person: string) => {
  const slug = personOf(person);
  return slug ? [{ slug, name: BRAND }, ...(further.get(person) ?? [])] : [];
};
const dropBrand = async (person: string, slug: string) => {
  further.set(
    person,
    (further.get(person) ?? []).filter((b) => b.slug !== slug),
  );
};

const media = mediaStore().store;

const handle = createContentServer({
  issuer: MCP_ORIGIN,
  audience: MCP_ORIGIN,
  tokens,
  customer: (slug) => brands.get(slug)?.customer ?? blank,
  customersOf: async (person) => {
    const slug = personOf(person);
    return slug ? [slug] : [];
  },
  account: {
    origin: APP_ORIGIN,
    // Signs the cards' play links (ADR-0061).
    playSecret: KEY,
    // The stand-in issuer's code is the person's token itself.
    exchange: async (form) => {
      const code = form.get('code') ?? '';
      return (await tokens.check(code)) ? { access_token: code, expires_in: 3600 } : undefined;
    },
    // Only the stand-in person has an address: a copied brand's own people are not here (ADR-0058).
    email: async (person) => (personOf(person) ? EMAIL : null),
    brands: async (person) => brandsOf(person),
    // Invites are on, as hosted, so the account page offers one; no flow joins a brand by one.
    joinBrand: async () => {},
    dropBrand,
    // Deleting a brand runs as hosted, over the flow's own brands.
    deleteBrand: (person, slug) =>
      deleteBrand(
        {
          brand: (s) => brands.get(s)?.customer ?? blank,
          brands: async (p) => brandsOf(p).map((b) => b.slug),
          dropBrand,
        },
        person,
        slug,
      ),
  },
  instagram: instagramStandIn(),
  meta: metaStandIn(),
  // Clips and voiceovers uploaded on the upload page (ADR-0059), and the videos CMOKit renders (ADR-0060), kept in memory for the run.
  media,
  apps,
  portal,
  // Seals each card's tap address (ADR-0049).
  tapSecret: KEY,
});

const COVER = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 90 160"><rect width="90" height="160" fill="#c9805a"/><circle cx="45" cy="92" r="26" fill="#f3e3d3"/><text x="45" y="40" font-family="sans-serif" font-size="11" text-anchor="middle" fill="#fff">Stand-in</text></svg>`;

const escape = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const html = (body: string) =>
  new Response(body, { headers: { 'content-type': 'text/html; charset=utf-8' } });

/** The stand-in for Instagram's and Meta's sign-in, plainly marked as one, which sends the person back as they would. */
function login(url: URL): Response {
  const state = url.searchParams.get('state') ?? '';
  const service = url.searchParams.get('for') === 'meta' ? 'Meta' : 'Instagram';
  const back = `${APP_ORIGIN}/instagram/callback?code=stand-in&state=${encodeURIComponent(state)}`;
  return html(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Stand-in ${service} sign-in</title>
<style>body{font-family:system-ui,sans-serif;margin:0;padding:32px 20px;background:#f4f4f5;color:#18181b}main{max-width:420px;margin:0 auto;background:#fff;border-radius:16px;padding:24px}a{display:block;text-align:center;background:#18181b;color:#fff;padding:14px;border-radius:12px;text-decoration:none;font-weight:600}p{line-height:1.5}</style></head>
<body><main><h1>${service} (stand-in)</h1><p>This page stands in for ${service}'s sign-in in CI. Nothing here reaches ${service}.</p><p>Brightwater Studio would allow CMOKit to use its ${service === 'Meta' ? 'ad account and Page' : 'professional account'}.</p><a href="${escape(back)}">Continue</a></main></body></html>`);
}

/** The stand-in for CMOKit's sign-in, which signs in as the brand the flow seeded, named by `as`. */
function authorize(request: Request, url: URL): Response {
  const token =
    (request.headers.get('cookie') ?? '').match(/(?:^|; )stand-in-as=([a-z0-9-]+)/)?.[1] ?? '';
  const back = new URL(url.searchParams.get('redirect_uri') ?? `${APP_ORIGIN}/callback`);
  if (back.origin !== APP_ORIGIN) return new Response('Not the account page', { status: 400 });
  back.searchParams.set('code', token);
  back.searchParams.set('state', url.searchParams.get('state') ?? '');
  return html(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Stand-in sign-in</title>
<style>body{font-family:system-ui,sans-serif;margin:0;padding:32px 20px;background:#f4f4f5;color:#18181b}main{max-width:420px;margin:0 auto;background:#fff;border-radius:16px;padding:24px}a{display:block;text-align:center;background:#18181b;color:#fff;padding:14px;border-radius:12px;text-decoration:none;font-weight:600}p{line-height:1.5}</style></head>
<body><main><h1>Sign in (stand-in)</h1><p>This page stands in for CMOKit's sign-in in CI.</p><p>Signing in as ${EMAIL}.</p><a href="${escape(back.toString())}">Continue</a></main></body></html>`);
}

/** The stand-in host page for one tool's card: the script calls the tool and shows the card. */
function hostPage(tool: string): Response {
  return html(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><title>Stand-in host: ${escape(tool)}</title></head>
<body><script type="module" src="/host.js"></script></body></html>`);
}

async function seed(request: Request): Promise<Response> {
  const {
    flow,
    meta,
    copy: copied,
    render,
    example,
    also,
    test,
    retakes,
  } = (await request.json()) as {
    /** With two Reels of one experiment sharing their lines after the first, the first recorded (ADR-0091). */
    retakes?: boolean;
    /** With a paid test of two Reels, the first posted (ADR-0090). */
    test?: boolean;
    /** The name of a second, empty brand the flow's person also uses. */
    also?: string;
    flow?: string;
    meta?: boolean;
    copy?: boolean;
    render?: boolean;
    example?: { piece: string | null; example: Example };
  };
  if (copied && !copy)
    return new Response('The stack was started without RECORD_COPY.', { status: 400 });
  const slug = `${(flow ?? 'flow')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, 40)}-${++made}`;
  const person = `person-${slug}`;
  const { customer, seeded } = copied
    ? await copiedBrand(person, await localMedia(copy!, slug, copiedMedia, media))
    : await demoBrand(person, {
        meta: meta !== false,
        ...(render ? { render: { slug, media } } : {}),
        ...(test ? { test: true } : {}),
        ...(retakes ? { retakes: true } : {}),
      });
  if (example) {
    // The example's boosts replace the brand's own, on this brand only; the demo's stand in for a copy's piece.
    const all = { ...(await customer.backup()), connected: copied ? copy!.connected : [] };
    await customer.restore(withExample(all, example.piece ?? seeded.posted, example.example));
  }
  brands.set(slug, { customer, person, seeded });
  if (also) {
    const second = new Customer(sqlite(), {
      vault: aesGcmVault(KEY),
      events: eventsStandIn(Date.now()),
    });
    await second.addUser(person);
    brands.set(`${slug}-also`, { customer: second, person: `${person}-also`, seeded });
    further.set(person, [{ slug: `${slug}-also`, name: also }]);
  }
  return Response.json({ token: `demo-${slug}`, slug, seeded });
}

async function answer(request: Request): Promise<Response> {
  const fonted = fontResponse(request, fonts);
  if (fonted) return fonted;
  const url = new URL(request.url);
  if (url.origin === MCP_ORIGIN) {
    if (url.pathname === '/health') return new Response('ok');
    if (url.pathname === '/stand-in/brands' && request.method === 'POST') return seed(request);
    if (url.pathname === '/oauth2/authorize') return authorize(request, url);
    if (url.pathname === '/stand-in/as') {
      const token = url.searchParams.get('token') ?? '';
      return new Response(null, {
        status: 303,
        headers: {
          location: `${APP_ORIGIN}/signin`,
          'set-cookie': `stand-in-as=${encodeURIComponent(token)}; Path=/; SameSite=Lax`,
        },
      });
    }
    if (url.pathname === '/stand-in/cover.svg')
      return new Response(COVER, { headers: { 'content-type': 'image/svg+xml' } });
    if (url.pathname === '/host.js')
      return new Response(host, { headers: { 'content-type': 'text/javascript' } });
    if (url.pathname === '/host') return hostPage(url.searchParams.get('tool') ?? '');
  }
  // On the account page's origin, which its forms' form-action allows (see instagramStandIn).
  if (url.origin === APP_ORIGIN && url.pathname === '/stand-in/login') return login(url);
  return handle(request);
}

async function toRequest(message: IncomingMessage, origin: string): Promise<Request> {
  const chunks: Buffer[] = [];
  for await (const chunk of message) chunks.push(chunk as Buffer);
  const headers = new Headers();
  for (const [name, value] of Object.entries(message.headers)) {
    if (value === undefined) continue;
    for (const one of Array.isArray(value) ? value : [value]) headers.append(name, one);
  }
  const body =
    chunks.length && message.method !== 'GET' && message.method !== 'HEAD'
      ? Buffer.concat(chunks)
      : undefined;
  return new Request(`${origin}${message.url}`, {
    ...(message.method ? { method: message.method } : {}),
    headers,
    ...(body ? { body } : {}),
  });
}

async function send(response: Response, out: ServerResponse): Promise<void> {
  const headers: Record<string, string | string[]> = {};
  response.headers.forEach((value, name) => {
    if (name !== 'set-cookie') headers[name] = value;
  });
  const cookies = response.headers.getSetCookie();
  if (cookies.length) headers['set-cookie'] = cookies;
  out.writeHead(response.status, headers);
  out.end(response.body ? Buffer.from(await response.arrayBuffer()) : undefined);
}

for (const origin of [MCP_ORIGIN, APP_ORIGIN]) {
  createServer(async (message, out) => {
    try {
      await send(await answer(await toRequest(message, origin)), out);
    } catch (error) {
      console.error(error);
      out.writeHead(500).end(String(error));
    }
  }).listen(Number(new URL(origin).port), 'localhost');
}
console.log(`Stack up: ${MCP_ORIGIN} and ${APP_ORIGIN}`);
// A covering run stops the stack with SIGTERM, and Node writes the stack's coverage only as it exits.
process.on('SIGTERM', () => process.exit(0));
