// The account page (HST-17, ADR-0041): where a person who signed in sees their CMOKit account in a
// browser, at an origin of its own such as https://app.cmokit.ai. It signs the person in through the
// same issuer as Claude does, as an OAuth client that registers by its Client ID Metadata Document,
// with PKCE and no secret, and keeps the token it gets in a cookie the page's scripts cannot read. It
// shows the account, the beta terms, the connections and the current brand context, and downloads
// everything held for the customer (HST-13). Changes are made in Claude. A user adds another brand
// here, each a customer of its own (ADR-0042), and runs the brand's own waitlist: the site addresses
// allowed to join it, the form to paste into them, and activating people one by one (ADR-0043). It
// uses the web-standard Request and Response only (ADR-0003). On a phone it is three tabs, Home,
// Waitlist and Account, each at a path of its own, and a change returns to the tab it was made on.
// Until a new creator's setup is done, Home leads them through it: naming the brand here, then the
// steps in Claude Desktop, each marked done from what the server holds. A person nobody activated is
// told so, with the way to CMOKit's waitlist. A person with several brands switches the one shown
// in one step, which a cookie of the page's keeps, and a brand's user invites someone else to it by a
// link they send, which makes whoever accepts it, signed in to their own account, a user too (HST-10,
// HST-21). A piece's upload page takes each beat's clip and a Reel's voiceover from a phone, in parts,
// into the brand's media (ADR-0059).

import { undeletable } from './brand-deletion.ts';
import { fileSize } from './size.ts';
import { connectionRows, connectPath, type Connects } from './connection-rows.ts';
import { Refusal, SECTIONS } from './customer.ts';
import type { InstagramApp } from './instagram.ts';
import type { Uploads } from './make.ts';
import { MetaError, type MetaAdsApp } from './meta.ts';
import { joinSnippet } from './join.ts';
import {
  MAX_CLIP,
  MAX_VOICE,
  UPLOAD_PART,
  clipLink,
  clipPath,
  isPlayPath,
  mediaType,
  playKey,
  playOf,
  rangeBytes,
  rangeOf,
  uploadFile,
  uploadKey,
  uploadName,
  uploadOf,
  type MediaStore,
  type UploadFor,
} from './media.ts';
import {
  connectPage,
  deletedPage,
  invitePage,
  portalPage,
  portalScript,
  SHOWN,
  signedOutPage,
  watchPage,
  wayProblemPage,
  type AccountTab,
  type AccountView,
  type Portal,
} from './pages.ts';
import { accepted, type Billing, type CustomerPages, type Terms, type Tokens } from './access.ts';
import type { CustomerCalls } from './tools.ts';

export interface AccountOptions {
  /** The account page's own origin, such as https://app.cmokit.ai. */
  origin: string;
  /**
   * Trades a code, or a refresh token, at the issuer's token endpoint for an access token and the
   * refresh token that renews it, or undefined when refused.
   */
  exchange(
    form: URLSearchParams,
  ): Promise<{ access_token: string; expires_in?: number; refresh_token?: string } | undefined>;
  /** The email address a person proved when signing in, if any. */
  email(person: string): Promise<string | null>;
  /** The Instagram handle a person last signed in with, if any, shown when they proved no address (ADR-0048). */
  handle?(person: string): Promise<string | null>;
  /** The ways in a person signs in to their account with, by the identity each names (ADR-0018). */
  waysIn?(person: string): Promise<string[]>;
  /**
   * A one-time value that sends the person to the sign-in to add another way in to their own account
   * (ADR-0018). Absent when ways in cannot be added here.
   */
  addWay?(person: string): Promise<string>;
  /**
   * Joins the account a link from addWay names with the account the way in just signed in to, named by
   * the value the sign-in sent back: into the account that asked, the other way round so the person
   * goes on signed in to the account they already use, or not, and why (ADR-0018). Each value works once.
   */
  joinWay?(
    link: string,
    way: string,
  ): Promise<{ done: 'joined' | 'signedIn' } | { problem: string }>;
  /** Makes one of a person's email addresses their primary; false when it is not theirs (ADR-0082). */
  makePrimary?(person: string, address: string): Promise<boolean>;
  /** Removes one of a person's email addresses but their primary; false when it is not theirs (ADR-0082). */
  removeAddress?(person: string, address: string): Promise<boolean>;
  /**
   * Makes another brand, a customer of its own with the person as its first user, and returns its
   * slug (ADR-0042). Absent when users cannot add brands here.
   */
  addBrand?(person: string, name: string): Promise<string>;
  /**
   * The 32-byte secret, in base64, that the key signing play links is derived from (ADR-0061). Absent,
   * no card plays a kept video, and the links on it download as before.
   */
  playSecret?: string;
  /** Every brand the person is a user of, each with the name the person gave it, if any. */
  brands?(person: string): Promise<{ slug: string; name: string | null }[]>;
  /**
   * Lists a brand among the person's brands, with the name the invite carried, once they accepted an
   * invite to it (HST-21). Absent when invites cannot be accepted here.
   */
  joinBrand?(person: string, slug: string, name: string | null): Promise<void>;
  /** Takes a brand off a person's list once another user removed them from it (HST-21). */
  dropBrand?(person: string, slug: string): Promise<void>;
  /** Names, or renames, one of the person's brands, as they see it. Absent when brands cannot be named here. */
  renameBrand?(person: string, slug: string, name: string): Promise<void>;
  /** The slug of the brand whose waitlist lets people use CMOKit itself, as CMOKit's own (ADR-0043). */
  cmokitWaitlist?: string;
  /**
   * Deletes the person's CMOKit account and everything held for them (ADR-0053); a Refusal says why
   * it cannot. Absent when accounts cannot be deleted here.
   */
  deleteAccount?(person: string): Promise<void>;
  /**
   * Deletes a brand for everyone on it and returns the slug of the person's brand to show next (HST-13,
   * HST-21); a Refusal says why it cannot. Absent when brands cannot be deleted here.
   */
  deleteBrand?(person: string, slug: string): Promise<string>;
}

/**
 * The brand the account page shows when the person picked none of theirs: the one their sign-in
 * serves, while it is still theirs. One they were removed from since is passed over for the one they
 * have now, a choice among several, or none (HST-21).
 */
async function shownBrand(
  context: AccountContext,
  checked: { person: string; customer?: string | undefined },
  mine: { slug: string }[] | undefined,
): Promise<string | undefined> {
  const served = await context.served(checked);
  if (!mine || served === undefined || mine.some((b) => b.slug === served)) return served;
  return context.served({ person: checked.person });
}

/** What the account page needs from the content server around it. */
export interface AccountContext {
  issuer: string;
  audience: string;
  tokens: Tokens;
  /** The customer a person's sign-in serves, as at the hosted MCP address, or undefined for none. */
  served(checked: { person: string; customer?: string | undefined }): Promise<string | undefined>;
  customer(
    slug: string,
  ): CustomerCalls & CustomerPages & { exportAll(): Promise<{ json: string; markdown: string }> };
  billing?: Billing | undefined;
  /** Reads the terms users accept, only when the account page shows them. */
  terms?: (() => Promise<Terms | undefined>) | undefined;
  /** The Instagram app and the slug-carrying value Meta hands back, when one is set up (ADR-0045). */
  instagram?: { app: InstagramApp; state(slug: string, token: string): string };
  /** The Meta app's ads configuration, which uses the Instagram app's callback and state (ADR-0054). */
  meta?: MetaAdsApp;
  /** The account page the package's build makes (ADR-0051); without it, the page is not served. */
  portal?: Portal;
  /** Where brands' marketing clips are kept (ADR-0058); without it, no clip is served. */
  media?: MediaStore;
}

