// The issuer's pages. Everything shown that came from a client, a provider or a form is escaped, and
// no page may be framed or cached. Every page wears CMOKit's own look (ADR-0046).

import { HEADER, ICON_LINK, LOOK } from './look.ts';

const escape = (value: string) => value.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function page(title: string, body: string, status = 200, headers = new Headers()): Response {
  headers.set('content-type', 'text/html; charset=utf-8');
  headers.set('cache-control', 'no-store');
  headers.set('content-security-policy', "font-src 'self'; frame-ancestors 'none'");
  headers.set('x-frame-options', 'DENY');
  // same-origin, not no-referrer: under no-referrer Safari and every iPhone browser send a form's Origin
  // as "null", and the sign-in refuses a form whose Origin is not its own.
  headers.set('referrer-policy', 'same-origin');
  return new Response(
    `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(title)}</title>
${ICON_LINK}
<style>${LOOK}</style>
<body>
${HEADER}
<h1>${escape(title)}</h1>
${body}
</body>
</html>`,
    { status, headers },
  );
}

export interface ClientFacts {
  clientName: string;
  clientDomain?: string;
  redirectHost: string;
  redirectIsLoopback: boolean;
}

export function signInPage(options: {
  client: ClientFacts;
  /** Whether the client is this deployment's own account page, which needs no introduction. */
  own?: boolean;
  /** The authorization request, as Better Auth signed it, which each step carries on. */
  query: string;
  ways: { name: string; label: string }[];
  email: boolean;
  problem?: string | undefined;
  /** Set when a signed-in person is adding a way in, or joining this account to the one they already use (ADR-0018). */
  link?: boolean;
  /** Set when a person whose sign-in just made an account said they already use CMOKit another way. */
  joining?: boolean;
  headers?: Headers | undefined;
}): Response {
  const { client } = options;
  const who = client.clientDomain
    ? `<strong>${escape(client.clientName)}</strong>, from ${escape(client.clientDomain)},`
    : `<strong>${escape(client.clientName)}</strong> (this app named itself, so its name isn't verified)`;
  const intro = options.joining
    ? '<p>Sign in the way you used CMOKit before. The sign-in you just made then joins that account, and both sign you in to it.</p>'
    : options.link
      ? '<p>Choose another way you sign in to CMOKit. After this, both sign you in to one CMOKit account: the one with your brands.</p>'
      : options.own
        ? '<p>Sign in to see your CMOKit account.</p>'
        : `<p>Sign in to connect ${who} to your CMOKit account. Access goes to <strong>${escape(client.redirectHost)}</strong>.</p>`;
  // Instagram, creators' own way in, is the one primary button (ADR-0048).
  const ways = options.ways
    .map(
      (w) =>
        `<button name="way" value="${escape(w.name)}"${w.name === 'instagram' ? ' class="primary"' : ''}>Continue with ${escape(w.label)}</button>`,
    )
    .join('\n');
  // Meta's Unified Login is the only Instagram login it offers new apps, and it walks through the
  // screens a business uses to share its accounts (ADR-0048), so the page says why before it starts.
  const meta = options.ways.some((w) => w.name === 'instagram')
    ? '<p class="note">Instagram signs in through Meta, which asks you to pick a business portfolio and the Instagram account to share. CMOKit reads only that account\'s handle.</p>'
    : '';
  const email = options.email
    ? `<label for="address">Or get a code by email</label>
<input id="address" name="address" type="email" autocomplete="email" inputmode="email" placeholder="you@example.com">
<button name="way" value="email"${options.ways.some((w) => w.name === 'instagram') ? '' : ' class="primary"'}>Email me a code</button>`
    : '';
  return page(
    options.link
      ? 'Add a way in'
      : options.joining
        ? 'Sign in the way you did before'
        : 'Sign in to CMOKit',
    `${options.problem ? `<p class="problem">${escape(options.problem)}</p>` : ''}
${intro}
${client.redirectIsLoopback ? '<p><strong>This sends access to an app on your computer.</strong> Continue only if you just started connecting from it.</p>' : ''}
<form method="post" action="/sign-in">
<input type="hidden" name="oauth_query" value="${escape(options.query)}">
${ways}
${meta}
${email}
<button name="way" value="cancel" formnovalidate>Cancel</button>
</form>
<p class="note">CMOKit keeps only who you are. It keeps no password.</p>`,
    options.problem ? 400 : 200,
    options.headers,
  );
}

/**
 * The page that adds an email address to a signed-in person's account (ADR-0082): the address, then
 * the code sent to it, as signing in by code does.
 */
