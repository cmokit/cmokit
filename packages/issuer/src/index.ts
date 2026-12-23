// CMOKit's issuer (ADR-0018): the sign-in a person's Claude sends them to when it connects to the
// content server. It signs a person in with Instagram, an email code, Google, GitHub or Facebook,
// keeps no password, and finishes the authorization with tokens that name the person and the
// customer the connection serves, chosen here: the content plugin declares one hosted address, and
// signing in routes the person to their customer's records (ADR-0029). A person who is no customer's
// user yet is still signed in, with tokens that name no customer, so they can start a subscription
// (ADR-0017). While a deployment asks for beta terms, a person whose account has not accepted the
// current version accepts it once signed in, and the version is kept with the person, which the content server keeps with the
// customer (ADR-0047). The protocol itself (client registration, PKCE, codes, tokens, their storage)
// and the providers are Better Auth's, set up in auth.ts (ADR-0035); this module owns only the
// sign-in pages and the records CMOKit keeps beside Better Auth's, and uses the web-standard Request
// and Response alone (ADR-0003).
//
// A sign-in goes: Better Auth's authorize sends the browser to /sign-in with the request signed; the
// person picks a way in; Better Auth signs them in and sends them to /choose. When that sign-in just
// made the account, /choose first asks whether the person is new to CMOKit; one who already uses it
// signs in the way they did before, and the new account joins theirs (HST-02). /choose then asks for
// the beta terms when the account has not accepted the current version, and has them pick the brand
// this connection serves when they have more than one; /consent finishes
// the authorization and ends the sign-in's session, so the next connection starts at /sign-in again.
// A sign-in the account page started to add a way in ends at /choose instead: it goes back to the
// account page, which joins the two accounts only once it knows the browser is the one that asked.

import { oauthProviderAuthServerMetadata } from '@better-auth/oauth-provider';
import {
  addresses,
  holder,
  makePrimary,
  mirror,
  moveAddresses,
  removeAddress,
} from './addresses.ts';
import { allowCode, createAuth, sha256, type Adapter, type AuthOptions } from './auth.ts';
import {
  addEmailPage,
  choosePage,
  codePage,
  newPage,
  problemPage,
  signInPage,
  termsPage,
  type ClientFacts,
} from './pages.ts';
import { NO_EMAIL, WAYS, type InstagramAccount, type Way } from './providers.ts';
import { migrateIssuer } from './migrations.ts';

export {
  CODE_ATTEMPTS,
  CODE_LIFETIME,
  SENDS_PER_ADDRESS,
  SENDS_PER_NETWORK,
  sha256,
  type CodeMail,
} from './auth.ts';
export {
  NO_EMAIL,
  instagramOf,
  standIn,
  type SharedPage,
  type InstagramAccount,
  type ProviderClient,
  type ProviderSettings,
} from './providers.ts';
export { publishedTerms, termsVersion, TERMS_REFRESH } from './terms.ts';
export { MIGRATIONS, migrateIssuer, type IssuerMigration } from './migrations.ts';

/** What the content server's token check returns. */
export interface Grant {
  person: string;
  /** The slug of the customer this connection serves, or null for a person who had none at sign-in. */
  customer: string | null;
  /** The version of the beta terms the person last accepted at sign-in, when terms are asked for (ADR-0047). */
  terms?: string;
}

export interface ValidatedToken {
  props: Grant;
  audience: string;
  userId: string;
}

/** Terms every person accepts at sign-in, as a closed beta's (ADR-0047). */
export interface SignInTerms {
  url: string;
  version: string;
}

/** A customer a person is a user of: its slug, and the name the person gave it, if any. */
export interface Brand {
  slug: string;
  name: string | null;
}

export interface IssuerOptions extends AuthOptions {
  /** Redirects allowed beside Claude's callback and loopback, as the account page's callback (ADR-0041). */
  redirects?: readonly string[];
  /** The terms asked for at sign-in, or none, as when the server is self-hosted (ADR-0047). */
  terms?(): Promise<SignInTerms | undefined>;
  /** Where the account page is, which a person adding a way in goes back to. */
  appUrl?: string;
}

/** How long a value from the account page lets a person add a way in to their account. */
export const LINK_LIFETIME = 10 * 60_000;

/**
 * The redirects a client may name: Claude's callback over https, a loopback address over http
 * (ADR-0018), or one this deployment names for its own account page (ADR-0041).
 */
export const CLAUDE_CALLBACK = 'https://claude.ai/api/mcp/auth_callback';

export function allowedRedirect(uri: string, extra: readonly string[] = []): boolean {
  if (uri === CLAUDE_CALLBACK || extra.includes(uri)) return true;
  let url: URL;
  try {
    url = new URL(uri);
  } catch {
    return false;
  }
  return (
    url.protocol === 'http:' &&
    ['127.0.0.1', '[::1]', 'localhost'].includes(url.hostname) &&
    !url.username &&
    !url.password &&
    !url.hash
  );
}

/**
 * Whether a request comes from Instagram's or Facebook's in-app browser, where Google refuses to
 * sign anyone in, so its button is not shown there.
 */