const SESSION = '__Host-cmokit-session';
/** The refresh token that renews the session's access token when it expires, so a person stays signed in. */
const RENEW = '__Host-cmokit-renew';
/** As long as the issuer's refresh token lasts from its last use. */
const RENEW_SECONDS = 30 * 86_400;
const SIGNIN = '__Host-cmokit-signin';
const SIGNIN_SECONDS = 600;
/**
 * Holds, through the sign-in, the link that names the person adding a way in (ADR-0018). It stays in
 * this browser: the sign-in's address carries none, so only the browser that asked can finish it.
 */
const WAY = '__Host-cmokit-addway';
/** The brand the page shows, as the person last switched to it; checked against their brands each time. */
const BRAND = '__Host-cmokit-brand';
/** The changes made on a brand's page, each of whose forms names the brand the page showed (SHOWN). */
const SHOWN_FORMS: ReadonlySet<string> = new Set([
  'POST /brands/invite',
  'POST /brands/invite/cancel',
  'POST /brands/remove',
  'POST /brands/delete',
  'POST /brands/name',
  'POST /waitlist/activate',
  'POST /waitlist/sites',
  'POST /events/connect',
  'POST /events/disconnect',
  'POST /instagram/connect',
  'POST /instagram/count',
  'POST /instagram/disconnect',
  'POST /meta/connect',
  'POST /meta/disconnect',
]);
const BRAND_SECONDS = 365 * 86_400;
/** An invite the person opened, kept while they sign in to accept it. */
const INVITE = '__Host-cmokit-invite';
const INVITE_SECONDS = 3600;
/** The page a link opened before signing in, kept to go back to after it: a connect step, or a piece's upload page. */
const CONNECT = '__Host-cmokit-connect';
/**
 * The connections that have a page of their own, where a link from Claude connects or disconnects one:
 * the event platform, Instagram and the brand's Meta ad accounts (ADR-0019, ADR-0045, ADR-0054).
 */