export function addEmailPage(options: {
  query: string;
  problem?: string | undefined;
  headers?: Headers | undefined;
}): Response {
  return page(
    'Add an email address',
    `${options.problem ? `<p class="problem">${escape(options.problem)}</p>` : ''}
<form method="post" action="/sign-in">
<input type="hidden" name="oauth_query" value="${escape(options.query)}">
<label for="address">Email address</label>
<input id="address" name="address" type="email" autocomplete="email" inputmode="email" placeholder="you@example.com" required autofocus>
<button name="way" value="email" class="primary">Email me a code</button>
<button name="way" value="cancel" formnovalidate>Cancel</button>
</form>`,
    options.problem ? 400 : 200,
    options.headers,
  );
}

export function codePage(options: {
  address: string;
  query: string;
  problem?: string;
  /** Set when the code adds the address to a signed-in person's account rather than signing in. */
  adding?: boolean;
  headers?: Headers;
}): Response {
  return page(
    'Enter your code',
    `${options.problem ? `<p class="problem">${escape(options.problem)}</p>` : ''}
<p>We sent a six-digit code to <strong>${escape(options.address)}</strong>. It works for ten minutes.</p>
<form method="post" action="/code">
<input type="hidden" name="oauth_query" value="${escape(options.query)}">
<input type="hidden" name="address" value="${escape(options.address)}">
<input name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required autofocus>
<button class="primary">${options.adding ? 'Add this address' : 'Sign in'}</button>
</form>`,
    options.problem ? 400 : 200,
    options.headers,
  );
}

/**
 * Asked once a person is signed in, only when their account has not accepted this version of the
 * beta terms (ADR-0047). The box is required.
 */
export function termsPage(options: {
  terms: { url: string; version: string };
  query: string;
  problem?: string;
  headers?: Headers;
}): Response {
  return page(
    'Accept the beta terms',
    `${options.problem ? `<p class="problem">${escape(options.problem)}</p>` : ''}
<p>Before you use CMOKit, read <a href="${escape(options.terms.url)}" target="_blank" rel="noopener noreferrer">the beta terms</a> (version ${escape(options.terms.version)}).</p>
<form method="post" action="/terms">
<input type="hidden" name="oauth_query" value="${escape(options.query)}">
<input type="hidden" name="version" value="${escape(options.terms.version)}">
<label><input type="checkbox" name="terms" value="yes" required> I accept the CMOKit beta terms.</label>
<button class="primary">Continue</button>
</form>
<p class="note">CMOKit keeps that you accepted them, and which version. You are asked again only when they change.</p>`,
    options.problem ? 400 : 200,
    options.headers,
  );
}

/**
 * Asked once, right after a sign-in made a new account, because only the person knows whether they
 * already use CMOKit another way (HST-02). New goes on; already sends them to sign in that way.
 */
export function newPage(options: { query: string; headers?: Headers }): Response {
  return page(
    'Are you new to CMOKit?',
    `<p>This is the first time CMOKit has seen this sign-in.</p>
<form method="post" action="/new">
<input type="hidden" name="oauth_query" value="${escape(options.query)}">
<button name="answer" value="new" class="primary">Yes, I'm new to CMOKit</button>
<button name="answer" value="existing">No, I already use CMOKit</button>
</form>
<p class="note">If you already use CMOKit, you sign in the way you did before next, and this sign-in joins that account.</p>`,
    200,
    options.headers,
  );
}

/** What a person sees for a brand they never named, such as the first one made when they were activated. */
const UNNAMED_BRAND = 'Unnamed brand';

export function choosePage(options: {
  brands: { slug: string; name: string | null }[];
  query: string;
  headers?: Headers;
}): Response {
  const choices = options.brands
    .map(
      (b, i) =>
        `<label><input type="radio" name="customer" value="${escape(b.slug)}"${i === 0 ? ' checked' : ''}> ${escape(b.name ?? UNNAMED_BRAND)}</label>`,
    )
    .join('\n');
  return page(
    'Which brand?',
    `<p>Your account has more than one CMOKit brand. This connection will serve the one you choose.</p>
<form method="post" action="/choose">
<input type="hidden" name="oauth_query" value="${escape(options.query)}">
${choices}
<button class="primary">Continue</button>
</form>`,
    200,
    options.headers,
  );
}

export function problemPage(message: string, status = 400, headers = new Headers()): Response {
  return page(
    "This sign-in can't go on",
    `<p>${escape(message)}</p><p class="note">Start again from the app you were connecting.</p>`,
    status,
    headers,
  );
}