export function inAppBrowser(request: Request): boolean {
  return /\b(Instagram|FBAN|FBAV|FB_IAB)\b/.test(request.headers.get('user-agent') ?? '');
}

const ADDRESS = /^[^\s@<>()",;:\\[\]]+@[^\s@<>()",;:\\[\]]+\.[^\s@<>()",;:\\[\]]+$/;

/** The issuer's own cookie: the way in under way, for the one callback. */
const WAY_COOKIE = '__Host-cmokit-way';
/** Holds, through a second sign-in, the link of a new account its person said joins the one they already use. */
const JOIN_COOKIE = '__Host-cmokit-join';
/**
 * Marks a sign-in the account page started to add a way in (ADR-0018). It carries nothing secret: the
 * sign-in ends at the account page, which alone holds the link that names the person.
 */
export const ADD_WAY = 'add_way';
/** With ADD_WAY, marks a sign-in the account page started to add an email address (ADR-0082). */
export const ADD_EMAIL = 'add_email';

/**
 * What adding a way in came to: joined into the account that asked; joined the other way, so the
 * person goes on signed in to the account they already use; or not joined, and why.
 */
export type WayJoined = { done: 'joined' | 'signedIn' } | { problem: string };
/** How close a session's start is to its account's for the account to count as made by that sign-in. */
const NEW_ACCOUNT = 60_000;

/** How long a sign-in session's record, with its IP address and browser, is kept after it ends: 90 days. */
const SESSION_KEPT = 90 * 86_400_000;

function cookie(name: string, value: string, seconds: number): string {
  return `${name}=${value}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${seconds}`;
}

function readCookie(request: Request, name: string): string | undefined {
  for (const part of (request.headers.get('cookie') ?? '').split(/;\s*/)) {
    const at = part.indexOf('=');
    if (at > 0 && part.slice(0, at) === name) return part.slice(at + 1);
  }
  return undefined;
}

function redirect(location: string, headers = new Headers()): Response {
  headers.set('location', location);
  return new Response(null, { status: 302, headers });
}

/** Copies the cookies a response sets onto the headers of the one the browser gets. */
function keep(from: Response, into: Headers): Headers {
  for (const set of from.headers.getSetCookie()) into.append('set-cookie', set);
  return into;
}

/**
 * Brings the database to the issuer's latest migration, once per database: D1 in a batch per
 * migration, Node's SQLite in a transaction. Only a database already migrated is remembered. Work still
 * under way is never shared with another request, because a Worker drops a promise that settles after
 * the request that made it has ended, and every request waiting on it would then fail. Two requests
 * that both find a migration missing both try it, which is safe: the one that loses finds it recorded.
 */
const made = new WeakSet<object>();
export async function ensureSchema(database: unknown): Promise<void> {
  const db = database as Parameters<typeof migrateIssuer>[0];
  if (made.has(db)) return;
  await migrateIssuer(db);
  made.add(db);
}

interface UserRow {
  id: string;
  email: string;
  emailVerified: boolean;
  name: string;
  terms?: string | null | undefined;
  createdAt: Date | string;
}
interface SessionRow {
  token: string;
  userId: string;
  brand?: string | null | undefined;
  createdAt: Date | string;
}
interface AccountRow {
  id: string;
  providerId: string;
  accountId: string;
  userId: string;
  createdAt: Date | string;
}

/** How a way in is named to the content server, as the identities it was named by before (ADR-0018). */
const IDENTITY: Record<string, string> = { facebook: 'meta' };

export function createIssuer(options: IssuerOptions) {
  const auth = createAuth(options);
  const issuer = options.issuer.replace(/\/$/, '');
  const now = options.now ?? Date.now;
  const redirects = options.redirects ?? [];
  const terms = options.terms ?? (async () => undefined);
  const ways = WAYS.filter((w) => options.providers[w.name]);
  const ready = () => ensureSchema(options.database);
  const adapter = async () => {
    await ready();
    return (await auth.$context).adapter as unknown as Adapter;
  };

  /** Calls one of Better Auth's endpoints as the browser that sent `from`, with its cookies and network. */
  async function call(
    path: string,
    body: Record<string, unknown>,
    from: Request,
  ): Promise<Response> {
    await ready();
    const headers = new Headers({
      'content-type': 'application/json',
      accept: 'application/json',
      origin: issuer,
    });
    for (const name of ['cookie', 'cf-connecting-ip', 'user-agent']) {
      const value = from.headers.get(name);
      if (value) headers.set(name, value);
    }
    return auth.handler(
      new Request(`${issuer}${path}`, { method: 'POST', headers, body: JSON.stringify(body) }),
    );
  }

  async function session(request: Request): Promise<{ session: SessionRow; user: UserRow } | null> {
    await ready();
    return (await auth.api.getSession({ headers: request.headers })) as {
      session: SessionRow;
      user: UserRow;
    } | null;
  }

  // ---- The records CMOKit keeps beside Better Auth's ----

  async function brands(person: string): Promise<Brand[]> {
    const rows = await (
      await adapter()
    ).findMany<{ slug: string; name: string | null; addedAt: number }>({
      model: 'brand',
      where: [{ field: 'person', value: person }],
    });
    return rows
      .sort((a, b) => a.addedAt - b.addedAt || a.slug.localeCompare(b.slug))
      .map((r) => ({ slug: r.slug, name: r.name ?? null }));
  }

  async function user(person: string): Promise<UserRow | null> {
    return (await adapter()).findOne<UserRow>({
      model: 'user',
      where: [{ field: 'id', value: person }],
    });
  }

  async function accounts(person: string): Promise<AccountRow[]> {
    const rows = await (
      await adapter()
    ).findMany<AccountRow>({ model: 'account', where: [{ field: 'userId', value: person }] });
    return rows.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
  }

  /** The person a value from startLink names, once, or undefined when it is unknown, used or expired. */
  async function redeemLink(value: string): Promise<string | undefined> {
    const db = await adapter();
    const where = [{ field: 'hash', value: await sha256(value) }];
    const row = await db.findOne<{ person: string; expiresAt: number }>({
      model: 'wayLink',
      where,
    });
    if (!row) return undefined;
    await db.delete({ model: 'wayLink', where });
    return row.expiresAt > now() ? row.person : undefined;
  }

  /**
   * A one-time value that names a person for LINK_LIFETIME, sent through a sign-in so the way in
   * chosen there joins their account (ADR-0018). The issuer keeps only its hash, with the person.
   */
  async function makeLink(person: string): Promise<string> {
    const bytes = crypto.getRandomValues(new Uint8Array(24));
    const value = `${now() + LINK_LIFETIME}.${btoa(String.fromCharCode(...bytes))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '')}`;
    await (
      await adapter()
    ).create({
      model: 'wayLink',
      data: { hash: await sha256(value), person, expiresAt: now() + LINK_LIFETIME },
    });
    return value;
  }

  /** Forgets everything the issuer holds about a person, and every token issued to them (ADR-0053). */
  async function forget(person: string): Promise<void> {
    const db = await adapter();
    const metaIds = (await accounts(person))
      .filter((a) => a.providerId === 'instagram')
      .map((a) => a.accountId);
    if (metaIds.length)
      await db.deleteMany({
        model: 'instagramSignIn',
        where: [{ field: 'metaId', operator: 'in', value: metaIds }],
      });
    for (const model of [
      'oauthAccessToken',
      'oauthRefreshToken',
      'oauthConsent',
      'session',
      'account',
    ])
      await db.deleteMany({ model, where: [{ field: 'userId', value: person }] });
    for (const model of ['brand', 'wayLink', 'emailAddress'])
      await db.deleteMany({ model, where: [{ field: 'person', value: person }] });
    await db.deleteMany({ model: 'user', where: [{ field: 'id', value: person }] });
  }

  // ---- The sign-in pages ----

  /** What the sign-in screen says about the client: its name, and its domain when its metadata proved it. */
  async function clientFacts(
    query: URLSearchParams,
  ): Promise<{ facts: ClientFacts; redirectUris: string[] } | undefined> {
    const clientId = query.get('client_id') ?? '';
    const client = await (
      await adapter()
    ).findOne<{ name?: string | null; redirectUris: string[] }>({
      model: 'oauthClient',
      where: [{ field: 'clientId', value: clientId }],
    });
    if (!client) return undefined;
    let redirectHost = '';
    let loopback = false;
    try {
      const target = new URL(query.get('redirect_uri') ?? '');
      redirectHost = target.host;
      loopback = target.protocol === 'http:';
    } catch {
      // The authorize step checked it; a page posted without one shows no host.
    }
    const domain = /^https:\/\//.test(clientId) ? new URL(clientId).hostname : undefined;
    return {
      facts: {
        clientName: client.name || (domain ?? 'An app'),
        ...(domain ? { clientDomain: domain } : {}),
        redirectHost,
        redirectIsLoopback: loopback,
      },
      redirectUris: client.redirectUris ?? [],
    };
  }

  /** The sign-in screen; `from` is the browser's own request, which says whether Google can work there. */
  async function signIn(
    from: Request,
    query: URLSearchParams,
    problem?: string,
    headers?: Headers,
    joining = false,
  ): Promise<Response> {
    const client = await clientFacts(query);
    const own = redirects.includes(query.get('redirect_uri') ?? '');
    if (!client) {
      // A sign-in page with no sign-in to go on with, as a reload, a bookmark or Back opens, or one
      // the account page started, starts again at the account page's own sign-in rather than ending
      // there (ADR-0078). Another app's sign-in is started again from that app.
      if (options.appUrl && (own || !query.get('client_id')))
        return redirect(`${new URL(options.appUrl).origin}/signin`, headers);
      return problemPage('This page expired.', 400, headers);
    }
    if (addingEmail(query) && options.mail)
      return addEmailPage({ query: query.toString(), problem, headers });
    return signInPage({
      client: client.facts,
      own,
      query: query.toString(),
      ways: ways.filter((w) => !(w.name === 'google' && inAppBrowser(from))),
      email: Boolean(options.mail),
      problem,
      ...(own && query.get(ADD_WAY) ? { link: true } : {}),
      ...(joining ? { joining: true } : {}),
      headers,
    });
  }

  /** Whether a sign-in is the account page's, adding an email address to its person's account. */
  function addingEmail(query: URLSearchParams): boolean {
    return (
      redirects.includes(query.get('redirect_uri') ?? '') &&
      Boolean(query.get(ADD_WAY)) &&
      Boolean(query.get(ADD_EMAIL))
    );
  }

  async function chooseWay(request: Request): Promise<Response> {
    const form = await request.formData();
    const query = new URLSearchParams(String(form.get('oauth_query') ?? ''));
    const way = String(form.get('way') ?? '');

    if (way === 'cancel') {
      const client = await clientFacts(query);
      const to = query.get('redirect_uri') ?? '';
      if (!client || !client.redirectUris.includes(to) || !allowedRedirect(to, redirects))
        return problemPage('This page expired.');
      const back = new URL(to);
      back.searchParams.set('error', 'access_denied');
      if (query.get('state')) back.searchParams.set('state', query.get('state')!);
      return redirect(back.toString(), new Headers({ 'set-cookie': cookie(JOIN_COOKIE, '', 0) }));
    }

    const headers = new Headers();
    const signed = query.toString();

    const provider = ways.find((w) => w.name === way);
    if (provider) {
      const started = await call(
        '/sign-in/social',
        {
          provider: provider.name,
          oauth_query: signed,
          disableRedirect: true,
          callbackURL: '/problem?error=expired',
          errorCallbackURL: '/problem',
        },
        request,
      );
      const url = started.ok ? ((await started.json()) as { url?: string }).url : undefined;
      if (!url) return problemPage(`Signing in with ${provider.label} didn't work.`, 502);
      headers.append('set-cookie', cookie(WAY_COOKIE, provider.name, 900));
      return redirect(url, keep(started, headers));
    }

    if (way === 'email' && options.mail)
      return sendCode(request, query, String(form.get('address') ?? ''), options.mail);

    return signIn(request, query, 'Choose a way to sign in.');
  }

  /**
   * Sends a sign-in code to the address typed, within the hourly limits (ADR-0018). The code is kept
   * under the value Better Auth knows the account by, so a code at any of an account's addresses signs
   * in to it (ADR-0082).
   */
  async function sendCode(
    request: Request,
    query: URLSearchParams,
    typed: string,
    mail: NonNullable<IssuerOptions['mail']>,
  ): Promise<Response> {
    const address = typed.trim().toLowerCase();
    if (!ADDRESS.test(address) || address.length > 254 || address.endsWith(`@${NO_EMAIL}`))
      return signIn(request, query, 'That email address does not look right.');
    const network = request.headers.get('cf-connecting-ip') ?? 'unknown';
    if (!(await allowCode(await adapter(), network, address, now())))
      return signIn(
        request,
        query,
        'Too many codes were sent. Try again in an hour, or use another way in.',
      );
    try {
      const code = await auth.api.createVerificationOTP({
        body: { email: await accountKey(address), type: 'sign-in' },
      });
      await mail.sendCode(address, code);
    } catch {
      return problemPage("The code couldn't be sent. Try again, or use another way in.", 502);
    }
    return codePage({ address, query: query.toString(), adding: addingEmail(query) });
  }

  /** The value Better Auth knows the account holding an address by, or the address itself when no account does. */
  async function accountKey(address: string): Promise<string> {
    return (await holder(await adapter(), address))?.key ?? address;
  }

  async function enterCode(request: Request): Promise<Response> {
    const form = await request.formData();
    const signed = String(form.get('oauth_query') ?? '');
    const address = String(form.get('address') ?? '')
      .trim()
      .toLowerCase();
    const code = String(form.get('code') ?? '').trim();
    const response = await call(
      '/sign-in/email-otp',
      { email: await accountKey(address), otp: code, oauth_query: signed },
      request,
    );
    const body = (await response.json().catch(() => ({}))) as { url?: string; code?: string };
    if (response.ok && body.url) return redirect(body.url, keep(response, new Headers()));
    if (body.code === 'INVALID_OTP')
      return codePage({
        address,
        query: signed,
        problem: "That code doesn't match. Check it and try again.",
        adding: addingEmail(new URLSearchParams(signed)),
      });
    return signIn(
      request,
      new URLSearchParams(signed),
      'That code expired or was tried too many times. Ask for a new one.',
    );
  }

  /** Every provider sends the person back here, and the way they chose says to which of Better Auth's callbacks. */
  async function returned(request: Request): Promise<Response> {
    const way = readCookie(request, WAY_COOKIE) as Way | undefined;
    if (!way || !ways.some((w) => w.name === way)) return problemPage('This page expired.');
    await ready();
    const url = new URL(request.url);
    const response = await auth.handler(
      new Request(`${issuer}/callback/${way}${url.search}`, { headers: request.headers }),
    );
    const headers = new Headers(response.headers);
    headers.append('set-cookie', cookie(WAY_COOKIE, '', 0));
    return new Response(response.body, { status: response.status, headers });
  }

  function problem(request: Request): Response {
    const error = new URL(request.url).searchParams.get('error') ?? '';
    if (error === 'access_denied') return problemPage('Signing in was cancelled.');
    if (error === 'account_not_linked')
      return problemPage(
        'That sign-in uses an email address another CMOKit account has, so it could not sign you in. Sign in with that account instead.',
      );
    if (error === 'expired' || error === 'state_mismatch' || error === 'please_restart_the_process')
      return problemPage('This page expired.');
    return problemPage("Signing in didn't work.", 502);
  }

  /** Ends the sign-in's session, keeping the cookies that clear it. */
  async function signOut(request: Request, headers = new Headers()): Promise<Headers> {
    return keep(await call('/sign-out', {}, request), headers);
  }

  /**
   * Clears the sign-in's cookies from the browser but leaves its session, which expires on its own:
   * the client redeems its code against that session moments later, and signing out would also end
   * the tokens issued in it.
   */
  function forgetBrowser(request: Request, headers = new Headers()): Headers {
    for (const part of (request.headers.get('cookie') ?? '').split(';')) {
      const name = part.slice(0, part.indexOf('=')).trim();
      if (name.includes('better-auth.'))
        headers.append('set-cookie', `${name}=; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=Lax`);
    }
    return headers;
  }

  /**
   * After signing in: asks for the beta terms when the account has not accepted the current version
   * (ADR-0047), then picks the brand, or asks for it when there are several. Adding a way in from the
   * account page asks for no terms: the account it joins already accepted them.
   */
  async function chooseBrand(request: Request): Promise<Response> {
    const signedIn = await session(request);
    if (!signedIn) return problemPage('This page expired.');
    const query = new URL(request.url).searchParams;
    if (query.get(ADD_WAY) && redirects.includes(query.get('redirect_uri') ?? ''))
      return wayAdded(signedIn, query);
    const joining = readCookie(request, JOIN_COOKIE);
    if (joining) return joinNew(request, signedIn, joining, query);
    if (await isNew(signedIn)) return newPage({ query: query.toString() });
    return goOn(request, signedIn, query.toString());
  }

  /**
   * Whether this sign-in just made the account, which has nothing in it yet: the person may already
   * use CMOKit another way, which only they can say (HST-02).
   */
  async function isNew(signedIn: { session: SessionRow; user: UserRow }): Promise<boolean> {
    const made = new Date(signedIn.user.createdAt).getTime();
    if (Math.abs(new Date(signedIn.session.createdAt).getTime() - made) > NEW_ACCOUNT) return false;
    return !signedIn.user.terms && (await brands(signedIn.user.id)).length === 0;
  }

  /**
   * The answer to whether a new account's person is new to CMOKit. New goes on; already using it
   * sends them to sign in the way they did before, and that sign-in's account takes this one's ways in.
   */
  async function answerNew(request: Request): Promise<Response> {
    const signedIn = await session(request);
    if (!signedIn) return problemPage('This page expired.');
    const form = await request.formData();
    const query = String(form.get('oauth_query') ?? '');
    if (form.get('answer') !== 'existing' || !(await isNew(signedIn)))
      return goOn(request, signedIn, query);
    const headers = await signOut(request);
    headers.append(
      'set-cookie',
      cookie(JOIN_COOKIE, await makeLink(signedIn.user.id), LINK_LIFETIME / 1000),
    );
    return signIn(request, new URLSearchParams(query), undefined, headers, true);
  }

  /** Joins the new account a link names to the account the person just signed in to, then goes on as it. */
  async function joinNew(
    request: Request,
    signedIn: { session: SessionRow; user: UserRow },
    link: string,
    query: URLSearchParams,
  ): Promise<Response> {
    const owner = await redeemLink(link);
    const headers = new Headers({ 'set-cookie': cookie(JOIN_COOKIE, '', 0) });
    const made = owner ? await user(owner) : null;
    if (!made)
      return problemPage('This page expired. Sign in again.', 400, await signOut(request, headers));
    if (made.id === signedIn.user.id) {
      // The same new sign-in again: ask once more for the way they used before.
      const again = await signOut(request, headers);
      again.append(
        'set-cookie',
        cookie(JOIN_COOKIE, await makeLink(made.id), LINK_LIFETIME / 1000),
      );
      return signIn(
        request,
        query,
        "That's the sign-in you just used. Choose the way you signed in to CMOKit before.",
        again,
        true,
      );
    }
    if ((await brands(made.id)).length > 0)
      return problemPage(
        'That sign-in already reaches another CMOKit account that has brands, so the two were not joined.',
        409,
        await signOut(request, headers),
      );
    await join(made, signedIn.user);
    const response = await goOn(request, signedIn, query.toString());
    for (const value of headers.getSetCookie()) response.headers.append('set-cookie', value);
    return response;
  }

  /**
   * Asks for the terms when they are due, then, for the account page, picks the brand, or asks for it
   * when there are several. A sign-in for Claude names no brand: each of its calls names the brand it
   * acts on, so one connection serves every brand at once (ADR-0029, HST-21).
   */
  async function goOn(
    request: Request,
    signedIn: { session: SessionRow; user: UserRow },
    query: string,
  ): Promise<Response> {
    const asked = await terms();
    if (asked && signedIn.user.terms !== asked.version) return termsPage({ terms: asked, query });
    if (!redirects.includes(new URLSearchParams(query).get('redirect_uri') ?? ''))
      return proceed(request, signedIn.session, '', query);
    const choices = await brands(signedIn.user.id);
    if (choices.length > 1) return choosePage({ brands: choices, query });
    return proceed(request, signedIn.session, choices[0]?.slug ?? '', query);
  }

  /** Keeps the version the person accepted with their account, then goes on to the brand. */
  async function acceptTerms(request: Request): Promise<Response> {
    const signedIn = await session(request);
    if (!signedIn) return problemPage('This page expired.');
    const form = await request.formData();
    const query = String(form.get('oauth_query') ?? '');
    const asked = await terms();
    if (asked) {
      // The box is required, and the version is the one the page showed, which may since have changed.
      if (form.get('terms') !== 'yes' || form.get('version') !== asked.version) {
        return termsPage({
          terms: asked,
          query,
          problem:
            form.get('terms') === 'yes'
              ? 'The beta terms changed while this page was open. Read them again.'
              : 'Tick the box to accept the beta terms.',
        });
      }
      await (
        await adapter()
      ).update({
        model: 'user',
        where: [{ field: 'id', value: signedIn.user.id }],
        update: { terms: asked.version },
      });
      signedIn.user.terms = asked.version;
    }
    // Goes on here, not back through /choose: a way in just joined carries a link already used.
    return goOn(request, signedIn, query);
  }

  async function choseBrand(request: Request): Promise<Response> {
    const signedIn = await session(request);
    if (!signedIn) return problemPage('This page expired.');
    const form = await request.formData();
    const customer = String(form.get('customer') ?? '');
    if (!(await brands(signedIn.user.id)).some((b) => b.slug === customer))
      return problemPage('That customer is not one of yours.');
    return proceed(request, signedIn.session, customer, String(form.get('oauth_query') ?? ''));
  }

  /** Keeps the brand chosen, an empty one for none, with the session, and goes on to consent. */
  async function proceed(
    request: Request,
    signedIn: SessionRow,
    brand: string,
    signed: string,
  ): Promise<Response> {
    await (await auth.$context).internalAdapter.updateSession(signedIn.token, { brand });
    const response = await call(
      '/oauth2/continue',
      { postLogin: true, oauth_query: signed },
      request,
    );
    const body = (await response.json().catch(() => ({}))) as { url?: string };
    if (!body.url) return problemPage('This page expired.');
    return redirect(body.url, keep(response, new Headers()));
  }

  /**
   * The person agreed by picking a way in on a screen that named the client, so consent is given
   * here, once the terms are accepted; the browser then forgets the sign-in. /choose asks for the
   * terms, so this only stops a sign-in that went around it.
   */
  async function consent(request: Request): Promise<Response> {
    const signedIn = await session(request);
    if (!signedIn) return problemPage('This page expired.');
    const asked = await terms();
    if (asked && signedIn.user.terms !== asked.version)
      return problemPage('The beta terms were not accepted.', 400, await signOut(request));
    const response = await call(
      '/oauth2/consent',
      { accept: true, oauth_query: new URL(request.url).search.slice(1) },
      request,
    );
    const body = (await response.json().catch(() => ({}))) as { url?: string };
    if (!body.url) return problemPage('This page expired.', 400, await signOut(request));
    return redirect(body.url, forgetBrowser(request, keep(response, new Headers())));
  }

  /**
   * The way in just signed in with, sent back to the account page that asked to add it (ADR-0018). The
   * issuer joins nothing here: the account page holds the link that names its person in a cookie of
   * its own, and joins the two with joinWay after its callback checks that this is the browser that
   * asked. A link in an address joins nothing, so one sent to someone else cannot join their account.
   * The sign-in stays under way, in case the person goes on signed in to the account they already use.
   */
  async function wayAdded(
    signedIn: { session: SessionRow; user: UserRow },
    query: URLSearchParams,
  ): Promise<Response> {
    const back = new URL(query.get('redirect_uri')!);
    back.searchParams.set('state', query.get('state') ?? '');
    back.searchParams.set('way', await makeLink(signedIn.user.id));
    return redirect(back.toString(), new Headers());
  }

  /**
   * Joins the account that asked to add a way in, named by its link, with the account the way just
   * signed in to, named by the value wayAdded sent back (ADR-0018): one person, one account. Whichever
   * of the two has no brands gives up its ways in to the other and is deleted. When the way in reaches
   * an account with no brands, or the same account, the person goes back to the account page; when the
   * account that asked has no brands, as when someone new to a way in already uses CMOKit another way,
   * the person goes on signed in to the account they already use. Two accounts that both have brands
   * are not joined. The sign-in under way ends unless the person goes on with it.
   */
  async function joinWay(link: string, way: string): Promise<WayJoined> {
    const owner = await redeemLink(link);
    const reached = await redeemLink(way);
    const kept = owner ? await user(owner) : null;
    const added = reached ? await user(reached) : null;
    if (!kept || !added)
      return {
        problem: 'This page expired. Go back to your account page and add the way in again.',
      };
    const endSignIn = async () => {
      await (
        await adapter()
      ).deleteMany({ model: 'session', where: [{ field: 'userId', value: added.id }] });
    };
    if (added.id === kept.id || (await brands(added.id)).length === 0) {
      await endSignIn();
      if (added.id !== kept.id) await join(added, kept);
      return { done: 'joined' };
    }
    if ((await brands(kept.id)).length > 0) {
      await endSignIn();
      return {
        problem:
          'That sign-in already reaches another CMOKit account that has brands, so the two were not joined.',
      };
    }
    await join(kept, added);
    return { done: 'signedIn' };
  }

  /**
   * Moves every way in and every email address of an account with no brands to the account it joins,
   * and deletes it (ADR-0082). The account it joins keeps its primary address, or takes the joining
   * account's when it has none.
   */
  async function join(from: UserRow, into: UserRow): Promise<void> {
    const db = await adapter();
    await db.updateMany({
      model: 'account',
      where: [{ field: 'userId', value: from.id }],
      update: { userId: into.id },
    });
    const takesPrimary = await moveAddresses(db, from.id, into.id);
    await forget(from.id);
    if (takesPrimary) await mirror(db, into.id);
  }

  // ---- Routes ----

  const metadata = oauthProviderAuthServerMetadata(auth as never, {
    headers: { 'access-control-allow-origin': '*' },
  });

  const routes: Record<string, (request: Request) => Promise<Response> | Response> = {
    'GET /sign-in': (request) => signIn(request, new URL(request.url).searchParams),
    'POST /sign-in': chooseWay,
    'POST /code': enterCode,
    'GET /callback': returned,
    'GET /problem': problem,
    'GET /choose': chooseBrand,
    'POST /choose': choseBrand,
    'POST /terms': acceptTerms,
    'POST /new': answerNew,
    'GET /consent': consent,
    'GET /oauth2/authorize': async (request) => {
      const url = new URL(request.url);
      if (!allowedRedirect(url.searchParams.get('redirect_uri') ?? '', redirects))
        return problemPage(
          'This app sends sign-ins somewhere CMOKit does not allow, so it cannot connect.',
        );
      // Every connection may refresh its token, as a client that asks for no scope expects.
      if (!url.searchParams.get('scope')) url.searchParams.set('scope', 'offline_access');
      await ready();
      return auth.handler(new Request(url, request));
    },
    'POST /oauth2/register': async (request) => {
      const body = (await request
        .clone()
        .json()
        .catch(() => ({}))) as { redirect_uris?: unknown; application_type?: unknown };
      const uris = body.redirect_uris;
      if (
        !Array.isArray(uris) ||
        uris.length === 0 ||
        !uris.every((uri) => typeof uri === 'string' && allowedRedirect(uri, redirects))
      ) {
        return Response.json(
          {
            error: 'invalid_redirect_uri',
            error_description:
              "Redirects are allowed only to Claude's callback or a loopback address",
          },
          { status: 400 },
        );
      }
      await ready();
      // A client that comes back to a loopback address is an app on the person's own computer, such as
      // a coding agent, which is a native client (RFC 8252); Better Auth otherwise takes it for a web one.
      if (body.application_type === undefined && uris.every((uri) => uri.startsWith('http:'))) {
        const headers = new Headers(request.headers);
        headers.delete('content-length');
        return auth.handler(
          new Request(request.url, {
            method: 'POST',
            headers,
            body: JSON.stringify({ ...body, application_type: 'native' }),
          }),
        );
      }
      return auth.handler(request);
    },
    'POST /oauth2/token': async (request) => (await ready(), auth.handler(request)),
    'POST /oauth2/revoke': async (request) => (await ready(), auth.handler(request)),
    'GET /.well-known/oauth-authorization-server': async (request) => (
      await ready(),
      metadata(request)
    ),
  };

  return {
    auth,

    /** Answers the sign-in's pages and the OAuth endpoints clients use, and nothing else of Better Auth's. */
    async fetch(request: Request): Promise<Response> {
      const route = routes[`${request.method} ${new URL(request.url).pathname}`];
      if (!route) return new Response('Not found', { status: 404 });
      // A form of the sign-in's is posted only from its own pages.
      const origin = request.headers.get('origin');
      if (
        request.method === 'POST' &&
        !new URL(request.url).pathname.startsWith('/oauth2/') &&
        origin &&
        origin !== new URL(issuer).origin
      ) {
        return problemPage('This page was sent from somewhere else.', 403);
      }
      return route(request);
    },

    /** What the content server calls over its service binding to check a token for its audience. */
    async validateToken(resource: string, token: string): Promise<ValidatedToken | null> {
      const row = await (
        await adapter()
      ).findOne<{
        userId: string | null;
        referenceId: string | null;
        resources: string[] | null;
        expiresAt: Date | string;
        revoked: unknown;
      }>({
        model: 'oauthAccessToken',
        where: [{ field: 'token', value: await sha256(token) }],
      });
      if (
        !row ||
        !row.userId ||
        row.revoked ||
        new Date(row.expiresAt).getTime() <= now() ||
        !(row.resources ?? []).includes(resource)
      )
        return null;
      const person = await user(row.userId);
      if (!person) return null;
      return {
        userId: person.id,
        audience: resource,
        props: {
          person: person.id,
          customer: row.referenceId || null,
          ...(person.terms ? { terms: person.terms } : {}),
        },
      };
    },

    /** The customers a person is a user of, for a token that names none. */
    customers: async (person: string): Promise<string[]> =>
      (await brands(person)).map((b) => b.slug),

    /** The customers a person is a user of, each with the name the person gave it, for the account page. */
    brands,

    /** What the content server calls when it makes a customer for a person (ADR-0017), with the brand's name if it has one. */
    async addCustomer(person: string, customer: string, name?: string): Promise<void> {
      const db = await adapter();
      const kept = () =>
        db.findOne({
          model: 'brand',
          where: [
            { field: 'person', value: person },
            { field: 'slug', value: customer },
          ],
        });
      if (await kept()) return;
      try {
        await db.create({
          model: 'brand',
          data: { person, slug: customer, name: name ?? null, addedAt: now() },
        });
      } catch (error) {
        // An add at the same moment made the row first; the person has the brand once (#252).
        if (!(await kept())) throw error;
      }
    },

    /** Takes a customer off a person's list once they are no longer its user (HST-21); safe to repeat. */
    async removeCustomer(person: string, customer: string): Promise<void> {
      const db = await adapter();
      await db.deleteMany({
        model: 'brand',
        where: [
          { field: 'person', value: person },
          { field: 'slug', value: customer },
        ],
      });
    },

    /** Names, or renames, one of a person's customers, as they see it; false when it is not theirs. */
    async nameCustomer(person: string, customer: string, name: string): Promise<boolean> {
      const db = await adapter();
      return (
        (await db.updateMany({
          model: 'brand',
          where: [
            { field: 'person', value: person },
            { field: 'slug', value: customer },
          ],
          update: { name },
        })) > 0
      );
    },

    /** A person's primary email address, the one shown for them, or null when they have none (ADR-0082). */
    async email(person: string): Promise<string | null> {
      return (await addresses(await adapter(), person))[0] ?? null;
    },

    /** Every email address a person has proven, the primary first, for activation without a checkout (CUS-03). */
    async emails(person: string): Promise<string[]> {
      return addresses(await adapter(), person);
    },

    /** Makes one of a person's addresses their primary, for the account page; false when it is not theirs (ADR-0082). */
    async makePrimary(person: string, address: string): Promise<boolean> {
      return makePrimary(await adapter(), person, address);
    },

    /** Removes one of a person's addresses but their primary, for the account page (ADR-0082). */
    async removeAddress(person: string, address: string): Promise<boolean> {
      return removeAddress(await adapter(), person, address);
    },

    /** The Instagram account a person last signed in with, for activation by a proven handle (ADR-0048). */
    async instagram(person: string): Promise<InstagramAccount | null> {
      const metaIds = (await accounts(person))
        .filter((a) => a.providerId === 'instagram')
        .map((a) => a.accountId);
      if (metaIds.length === 0) return null;
      const rows = await (
        await adapter()
      ).findMany<{ instagramId: string; handle: string; at: number }>({
        model: 'instagramSignIn',
        where: [{ field: 'metaId', operator: 'in', value: metaIds }],
      });
      const last = rows.sort((a, b) => b.at - a.at)[0];
      return last ? { id: last.instagramId, handle: last.handle } : null;
    },

    /** The ways in a person signs in to their account with, by the identity each names, for the account page. */
    async waysIn(person: string): Promise<string[]> {
      return [
        ...(await addresses(await adapter(), person)).map((address) => `email:${address}`),
        ...(await accounts(person)).map(
          (a) => `${IDENTITY[a.providerId] ?? a.providerId}:${a.accountId}`,
        ),
      ];
    },

    /**
     * A one-time value the account page sends a signed-in person to the sign-in with, so the way in
     * they choose is added to their own account (ADR-0018). It names when it expires, and the issuer
     * keeps only its hash, with the person.
     */
    startLink: makeLink,

    /**
     * Finishes adding a way in, for the account page, once its callback has checked that the browser
     * coming back is the one that asked (ADR-0018). Each value works once.
     */
    joinWay,

    /** Forgets a person's sign-in records and every token issued to them (ADR-0053). Safe to repeat. */
    deletePerson: forget,

    /**
     * Deletes the sign-in sessions that ended more than SESSION_KEPT ago, with the IP address and browser
     * each was made from, as the privacy policy says. A session still running is never touched.
     */
    async pruneSessions(): Promise<void> {
      await (
        await adapter()
      ).deleteMany({
        model: 'session',
        where: [
          {
            field: 'expiresAt',
            operator: 'lt',
            value: new Date(now() - SESSION_KEPT).toISOString(),
          },
        ],
      });
    },

    /** Better Auth's database adapter, for reading and writing its tables directly. */
    adapter,
  };
}

export type Issuer = ReturnType<typeof createIssuer>;