const CONNECTS: readonly Connects[] = ['events', 'instagram', 'meta'];
const PATHS = new Set([
  '/portal.js',
  '/',
  '/waitlist',
  '/account',
  '/client.json',
  '/signin',
  '/callback',
  '/signout',
  '/export',
  '/brands',
  '/brands/name',
  '/brands/switch',
  '/brands/invite',
  '/brands/invite/cancel',
  '/brands/remove',
  '/brands/delete',
  '/invite',
  '/waitlist/activate',
  '/waitlist/sites',
  '/events/connect',
  '/events/disconnect',
  '/instagram/connect',
  '/instagram/count',
  '/instagram/disconnect',
  '/meta/connect',
  '/meta/disconnect',
  '/account/delete',
  '/ways',
  '/emails/primary',
  '/emails/remove',
  '/upload',
  '/upload/start',
  '/upload/part',
  '/upload/done',
  '/upload/abort',
  '/upload/view',
  '/upload/ask',
  '/upload/text',
  '/upload/use',
]);
/** The upload page's calls from its own script, each answered in JSON (ADR-0059). */
const UPLOADS = [
  'POST /upload/start',
  'PUT /upload/part',
  'POST /upload/done',
  'POST /upload/abort',
  'GET /upload/view',
  'POST /upload/ask',
  'POST /upload/text',
  'POST /upload/use',
];
const PIECE = /^[a-z0-9]{1,40}$/;
/** The most parts an upload takes: its largest file, in parts. */
const MAX_PARTS = Math.ceil(MAX_CLIP / UPLOAD_PART);
const SLUG = /^[a-z0-9][a-z0-9-]{0,62}$/;
const TOKEN = /^[A-Za-z0-9_-]{32}$/;
const BRAND_NAME = /^[\p{L}\p{N}][\p{L}\p{N} .&'-]{0,59}$/u;

/** Whether a path is the account page's; every other path falls through to the content server. */
export function isAccountPath(pathname: string): boolean {
  return PATHS.has(pathname) || clipPath(pathname) !== undefined || isPlayPath(pathname);
}

export async function handleAccount(
  request: Request,
  url: URL,
  account: AccountOptions,
  context: AccountContext,
): Promise<Response> {
  // A session renewed on the way keeps its new cookies, whatever the page answers.
  const renewed: string[] = [];
  const response = await serveAccount(request, url, account, context, renewed);
  if (renewed.length === 0) return response;
  const out = new Response(response.body, response);
  for (const value of renewed) out.headers.append('set-cookie', value);
  return out;
}

/** The session's cookies for a token: the access token for as long as it lasts, and the refresh token that renews it. */
function sessionCookies(token: {
  access_token: string;
  expires_in?: number;
  refresh_token?: string;
}): string[] {
  return [
    cookie(SESSION, token.access_token, token.expires_in ?? 3600),
    ...(token.refresh_token ? [cookie(RENEW, token.refresh_token, RENEW_SECONDS)] : []),
  ];
}

async function serveAccount(
  request: Request,
  url: URL,
  account: AccountOptions,
  context: AccountContext,
  renewed: string[],
): Promise<Response> {
  const clientId = `${account.origin}/client.json`;
  const redirectUri = `${account.origin}/callback`;
  const route = `${request.method} ${url.pathname}`;

  if (route === 'GET /client.json') {
    return Response.json({
      client_id: clientId,
      client_name: 'CMOKit account',
      client_uri: account.origin,
      redirect_uris: [redirectUri],
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
    });
  }

  if (route === 'GET /portal.js') {
    // The page's script names its own version in its address, so it is cached for good.
    if (!context.portal) return new Response('Not found', { status: 404 });
    return new Response(context.portal.script, {
      headers: {
        'content-type': 'text/javascript; charset=utf-8',
        'cache-control':
          url.search === portalScript(context.portal).slice('/portal.js'.length)
            ? 'public, max-age=31536000, immutable'
            : 'no-cache',
        'x-content-type-options': 'nosniff',
      },
    });
  }

  // A kept video from a signed link on the card that shows it, which no session cookie reaches, so it
  // needs no sign-in: it plays inline, a range at a time, or opens on a page of its own (ADR-0061).
  if ((request.method === 'GET' || request.method === 'HEAD') && isPlayPath(url.pathname)) {
    const { media } = context;
    const playing =
      media && account.playSecret
        ? await playOf(url, await playKey(account.playSecret))
        : undefined;
    // A video that is gone, as one deleted with its piece, gets the page that says so, not a player
    // with nothing to play.
    if (media && playing?.page === 'watch')
      return watchPage(
        (await stillKept(media, playing.key))
          ? `${account.origin}/play/${playing.key}?e=${url.searchParams.get('e')}&s=${url.searchParams.get('s')}`
          : undefined,
      );
    if (media && playing)
      return playMedia(
        request,
        media,
        playing.key,
        url.searchParams.get('dl') === '1',
        SHARED.signed,
      );
    if (url.pathname.startsWith('/watch/')) return watchPage(undefined);
    return new Response('Not found', { status: 404, headers: { 'cache-control': 'no-store' } });
  }

  /**
   * Sends the browser to the issuer's sign-in; `adding` makes it a sign-in that adds a way in, or an
   * email address, to the person's account, which the callback finishes (ADR-0018, ADR-0082).
   */
  const signIn = async (adding?: 'way' | 'email', ...also: string[]): Promise<Response> => {
    const state = random(16);
    const verifier = random(32);
    const authorize = new URL(`${context.issuer.replace(/\/$/, '')}/oauth2/authorize`);
    for (const [name, value] of Object.entries({
      response_type: 'code',
      client_id: clientId,
      redirect_uri: redirectUri,
      state,
      code_challenge: await challenge(verifier),
      code_challenge_method: 'S256',
      resource: context.audience,
      ...(adding ? { add_way: '1' } : {}),
      ...(adding === 'email' ? { add_email: '1' } : {}),
    }))
      authorize.searchParams.set(name, value);
    const response = redirect(
      authorize.toString(),
      cookie(SIGNIN, `${state}.${verifier}`, SIGNIN_SECONDS),
    );
    for (const value of also) response.headers.append('set-cookie', value);
    return response;
  };

  if (route === 'GET /signin') return signIn();

  if (route === 'GET /callback') {
    const [state, verifier] = (readCookie(request, SIGNIN) ?? '').split('.');
    // A way in added from the account page: joined only here, where the state shows this is the browser
    // that asked, with the link this browser alone kept (ADR-0018).
    const way = url.searchParams.get('way');
    if (way !== null) {
      const link = readCookie(request, WAY);
      const ended = [cookie(SIGNIN, '', 0), cookie(WAY, '', 0)];
      if (!state || !link || !account.joinWay || url.searchParams.get('state') !== state)
        return redirect('/signin', ...ended);
      const joined = await account.joinWay(link, way);
      if ('problem' in joined) return wayProblemPage(joined.problem, ended);
      // Joined the other way round: the person goes on signed in to the account they already use.
      if (joined.done === 'signedIn') return signIn(undefined, cookie(WAY, '', 0));
      return redirect('/', ...ended);
    }
    // The person refused the sign-in, as its Cancel does, so it ends here rather than starting
    // again (ADR-0078): a person still signed in goes back to their account, anyone else is told
    // they are signed out, with the way to sign in again.
    if (
      url.searchParams.get('error') === 'access_denied' &&
      state &&
      url.searchParams.get('state') === state
    ) {
      const ended = [cookie(SIGNIN, '', 0), cookie(WAY, '', 0)];
      if (readCookie(request, SESSION) || readCookie(request, RENEW))
        return redirect('/', ...ended);
      const response = signedOutPage();
      for (const value of ended) response.headers.append('set-cookie', value);
      return response;
    }
    const code = url.searchParams.get('code');
    if (!state || !verifier || !code || url.searchParams.get('state') !== state)
      return redirect('/signin', cookie(SIGNIN, '', 0));
    const token = await account.exchange(
      new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        redirect_uri: redirectUri,
        client_id: clientId,
        code_verifier: verifier,
        resource: context.audience,
      }),
    );
    if (!token) return redirect('/signin', cookie(SIGNIN, '', 0));
    // A person who opened an invite, a connect step or an upload page before signing in goes back to it.
    const step = keptPath(readCookie(request, CONNECT));
    const headers = new Headers({
      location: readCookie(request, INVITE) ? '/invite' : (step ?? '/'),
    });
    headers.append('set-cookie', cookie(SIGNIN, '', 0));
    if (step) headers.append('set-cookie', cookie(CONNECT, '', 0));
    for (const value of sessionCookies(token)) headers.append('set-cookie', value);
    return new Response(null, { status: 302, headers });
  }

  if (route === 'POST /signout') {
    const response = signedOutPage();
    response.headers.append('set-cookie', cookie(SESSION, '', 0));
    response.headers.append('set-cookie', cookie(RENEW, '', 0));
    return response;
  }

  // An invite link: kept in a cookie, so that it survives signing in, then shown to accept (HST-21).
  if (route === 'GET /invite' && url.searchParams.has('t')) {
    const value = `${url.searchParams.get('b') ?? ''}.${url.searchParams.get('t') ?? ''}`;
    return redirect(
      '/invite',
      cookie(INVITE, invited(value) ? value : '', invited(value) ? INVITE_SECONDS : 0),
    );
  }

  const changes = [
    'POST /brands',
    'POST /brands/name',
    'POST /brands/switch',
    'POST /brands/invite',
    'POST /brands/invite/cancel',
    'POST /brands/remove',
    'POST /brands/delete',
    'POST /invite',
    'POST /waitlist/activate',
    'POST /waitlist/sites',
    'POST /events/connect',
    'POST /events/disconnect',
    'POST /instagram/connect',
    'POST /instagram/count',
    'POST /instagram/disconnect',
    'POST /meta/connect',
    'POST /meta/disconnect',
    'POST /account/delete',
    'POST /ways',
    'POST /emails/primary',
    'POST /emails/remove',
    ...UPLOADS.filter((r) => !r.startsWith('GET ')),
  ].includes(route);
  const tab = (
    {
      'GET /': 'home',
      'GET /waitlist': 'waitlist',
      'GET /account': 'account',
      'GET /brands/delete': 'delete',
    } as Record<string, AccountTab>
  )[route];
  // A connection's page: the link account_status gives to connect or disconnect it, naming the brand.
  const connecting = (
    {
      'GET /events/connect': 'events',
      'GET /instagram/connect': 'instagram',
      'GET /meta/connect': 'meta',
    } as Record<string, Connects>
  )[route];
  // A brand's marketing clip, from the link on its beat (ADR-0058).
  const clip = request.method === 'GET' ? clipPath(url.pathname) : undefined;
  // A piece's upload page, from the link on its make card (ADR-0059).
  const uploading = route === 'GET /upload';
  if (
    !tab &&
    !connecting &&
    !clip &&
    !uploading &&
    route !== 'GET /export' &&
    route !== 'GET /invite' &&
    !changes &&
    !UPLOADS.includes(route)
  )
    return new Response('Not found', { status: 404 });
  // A change comes only from the account page's own forms; the session cookie is SameSite=Lax too. The
  // pages' referrer policy is same-origin, because under no-referrer Safari sends a form's Origin as
  // "null", which refused every change made from an iPhone.
  if (changes && request.headers.get('origin') !== account.origin) {
    if (UPLOADS.includes(route))
      return problem(
        'This upload has to be made from the upload page. Reload it and try again.',
        403,
      );
    return new Response(
      'This change has to be made from your account page. Go back to it, reload it and try again.',
      {
        status: 403,
        headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' },
      },
    );
  }

  const session = readCookie(request, SESSION);
  let checked = session ? await context.tokens.check(session) : undefined;
  if (checked && checked.audience !== context.audience) checked = undefined;
  // An access token that expired is renewed with the refresh token, without signing in again.
  const renew = checked ? undefined : readCookie(request, RENEW);
  if (renew) {
    const token = await account.exchange(
      new URLSearchParams({
        grant_type: 'refresh_token',
        refresh_token: renew,
        client_id: clientId,
        resource: context.audience,
      }),
    );
    const fresh = token ? await context.tokens.check(token.access_token) : undefined;
    if (token && fresh && fresh.audience === context.audience) {
      checked = fresh;
      renewed.push(...sessionCookies(token));
    } else {
      renewed.push(cookie(RENEW, '', 0));
    }
  }
  if (!checked) {
    // The upload page's script is told, so it can say to sign in again.
    if (UPLOADS.includes(route))
      return problem('You were signed out. Reload this page to sign in again.', 401);
    // A connect step or an upload page opened before signing in is kept, so that signing in comes back to it.
    const b = url.searchParams.get('b') ?? '';
    const kept = connecting
      ? `${connecting}.${b}`
      : uploading
        ? `upload.${b}.${url.searchParams.get('p') ?? ''}`
        : '';
    if (keptPath(kept)) return signIn(undefined, cookie(CONNECT, kept, SIGNIN_SECONDS));
    return redirect('/signin', cookie(SESSION, '', 0));
  }

  // A clip goes only to a user of its brand, as a download, so a phone saves it to Photos or Files.
  if (clip) {
    if (!context.media || !(await context.customer(clip.brand).isUser(checked.person)))
      return new Response('Not found', { status: 404, headers: { 'cache-control': 'no-store' } });
    // A download unless the link asks to play it, as the upload page does to show a clip sent before.
    return playMedia(request, context.media, clip.key, !url.searchParams.has('play'), SHARED.own);
  }

  // A piece's upload page, and its script's calls, for a user of the brand alone (ADR-0059).
  if (uploading || UPLOADS.includes(route)) {
    const { media } = context;
    if (!media)
      return uploading
        ? new Response('Not found', { status: 404 })
        : problem('This server keeps no clips.', 404);
    if (uploading) return uploadPage(url, checked.person, account, context);
    return uploadCall(request, url, route, checked.person, account.origin, context, media);
  }

  // Adding a way in, or an email address, goes through the sign-in, which adds it to this person's
  // account (ADR-0018, ADR-0082).
  if (route === 'POST /ways') {
    if (!account.addWay || !account.joinWay) return new Response('Not found', { status: 404 });
    const adding = (await request.formData()).get('kind') === 'email' ? 'email' : 'way';
    return signIn(adding, cookie(WAY, await account.addWay(checked.person), SIGNIN_SECONDS));
  }

  // The person's email addresses: one made their primary, or one but the primary removed (ADR-0082).
  if (route === 'POST /emails/primary' || route === 'POST /emails/remove') {
    if (!account.makePrimary || !account.removeAddress)
      return new Response('Not found', { status: 404 });
    const typed = (await request.formData()).get('address');
    const address = typeof typed === 'string' ? typed : '';
    if (route === 'POST /emails/primary') await account.makePrimary(checked.person, address);
    else await account.removeAddress(checked.person, address);
    return seeOther('/account');
  }

  // Deleting the account comes before finding the brand to show, which could make one (ADR-0053).
  if (route === 'POST /account/delete') {
    if (!account.deleteAccount) return new Response('Not found', { status: 404 });
    const form = await request.formData();
    const back = form.get('from') === 'account' ? '/account' : '/';
    if (!confirmed(form)) return seeOther(`${back}?delete=unconfirmed`);
    const refused = await account.deleteAccount(checked.person).then(
      () => false,
      (error) => {
        if (error instanceof Refusal || (error as Error).name === 'Refusal') return true;
        throw error;
      },
    );
    if (refused) return seeOther(`${back}?delete=refused`);
    const response = deletedPage();
    response.headers.append('set-cookie', cookie(SESSION, '', 0));
    response.headers.append('set-cookie', cookie(RENEW, '', 0));
    return response;
  }

  // Accepting an invite: the person sees which brand first, and joins it with a button (HST-21).
  if (route === 'GET /invite' || route === 'POST /invite') {
    const value = readCookie(request, INVITE) ?? '';
    if (!account.joinBrand || !invited(value)) return invitePage({ kind: 'gone' });
    const [slug = '', token = ''] = value.split('.');
    const invitedTo = context.customer(slug);
    if (route === 'GET /invite') {
      const found = await invitedTo.inviteFor(token);
      if (!found) return invitePage({ kind: 'gone' }, cookie(INVITE, '', 0));
      if (await invitedTo.isUser(checked.person))
        return switchTo(slug, '/?invite=already', cookie(INVITE, '', 0));
      return invitePage({ kind: 'ask', name: found.name });
    }
    const joined = await invitedTo.inviteAccept(token, checked.person);
    if (!joined) return invitePage({ kind: 'gone' }, cookie(INVITE, '', 0));
    await account.joinBrand(checked.person, slug, joined.name);
    return switchTo(slug, '/?invite=joined', cookie(INVITE, '', 0));
  }

  // The brand the page shows: the one the person switched to, while it is still theirs, or the one
  // their sign-in serves.
  const mine = account.brands ? await account.brands(checked.person) : undefined;
  if (route === 'POST /brands/switch') {
    const to = String((await request.formData()).get('brand') ?? '');
    if (!mine?.some((b) => b.slug === to) || !(await context.customer(to).isUser(checked.person)))
      return seeOther('/account?brand=unknown');
    return switchTo(to, '/?brand=switched');
  }
  // A connection's page shows the brand its link names, while it is the person's, and makes it the one shown.
  if (connecting) {
    const to = url.searchParams.get('b') ?? '';
    const offered =
      connecting === 'events' ||
      (connecting === 'meta' ? context.instagram && context.meta : context.instagram);
    const theirs =
      SLUG.test(to) &&
      (mine ? mine.some((b) => b.slug === to) : (await context.served(checked)) === to);
    if (!offered || !theirs || !(await context.customer(to).isUser(checked.person)))
      return seeOther('/');
    const connection = await context.customer(to).connection(connecting);
    const name = mine?.find((b) => b.slug === to)?.name ?? null;
    return connectPage(
      { vendor: connecting, slug: to, name, label: connection.label, connected: connection.name },
      cookie(BRAND, to, BRAND_SECONDS),
    );
  }
  // A change acts on the brand the page it came from showed, which its form names, never on the one
  // the cookie names now: another tab may have switched it since.
  const named = SHOWN_FORMS.has(route) ? (await request.clone().formData()).get(SHOWN) : null;
  const picked = SHOWN_FORMS.has(route)
    ? typeof named === 'string'
      ? named
      : ''
    : readCookie(request, BRAND);
  const slug =
    picked && mine?.some((b) => b.slug === picked)
      ? picked
      : await shownBrand(context, checked, mine);
  if (SHOWN_FORMS.has(route) && slug !== picked) return seeOther('/account?brand=unknown');
  const customer = slug === undefined ? undefined : context.customer(slug);
  // Any user deletes a brand for everyone on it, once they typed delete, and is shown their next one.
  // It comes before the check that they are a user, so a delete cut short after the brand was erased
  // is finished by deleting again.
  if (route === 'POST /brands/delete') {
    if (!customer || slug === undefined || !account.deleteBrand)
      return new Response('Not found', { status: 404 });
    if (!confirmed(await request.formData()))
      return seeOther('/brands/delete?step=confirm&delete=unconfirmed');
    const name = mine?.find((b) => b.slug === slug)?.name ?? null;
    const next = await account.deleteBrand(checked.person, slug).catch((error) => {
      if (error instanceof Refusal || (error instanceof Error && error.name === 'Refusal'))
        return undefined;
      throw error;
    });
    if (next === undefined) return seeOther('/account?brand=undeletable');
    if (!context.portal)
      return new Response('This deployment has no account page built.', { status: 503 });
    const response = portalPage(
      context.portal,
      {
        email: await account.email(checked.person),
        deleted: { name, next: mine?.find((b) => b.slug === next)?.name ?? null },
      },
      'deleted',
    );
    response.headers.append('set-cookie', cookie(BRAND, next, BRAND_SECONDS));
    return response;
  }

  if (customer && !(await customer.isUser(checked.person)))
    return new Response('This account is not a user of this customer.', { status: 403 });

  if (route === 'POST /brands/invite') {
    if (!customer || slug === undefined || !account.joinBrand)
      return new Response('Not found', { status: 404 });
    const name = mine?.find((b) => b.slug === slug)?.name ?? null;
    const token = await customer.inviteCreate(checked.person, name);
    if (!context.portal)
      return new Response('This deployment has no account page built.', { status: 503 });
    const view: AccountView = {
      email: await account.email(checked.person),
      invite: { name, link: `${account.origin}/invite?b=${slug}&t=${token}` },
    };
    return portalPage(context.portal, view, 'invite');
  }

  // Any user of a brand cancels an invite to it, or removes another user from it (HST-21).
  if (route === 'POST /brands/invite/cancel') {
    if (!customer || !account.joinBrand) return new Response('Not found', { status: 404 });
    const id = String((await request.formData()).get('invite') ?? '');
    return seeOther(
      (await customer.inviteCancel(checked.person, id))
        ? '/account?invite=cancelled'
        : '/account?invite=gone',
    );
  }
  if (route === 'POST /brands/remove') {
    if (!customer || slug === undefined || !account.joinBrand)
      return new Response('Not found', { status: 404 });
    const person = String((await request.formData()).get('person') ?? '');
    const removed = await customer.userRemove(checked.person, person).catch((error) => {
      if (error instanceof Refusal || (error as Error).name === 'Refusal') return undefined;
      throw error;
    });
    if (removed === undefined) return seeOther('/account?people=refused');
    if (removed) await account.dropBrand?.(person, slug);
    return seeOther('/account?people=removed');
  }

  if (route === 'POST /brands') {
    if (!customer || !account.addBrand) return new Response('Not found', { status: 404 });
    const name = String((await request.formData()).get('name') ?? '').trim();
    if (!BRAND_NAME.test(name)) return seeOther('/account?brand=invalid');
    // The page shows the new brand at once, where its setup starts.
    return switchTo(await account.addBrand(checked.person, name), '/?brand=added');
  }

  if (route === 'POST /brands/name') {
    if (!customer || slug === undefined || !account.renameBrand)
      return new Response('Not found', { status: 404 });
    const form = await request.formData();
    const name = String(form.get('name') ?? '').trim();
    // Naming a new brand is a step of its setup, on Home; renaming one is on Account.
    const home = form.get('from') === 'home';
    if (!BRAND_NAME.test(name))
      return seeOther(home ? '/?brand=invalid' : '/account?brand=invalid');
    await account.renameBrand(checked.person, slug, name);
    return seeOther(home ? '/?brand=named' : '/account?brand=renamed');
  }

  if (route === 'POST /waitlist/activate') {
    if (!customer) return new Response('Not found', { status: 404 });
    const email = String((await request.formData()).get('email') ?? '').trim();
    const found = await customer.waitlistActivate(email).then(
      (r) => (r.found ? 'done' : 'missing'),
      (error) => {
        if (error instanceof Refusal || (error as Error).name === 'Refusal') return 'declined';
        throw error;
      },
    );
    return seeOther(`/waitlist?activated=${found}`);
  }

  if (route === 'POST /waitlist/sites') {
    if (!customer) return new Response('Not found', { status: 404 });
    const sites = String((await request.formData()).get('sites') ?? '').split(/[\s,]+/);
    const saved = await customer.waitlistSetSites(sites).then(
      () => true,
      (error) => {
        if (error instanceof Refusal) return false;
        throw error;
      },
    );
    return seeOther(`/waitlist?sites=${saved ? 'saved' : 'invalid'}`);
  }

  if (route === 'POST /events/connect') {
    if (!customer || slug === undefined) return new Response('Not found', { status: 404 });
    return seeOther(
      await customer.eventsLink(checked.person, `${account.origin}/customers/${slug}`),
    );
  }

  if (route === 'POST /events/disconnect') {
    if (!customer) return new Response('Not found', { status: 404 });
    await customer.eventsDisconnect();
    return seeOther('/?events=disconnected');
  }

  if (route === 'POST /instagram/connect') {
    const { instagram } = context;
    if (!customer || slug === undefined || !instagram)
      return new Response('Not found', { status: 404 });
    const token = await customer.instagramStart(checked.person);
    return seeOther(instagram.app.loginUrl(instagram.state(slug, token)), startedCookie(token));
  }

  if (route === 'POST /instagram/count') {
    if (!customer || !context.instagram) return new Response('Not found', { status: 404 });
    const counted = await customer.instagramCount().then(
      () => true,
      (error) => {
        if (
          error instanceof Refusal ||
          error instanceof MetaError ||
          (error as Error).name === 'Refusal'
        )
          return false;
        throw error;
      },
    );
    return seeOther(`/waitlist?instagram=${counted ? 'counted' : 'failed'}`);
  }

  if (route === 'POST /instagram/disconnect') {
    if (!customer || !context.instagram) return new Response('Not found', { status: 404 });
    await customer.instagramDisconnect();
    return seeOther('/?instagram=disconnected');
  }

  if (route === 'POST /meta/connect') {
    const { instagram, meta } = context;
    if (!customer || slug === undefined || !instagram || !meta)
      return new Response('Not found', { status: 404 });
    const token = await customer.instagramStart(checked.person, 'ads');
    return seeOther(meta.loginUrl(instagram.state(slug, token)), startedCookie(token));
  }

  if (route === 'POST /meta/disconnect') {
    if (!customer || !context.meta) return new Response('Not found', { status: 404 });
    await customer.metaDisconnect();
    return seeOther('/?meta=disconnected');
  }

  if (route === 'GET /export') {
    if (!customer) return new Response('This account holds nothing yet.', { status: 404 });
    const { json } = await customer.exportAll();
    return new Response(json, {
      headers: {
        'content-type': 'application/json; charset=utf-8',
        'content-disposition': 'attachment; filename="cmokit-export.json"',
        'cache-control': 'no-store',
      },
    });
  }

  const email = await account.email(checked.person);
  const handle = email || !account.handle ? null : await account.handle(checked.person);
  const shown = notice(url);
  const view: AccountView = {
    email,
    ...(handle ? { handle } : {}),
    ...(shown ? { notice: shown } : {}),
  };
  if (account.waysIn) {
    const instagram = account.handle ? await account.handle(checked.person) : null;
    const names = await account.waysIn(checked.person);
    view.emails = names
      .filter((name) => name.startsWith('email:'))
      .map((name) => ({ address: wayLabel(name), primary: wayLabel(name) === email }));
    view.ways = names
      .filter((name) => !name.startsWith('email:'))
      .map((name) => wayLabel(name, instagram));
    view.addWay = Boolean(account.addWay && account.joinWay);
    view.editEmails = account.makePrimary !== undefined && account.removeAddress !== undefined;
    const [only] = names;
    if (only && names.length === 1) view.alone = wayLabel(only);
  }
  // A user of CMOKit's own brand cannot delete it from here, so the page offers them no delete.
  if (account.deleteAccount && !(slug !== undefined && slug === account.cmokitWaitlist))
    view.deletable = true;
  if (!customer && !context.billing) {
    // Nobody activated this person: CMOKit's own waitlist is where they can be (ADR-0043).
    const sites = account.cmokitWaitlist
      ? await context.customer(account.cmokitWaitlist).waitlistSites()
      : [];
    view.join = sites[0] ?? null;
  }
  if (customer && slug !== undefined) {
    const base = `${account.origin}/customers/${slug}`;
    const brand = await customer.brandRead();
    const today = new Date().toISOString().slice(0, 10);
    const events = await customer.connection('events');
    const brandInstagram = context.instagram ? await customer.instagramAccount() : undefined;
    const ads = context.meta ? await customer.metaAds() : undefined;
    const customerView: NonNullable<AccountView['customer']> = {
      access: await customer.access(),
      connections: connectionRows({
        ...(brandInstagram !== undefined
          ? {
              instagram: { handle: brandInstagram?.username ?? null },
            }
          : {}),
        ...(ads !== undefined
          ? {
              meta: { adAccounts: ads ? ads.adAccounts.map((a) => a.name) : null },
            }
          : {}),
        events: { label: events.label, name: events.name },
      }),
      brand: {
        version: brand.version,
        at: brand.at,
        sections: SECTIONS.filter((s) => brand.context.sections[s]).map((s) => ({
          title: s.replace('_', ' '),
          text: brand.context.sections[s] ?? '',
        })),
        offers: brand.context.offers.map((o) => o.name),
      },
      slug,
      addBrand: account.addBrand !== undefined,
      brands: account.brands ? await account.brands(checked.person) : [{ slug, name: null }],
      rename: account.renameBrand !== undefined,
      invite: account.joinBrand !== undefined,
    };
    // Deleting a brand is offered on any but the person's last one and CMOKit's own.
    if (
      account.deleteBrand &&
      !undeletable(
        slug,
        customerView.brands.map((b) => b.slug),
        account.cmokitWaitlist,
      )
    )
      customerView.deletable = true;
    if (account.joinBrand) {
      const label = async (person: string): Promise<string> => {
        const email = await account.email(person);
        if (email) return email;
        const instagram = account.handle ? await account.handle(person) : null;
        return instagram ? `@${instagram}` : 'Someone with no email or Instagram on file';
      };
      const labels = new Map<string, string>();
      for (const person of await customer.users()) labels.set(person, await label(person));
      customerView.people = {
        users: [...labels].map(([person, shown]) => ({
          person,
          label: shown,
          you: person === checked.person,
        })),
        invites: (await customer.invites()).map((i) => ({
          id: i.id,
          by: labels.get(i.invitedBy) ?? 'Someone no longer here',
          expires: i.expires,
        })),
      };
    }
    view.customer = customerView;
    customerView.waitlist = {
      people: await customer.waitlistList(),
      sites: await customer.waitlistSites(),
      snippet: joinSnippet(`${account.origin}/join/${slug}`),
      grantsCmokit: slug === account.cmokitWaitlist,
      ...(brandInstagram !== undefined ? { instagram: brandInstagram } : {}),
    };
    customerView.setup = {
      claude: await customer.claudeConnected(checked.person),
      measured: (await customer.funnelRead({ from: today, to: today })).counting_since !== null,
      planned: (await customer.piecesList()).length > 0,
      home: account.origin,
      connector: context.audience,
    };
    const { billing } = context;
    const terms = await context.terms?.();
    if (terms) {
      customerView.terms = (await accepted(customer, checked, terms))
        ? { accepted: true, version: terms.version, url: terms.url }
        : {
            accepted: false,
            version: terms.version,
            url: terms.url,
            link: `${base}/terms?t=${(await customer.termsLink(checked.person)).token}`,
          };
    }
    const held = billing ? await customer.billing() : undefined;
    if (billing && held)
      customerView.manage = await billing.portal(held, `${account.origin}/`).catch(() => undefined);
  }
  if (tab === 'delete') {
    if (!view.customer?.deletable) return seeOther('/account?brand=undeletable');
    view.deleting = url.searchParams.get('step') === 'confirm' ? 'confirm' : 'ask';
  }
  if (!context.portal)
    return new Response(
      "This deployment has no account page built. Run the content package's build and hand the server its portal.",
      { status: 503, headers: { 'content-type': 'text/plain; charset=utf-8' } },
    );
  return portalPage(context.portal, view, tab ?? 'home');
}

/** The line the page shows after a change, from the address its form sent the person back to. */
function notice(url: URL): AccountView['notice'] {
  const info = (text: string) => ({ text, tone: 'info' as const });
  const error = (text: string) => ({ text, tone: 'error' as const });
  const brand = url.searchParams.get('brand');
  if (brand === 'renamed') return info('Brand renamed.');
  if (brand === 'named') return info('Brand named.');
  if (brand === 'added')
    return info(
      'Your new brand is ready, and this page now shows it. To work on it in Claude, reconnect CMOKit there and choose it.',
    );
  if (brand === 'switched')
    return info(
      'This page now shows this brand. Claude keeps the brand you chose when you connected it.',
    );
  if (brand === 'unknown') return error('That brand is not one of yours.');
  if (brand === 'undeletable')
    return error("Nothing was deleted. This brand can't be deleted here.");
  const invite = url.searchParams.get('invite');
  if (invite === 'joined') return info('You joined this brand, and this page now shows it.');
  if (invite === 'already')
    return info('You are already a user of this brand, so this page now shows it.');
  if (invite === 'cancelled') return info('Invite cancelled. Its link no longer works.');
  if (invite === 'gone') return error('That invite was already used, expired or cancelled.');
  const people = url.searchParams.get('people');
  if (people === 'removed')
    return info('Removed. They no longer have this brand, here or in Claude.');
  if (people === 'refused') return error('You can only remove someone else from a brand of yours.');
  if (brand === 'invalid')
    return error("A brand name is 1 to 60 letters, numbers, spaces and . & ' -.");
  const activated = url.searchParams.get('activated');
  if (activated === 'done')
    return info('Activated. CMOKit sends no email yet, so tell them yourself.');
  if (activated === 'missing') return error('That address is not on the waitlist.');
  if (activated === 'declined')
    return error('That person was declined. Restore them in Claude before activating them.');
  if (url.searchParams.get('events') === 'disconnected')
    return info('Disconnected. CMOKit no longer holds its key.');
  const meta = url.searchParams.get('meta');
  if (meta === 'connected') return info('Meta ads connected.');
  if (meta === 'disconnected')
    return info('Meta ads disconnected. Your ad accounts at Meta are unchanged.');
  if (meta === 'failed')
    return error('Meta could not share your ad accounts. Connect Meta ads again.');
  const instagram = url.searchParams.get('instagram');
  if (instagram === 'connected') return info('Instagram connected.');
  if (instagram === 'disconnected') return info('Instagram disconnected.');
  if (instagram === 'counted') return info('Comments counted, and the waitlist is ranked again.');
  if (instagram === 'failed')
    return error(
      'Instagram could not be read. Connect your Instagram account again, then count again.',
    );
  const deleted = url.searchParams.get('delete');
  if (deleted === 'unconfirmed')
    return error('Nothing was deleted. Type delete in the box to confirm.');
  if (deleted === 'refused')
    return error("This account runs CMOKit's own waitlist, so it cannot be deleted here.");
  const sites = url.searchParams.get('sites');
  if (sites === 'saved') return info('Site addresses saved.');
  if (sites === 'invalid')
    return error(
      'Each site address must be an https address, such as https://example.com, and there can be at most 10.',
    );
  return undefined;
}

/** Whether a value names a brand and an invite's token, as an invite link carries them. */

/** The account page's path for a piece's upload page: the link piece_make gives (ADR-0059). */
function uploadPath(slug: string, piece: string): string {
  return `/upload?b=${slug}&p=${piece}`;
}

/**
 * The path to go back to after signing in, from the kept value, when well formed: `<vendor>.<brand>`
 * for a connect step, or `upload.<brand>.<piece>` for an upload page.
 */
function keptPath(value: string | undefined): string | undefined {
  const [what, slug, piece, more] = (value ?? '').split('.');
  if (more !== undefined || !SLUG.test(slug ?? '')) return undefined;
  if (what === 'upload') return PIECE.test(piece ?? '') ? uploadPath(slug!, piece!) : undefined;
  return piece === undefined && (CONNECTS as readonly string[]).includes(what ?? '')
    ? connectPath(what as Connects, slug!)
    : undefined;
}

/**
 * The card an upload page opens on, from its link: `beat=N` for a beat's, `step=voice` for the
 * voiceover's, else the first beat still without a clip (the voiceover's when all have one).
 */
function openAt(url: URL, found: Uploads): number {
  const voice = found.voice ? found.beats.length : -1;
  if (url.searchParams.get('step') === 'voice' && voice >= 0) return voice;
  const beat = Number(url.searchParams.get('beat'));
  const named = found.beats.findIndex((b) => b.beat === beat);
  if (named >= 0) return named;
  const open = found.beats.findIndex((b) => !b.open);
  return open >= 0 ? open : Math.max(voice, 0);
}

/** A piece's upload page, for a user of the brand its link names; it shows that brand from now on. */
async function uploadPage(
  url: URL,
  person: string,
  account: AccountOptions,
  context: AccountContext,
): Promise<Response> {
  const slug = url.searchParams.get('b') ?? '';
  const id = url.searchParams.get('p') ?? '';
  if (!SLUG.test(slug) || !PIECE.test(id) || !(await context.customer(slug).isUser(person)))
    return seeOther('/');
  if (!context.portal)
    return new Response('This deployment has no account page built.', { status: 503 });
  const email = await account.email(person);
  const view: AccountView = { email };
  const name =
    (account.brands ? await account.brands(person) : []).find((b) => b.slug === slug)?.name ?? null;
  const found = await context
    .customer(slug)
    .pieceUploads(id)
    .catch((error) => {
      if (error instanceof Refusal || (error as Error).name === 'Refusal')
        return (error as Error).message;
      throw error;
    });
  if (typeof found === 'string') view.notice = { text: found, tone: 'error' };
  else
    view.upload = {
      ...found,
      brand: { slug, name },
      part: UPLOAD_PART,
      maxClip: MAX_CLIP,
      maxVoice: MAX_VOICE,
      at: openAt(url, found),
    };
  const response = portalPage(context.portal, view, 'upload');
  response.headers.append('set-cookie', cookie(BRAND, slug, BRAND_SECONDS));
  return response;
}

/**
 * The upload page's calls (ADR-0059). start checks the person is a user of the brand, the piece takes
 * the file and its type and size are kept, and starts an upload in parts under the brand's media; part
 * sends one part; done completes it and puts the file on its beat, or keeps it as the voiceover, and
 * deletes the file it replaced; abort drops an upload left unfinished. Every call names the upload by
 * its key, whose brand the person must be a user of.
 */
async function uploadCall(
  request: Request,
  url: URL,
  route: string,
  person: string,
  origin: string,
  context: AccountContext,
  media: MediaStore,
): Promise<Response> {
  const refused = (error: unknown) => {
    if (error instanceof Refusal || (error as Error).name === 'Refusal')
      return problem((error as Error).message);
    throw error;
  };
  // What the piece has now, for the page to show when the person comes back to it from Claude.
  if (route === 'GET /upload/view') {
    const slug = url.searchParams.get('b') ?? '';
    const id = url.searchParams.get('p') ?? '';
    if (!SLUG.test(slug) || !PIECE.test(id) || !(await context.customer(slug).isUser(person)))
      return problem("That piece is not one of your brand's.", 403);
    const shown = await context.customer(slug).pieceUploads(id).catch(refused);
    if (shown instanceof Response) return shown;
    return Response.json({ uploads: shown }, { headers: { 'cache-control': 'no-store' } });
  }

  // The person leaves the page to talk it over in Claude: their place and their question are kept on the piece.
  if (route === 'POST /upload/ask') {
    const input = (await request.json().catch(() => ({}))) as {
      b?: unknown;
      p?: unknown;
      beat?: unknown;
      voice?: unknown;
      text?: unknown;
    };
    const slug = String(input.b ?? '');
    const id = String(input.p ?? '');
    if (!SLUG.test(slug) || !PIECE.test(id) || !(await context.customer(slug).isUser(person)))
      return problem("That piece is not one of your brand's.", 403);
    const step =
      input.voice === true
        ? 'voice'
        : typeof input.beat === 'number' && Number.isInteger(input.beat)
          ? input.beat
          : undefined;
    if (step === undefined) return problem('Say which card you are on.');
    const left = await context
      .customer(slug)
      .pieceLeave(person, id, step, String(input.text ?? ''))
      .catch(refused);
    if (left instanceof Response) return left;
    return Response.json({ uploads: left }, { headers: { 'cache-control': 'no-store' } });
  }

  // The person edits a beat's on-screen text or the script and saves it: their save approves it (CNT-34).
  if (route === 'POST /upload/text') {
    const input = (await request.json().catch(() => ({}))) as {
      b?: unknown;
      p?: unknown;
      beat?: unknown;
      voice?: unknown;
      text?: unknown;
    };
    const slug = String(input.b ?? '');
    const id = String(input.p ?? '');
    if (!SLUG.test(slug) || !PIECE.test(id) || !(await context.customer(slug).isUser(person)))
      return problem("That piece is not one of your brand's.", 403);
    const step =
      input.voice === true
        ? 'voice'
        : typeof input.beat === 'number' && Number.isInteger(input.beat)
          ? input.beat
          : undefined;
    if (step === undefined) return problem('Say which card you are on.');
    if (typeof input.text !== 'string') return problem('Send the text to save.');
    const saved = await context
      .customer(slug)
      .pieceText(person, id, step, input.text)
      .catch(refused);
    if (saved instanceof Response) return saved;
    return Response.json({ uploads: saved }, { headers: { 'cache-control': 'no-store' } });
  }

  // The person takes another Reel's newer recording of the lines this one shares with it (ADR-0091).
  if (route === 'POST /upload/use') {
    const input: unknown = await request.json().catch(() => null);
    const slug = textOf(input, 'b');
    const id = textOf(input, 'p');
    if (!SLUG.test(slug) || !PIECE.test(id) || !(await context.customer(slug).isUser(person)))
      return problem("That piece is not one of your brand's.", 403);
    const saved = await context.customer(slug).pieceVoiceUse(person, id).catch(refused);
    if (saved instanceof Response) return saved;
    await dropUnused(saved.replaced, origin, slug, media);
    return Response.json({ uploads: saved.uploads }, { headers: { 'cache-control': 'no-store' } });
  }

  if (route === 'POST /upload/start') {
    const input = (await request.json().catch(() => ({}))) as {
      b?: unknown;
      p?: unknown;
      beat?: unknown;
      voice?: unknown;
      type?: unknown;
      size?: unknown;
    };
    const slug = String(input.b ?? '');
    const id = String(input.p ?? '');
    if (!SLUG.test(slug) || !PIECE.test(id) || !(await context.customer(slug).isUser(person)))
      return problem("That piece is not one of your brand's.", 403);
    const shown = await context.customer(slug).pieceUploads(id).catch(refused);
    if (shown instanceof Response) return shown;
    const target: UploadFor | undefined =
      input.voice === true
        ? shown.voice
          ? { voice: true }
          : undefined
        : typeof input.beat === 'number' && shown.beats.some((b) => b.beat === input.beat)
          ? { beat: input.beat }
          : undefined;
    if (!target)
      return problem(
        input.voice === true ? 'Only a Reel has a voiceover.' : 'That beat takes no clip.',
      );
    const file = uploadFile(target, String(input.type ?? ''), uploadName());
    if (!file)
      return problem(
        'voice' in target
          ? 'Upload the voiceover as an audio recording, such as M4A or MP3.'
          : 'Upload the clip as a video, MP4 or MOV.',
      );
    const max = 'voice' in target ? MAX_VOICE : MAX_CLIP;
    const size = Number(input.size);
    if (!Number.isInteger(size) || size < 1) return problem('That file is empty.');
    if (size > max)
      return problem(
        `That file is over ${fileSize(max)}. Trim it on your phone and upload it again.`,
      );
    const key = uploadKey(slug, id, file);
    const started = await media.createMultipartUpload(key, {
      httpMetadata: { contentType: mediaType(key) },
    });
    return Response.json(
      { key, upload: started.uploadId, part: UPLOAD_PART },
      { headers: { 'cache-control': 'no-store' } },
    );
  }

  // Every other call names its upload by its key, and the upload ID start answered.
  const named =
    route === 'PUT /upload/part'
      ? { k: url.searchParams.get('k'), u: url.searchParams.get('u') }
      : ((await request.json().catch(() => ({}))) as { k?: unknown; u?: unknown; parts?: unknown });
  const key = String(named.k ?? '');
  const uploadId = String(named.u ?? '');
  const path = clipPath(`/media/${key}`);
  const file = key.split('/')[2] ?? '';
  const target = uploadOf(file);
  if (!path || !target || !uploadId || !(await context.customer(path.brand).isUser(person)))
    return problem("That upload is not one of your brand's.", 403);
  const upload = media.resumeMultipartUpload(key, uploadId);

  if (route === 'PUT /upload/part') {
    const n = Number(url.searchParams.get('n'));
    if (!Number.isInteger(n) || n < 1 || n > MAX_PARTS) return problem('That part has no number.');
    const body = await request.arrayBuffer();
    if (body.byteLength < 1 || body.byteLength > UPLOAD_PART)
      return problem('That part is the wrong size.');
    const part = await upload.uploadPart(n, body).catch(() => undefined);
    if (!part) return problem('That upload was not found. Choose the file again.');
    return Response.json(
      { n: part.partNumber, etag: part.etag },
      { headers: { 'cache-control': 'no-store' } },
    );
  }

  if (route === 'POST /upload/abort') {
    await upload.abort().catch(() => undefined);
    return Response.json({ aborted: true }, { headers: { 'cache-control': 'no-store' } });
  }

  // done
  const given = (named as { parts?: unknown }).parts;
  if (!Array.isArray(given) || given.length < 1 || given.length > MAX_PARTS)
    return problem('Give each part sent.');
  const parts = given.map((p: { n?: unknown; etag?: unknown }) => ({
    partNumber: Number(p?.n),
    etag: String(p?.etag ?? ''),
  }));
  if (parts.some((p, i) => p.partNumber !== i + 1 || !p.etag))
    return problem('Give each part sent, in order.');
  const kept = (await upload.complete(parts).catch(() => undefined)) as
    { size?: number } | undefined;
  if (!kept) return problem('That upload could not be finished. Choose the file again.');
  if (typeof kept.size === 'number' && kept.size > ('voice' in target ? MAX_VOICE : MAX_CLIP)) {
    await media.delete(key);
    return problem('That file is too big. Trim it on your phone and upload it again.');
  }
  const [slug, id] = key.split('/') as [string, string];
  const link = clipLink(origin, key);
  const customer = context.customer(slug);
  // A take read to the beats on the teleprompter says when each beat's line came to the band, and a
  // take of some beats which they are (ADR-0091).
  const { starts, beats } =
    'voice' in target ? (named as { starts?: unknown; beats?: unknown }) : {};
  const saved = await (
    'voice' in target
      ? customer.pieceVoice(person, id, link, starts, beats)
      : customer.pieceUpload(person, id, target.beat, link)
  ).catch(async (error) => {
    // A file no beat or voiceover takes is not kept.
    await media.delete(key);
    return refused(error);
  });
  if (saved instanceof Response) return saved;
  const replaced = Array.isArray(saved.replaced) ? saved.replaced : [saved.replaced];
  await dropUnused(
    replaced.filter((l): l is string => !!l && l !== link),
    origin,
    slug,
    media,
  );
  return Response.json({ uploads: saved.uploads }, { headers: { 'cache-control': 'no-store' } });
}

/** A field of a call's body that is text, or empty where it is anything else. */
function textOf(body: unknown, name: string): string {
  const value: unknown = body && typeof body === 'object' ? Reflect.get(body, name) : undefined;
  return typeof value === 'string' ? value : '';
}

/**
 * Deletes the files a save left no piece using: each an upload of the brand's own; a clip CMOKit
 * recorded stays, kept for a re-run.
 */
async function dropUnused(
  links: string[],
  origin: string,
  slug: string,
  media: MediaStore,
): Promise<void> {
  for (const link of links) {
    const before = link.startsWith(`${origin}/media/`)
      ? clipPath(link.slice(origin.length))
      : undefined;
    if (before && before.brand === slug && uploadOf(before.key.split('/')[2]!))
      await media.delete(before.key);
  }
}

/** An answer to the upload page's script that something was refused, for it to show. */
/** Whether the media store keeps a file by this key. */
async function stillKept(media: MediaStore, key: string): Promise<boolean> {
  const found = await media.list({ prefix: key });
  return found.objects.some((o) => o.key === key);
}

/** How a kept video may be kept and shown: by a signed link, on another site's card; by the account page's own, on its pages alone. */
const SHARED = {
  signed: {
    'cache-control': 'private, max-age=3600',
    'cross-origin-resource-policy': 'cross-origin',
  },
  own: { 'cache-control': 'private, no-store' },
};

/**
 * A kept video for a phone's player: the bytes a Range header asks for, as Safari asks before it plays
 * anything, or all of them; inline, or as a download with `save`. By a signed link another site's card
 * plays it, so its resource policy allows that; by the account page's own link it is the person's
 * alone, kept by no cache and played only on CMOKit's own pages.
 */
async function playMedia(
  request: Request,
  media: MediaStore,
  key: string,
  save: boolean,
  shared: Record<string, string>,
): Promise<Response> {
  // A Range header that cannot be read is ignored, and the whole file sent.
  const asked = rangeOf(request.headers.get('range')) ?? undefined;
  const found = asked
    ? await media.get(key, { range: asked }).catch(() => undefined)
    : await media.get(key);
  if (found === null)
    return new Response('Not found', { status: 404, headers: { 'cache-control': 'no-store' } });
  const whole = found ?? (await media.get(key));
  if (!whole)
    return new Response('Not found', { status: 404, headers: { 'cache-control': 'no-store' } });
  const bytes = asked ? rangeBytes(asked, whole.size) : undefined;
  const headers: Record<string, string> = {
    'content-type': whole.httpMetadata?.contentType ?? mediaType(key),
    'content-disposition': `${save ? 'attachment' : 'inline'}; filename="${key.split('/').slice(1).join('-')}"`,
    'accept-ranges': 'bytes',
    'x-content-type-options': 'nosniff',
    ...shared,
  };
  if (asked !== undefined && (!found || !bytes)) {
    await whole.body.cancel();
    if (found && found !== whole) await found.body.cancel();
    return new Response(null, {
      status: 416,
      headers: { ...headers, 'content-range': `bytes */${whole.size}` },
    });
  }
  const length = bytes ? bytes.last - bytes.first + 1 : whole.size;
  const out = {
    ...headers,
    'content-length': String(length),
    ...(bytes ? { 'content-range': `bytes ${bytes.first}-${bytes.last}/${whole.size}` } : {}),
  };
  if (request.method === 'HEAD') {
    await whole.body.cancel();
    return new Response(null, { status: bytes ? 206 : 200, headers: out });
  }
  return new Response(whole.body, { status: bytes ? 206 : 200, headers: out });
}

function problem(text: string, status = 400): Response {
  return Response.json({ error: text }, { status, headers: { 'cache-control': 'no-store' } });
}

function invited(value: string): boolean {
  const [slug, token, more] = value.split('.');
  return more === undefined && SLUG.test(slug ?? '') && TOKEN.test(token ?? '');
}

/** Shows the brand from now on, and goes on to the page. */
function switchTo(slug: string, location: string, also?: string): Response {
  const headers = new Headers({ location });
  headers.append('set-cookie', cookie(BRAND, slug, BRAND_SECONDS));
  if (also) headers.append('set-cookie', also);
  return new Response(null, { status: 303, headers });
}

function random(bytes: number): string {
  return base64url(crypto.getRandomValues(new Uint8Array(bytes)));
}

async function challenge(verifier: string): Promise<string> {
  return base64url(
    new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))),
  );
}

function base64url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

/** How the account page names a way in, from the identity it names (ADR-0018). */
function wayLabel(identity: string, instagram: string | null = null): string {
  const [provider = ''] = identity.split(':', 1);
  const rest = identity.slice(provider.length + 1);
  if (provider === 'email') return rest;
  if (provider === 'instagram') return instagram ? `Instagram (@${instagram})` : 'Instagram';
  return (
    ({ github: 'GitHub', google: 'Google', meta: 'Facebook' } as Record<string, string>)[
      provider
    ] ?? provider
  );
}

function cookie(name: string, value: string, seconds: number): string {
  return `${name}=${value}; Max-Age=${seconds}; Path=/; Secure; HttpOnly; SameSite=Lax`;
}

function readCookie(request: Request, name: string): string | undefined {
  for (const part of (request.headers.get('cookie') ?? '').split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) return rest.join('=') || undefined;
  }
  return undefined;
}

/**
 * The cookie that ties an Instagram or Meta connection to the browser that started it, so a link to
 * Meta's consent screen that someone else started can't save another person's account into their brand.
 */
const STARTED = '__Host-cmokit-started';

/** As long as the start it marks lasts (INSTAGRAM_START_MS). */
const STARTED_SECONDS = 60 * 60;

function startedCookie(token: string): string {
  return cookie(STARTED, token, STARTED_SECONDS);
}

/** The connection this browser started, if any. */
export function startedIn(request: Request): string | undefined {
  return readCookie(request, STARTED);
}

/** Forgets the connection this browser started, once Meta has sent the person back. */
export const STARTED_DONE = cookie(STARTED, '', 0);

/** Back to the page after a form's change, as a GET, so reloading it changes nothing again. */
/** Whether a delete's form has the word delete typed in its box, in any case. */
const confirmed = (form: FormData): boolean =>
  String(form.get('confirm') ?? '')
    .trim()
    .toLowerCase() === 'delete';

function seeOther(location: string, ...setCookies: string[]): Response {
  const headers = new Headers({ location });
  for (const value of setCookies) headers.append('set-cookie', value);
  return new Response(null, { status: 303, headers });
}

function redirect(location: string, ...setCookies: string[]): Response {
  const headers = new Headers({ location });
  for (const value of setCookies) headers.append('set-cookie', value);
  return new Response(null, { status: 302, headers });
}
