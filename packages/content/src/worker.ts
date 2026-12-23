// The Cloudflare Worker adapter. A content server's Worker is:
//
//   const { worker, Customer, Access } = createContentWorker({ tokens: (env) => ... });
//   export { Customer, Access };
//   export default worker;
//
// with `Customer` bound as the Durable Object class CUSTOMERS, one object per customer, named by the
// slug its path carries (ADR-0030). `Access` is the API the lifecycle calls, over a service binding to
// this entrypoint, to make a customer at its first checkout and to give and revoke its access
// (ADR-0017); the server asks the lifecycle for checkout and portal links over the LIFECYCLE binding. Every variable and secret it reads is in the deployment
// reference. How tokens are checked is passed in; `issuerTokens` is the adapter for CMOKit's own
// issuer (ADR-0018, ADR-0029), which checks each token with the issuer over the ISSUER service
// binding. A person whose proven email address is in ACTIVATED_EMAILS, or whom a user of the brand
// WAITLIST_CUSTOMER names, CMOKit's own, activated on that brand's waitlist, by that address or by the
// Instagram handle they proved and then signed in with (ADR-0048), becomes CMOKit's customer
// at their first call, with no checkout: the server makes their first brand, with them as its first
// user (CUS-03, ADR-0043). On the account page they add more brands (ADR-0042), and each brand runs a
// waitlist of its own that any page on its sites joins (ADR-0043); the JOINS rate limit, when bound,
// slows joins from one address. With INSTAGRAM_APP_ID, INSTAGRAM_APP_SECRET and INSTAGRAM_CONFIG_ID, a
// brand connects its Instagram, and people on its waitlist comment their code on its Reels (ADR-0045).
// With META_ADS_CONFIG_ID too, it connects its Meta ad accounts for paid promotion (ADR-0054). The only
// host-specific code in the content server lives here.

import { WorkerEntrypoint } from 'cloudflare:workers';
import { publishedTerms } from '@cmokit/issuer';
import { fontResponse, type Fonts } from '@cmokit/issuer/look';
import { backUp, brandsOf } from './backup.ts';
import {
  deletionsSince,
  drill,
  markPoint,
  recordDeletion,
  restoreFromCopy,
  restorePoints,
  restoreToPoint,
  undoRestore,
  type BrandStore,
  type RestoreBucket,
  type RestoreDeps,
} from './restore.ts';
import { Customer as CustomerLogic, Refusal } from './customer.ts';
import {
  clipFile,
  clipKey,
  clipLink,
  clipPath,
  eraseClips,
  isMoment,
  type MediaStore,
} from './media.ts';
import {
  createContentServer,
  type AccountOptions,
  type Apps,
  type Billing,
  type CustomerPages,
  type Portal,
  type Tokens,
} from './index.ts';
import { instagramApp, type InstagramApp } from './instagram.ts';
import { metaAdsApp, type MetaAdsApp } from './meta.ts';
import { luma } from './luma.ts';
import type { Row, Sql } from './sql.ts';
import type { CustomerCalls } from './tools.ts';
import { aesGcmVault } from './vault.ts';
import { decodeCall, encodeCall, encodeResult } from './wire.ts';
import { operatorToken, publicResult, sameSecret } from './operator.ts';
import { httpRenderer, rendererOf, type Renderer } from './render.ts';

export interface ContentEnv {
  CUSTOMERS: DurableObjectNamespace;
  /** The issuer's address. A variable. */
  ISSUER_URL: string;
  /** The audience the issuer issues the content server's tokens for. A variable. */
  AUDIENCE: string;
  /** 32 random bytes as base64, which seal each customer's credentials. A secret. */
  CREDENTIAL_KEY: string;
  /** CMOKit's issuer, as a service binding, when its tokens are checked with `issuerTokens`. */
  ISSUER?: IssuerBinding;
  /** CMOKit's lifecycle, as a service binding, when the server sells a subscription (ADR-0017). */
  LIFECYCLE?: { fetch(input: string, init?: RequestInit): Promise<Response> };
  /**
   * The email addresses activated without a checkout, as in a closed beta, separated by commas or
   * spaces. A person whose proven address is one of them becomes CMOKit's customer at their first
   * call, with a first brand made for them. A variable.
   */
  ACTIVATED_EMAILS?: string;
  /**
   * Where the terms every user accepts are published, as a closed beta's; their version is read from
   * the page, and a user accepts each new version (ADR-0047). The issuer reads the same variable. A variable.
   */
  TERMS_URL?: string;
  /** Where the account page is served, as https://app.cmokit.ai; no account page without it (ADR-0041). A variable. */
  APP_URL?: string;
  /**
   * The slug of the brand, CMOKit's own, whose waitlist lets people use CMOKit: a person activated on
   * it becomes CMOKit's customer at their first call (ADR-0043). A variable.
   */
  WAITLIST_CUSTOMER?: string;
  /** The Meta app's ID, from App settings > Basic (ADR-0045). A variable. */
  INSTAGRAM_APP_ID?: string;
  /** The Meta app's secret, from the same page. A secret. */
  INSTAGRAM_APP_SECRET?: string;
  /** The Facebook Login for Business configuration under API setup with Unified login. A variable. */
  INSTAGRAM_CONFIG_ID?: string;
  /** The same app's Facebook Login for Business configuration for ads (ADR-0054). A variable. */
  META_ADS_CONFIG_ID?: string;
  /** The R2 bucket, locked, that the nightly backup writes every brand's records and the issuer's to (NFR-07). */
  BACKUPS?: RestoreBucket;
  /** The private R2 bucket that keeps brands' marketing clips, served on the account page to their users (ADR-0058). */
  MEDIA?: MediaStore;
  /**
   * The renderer that makes a Reel's videos with FFmpeg, a Durable Object namespace in front of a
   * container (ADR-0060); with MEDIA, CMOKit renders Reels, and without it every Reel is made in Edits.
   */
  RENDERER?: DurableObjectNamespace;
  /** A Workers rate limit, keyed by the joining visitor's address, that slows joins to waitlists. */
  JOINS?: { limit(options: { key: string }): Promise<{ success: boolean }> };
}

/** What CMOKit's issuer offers the content server over its service binding. */
export interface IssuerBinding {
  /** The issuer's own routes, as its token endpoint, which the account page signs in through. */
  fetch?(input: string, init?: RequestInit): Promise<Response>;
  validateToken(
    resource: string,
    token: string,
  ): Promise<{
    userId: string;
    audience: string;
    props: { person: string; customer: string | null; terms?: string };
  } | null>;
  /** The customers a person is a user of. */
  customers(person: string): Promise<string[]>;
  /** The customers a person is a user of, each with the name the person gave it, if any. */
  brands(person: string): Promise<{ slug: string; name: string | null }[]>;
  addCustomer(person: string, customer: string, name?: string): Promise<void>;
  /** Takes a customer off a person's list once they are no longer its user (HST-21). */
  removeCustomer?(person: string, customer: string): Promise<void>;
  /** Names, or renames, one of a person's customers, as they see it; false when it is not theirs. */
  nameCustomer(person: string, customer: string, name: string): Promise<boolean>;
  /** A person's primary email address, the one shown for them, if any (ADR-0082). */
  email(person: string): Promise<string | null>;
  /** Every email address a person has proven, the primary first (ADR-0082). */
  emails(person: string): Promise<string[]>;
  /** The Instagram account a person last signed in with, if any (ADR-0048). */
  instagram?(person: string): Promise<{ id: string; handle: string } | null>;
  /** Deletes a person's sign-in records and revokes every token issued to them (ADR-0053). */
  deletePerson?(person: string): Promise<void>;
  /** The issuer's records, for the nightly backup (NFR-07). */
  backup?(): Promise<{ tables: Record<string, Row[]> }>;
  /** Deletes the sign-in sessions that ended more than 90 days ago, with their IP addresses and browsers. */
  pruneSessions?(): Promise<void>;
  /** The ways in a person signs in to their account with, by the identity each names (ADR-0018). */
  waysIn?(person: string): Promise<string[]>;
  /** A one-time value that lets the sign-in add a way in to this person's account (ADR-0018). */
  startLink?(person: string): Promise<string>;
  /** Finishes adding a way in, once the account page has checked the browser that came back is the one that asked (ADR-0018). */
  joinWay?(
    link: string,
    way: string,
  ): Promise<{ done: 'joined' | 'signedIn' } | { problem: string }>;
  /** Makes one of a person's addresses their primary; false when it is not theirs (ADR-0082). */
  makePrimary?(person: string, address: string): Promise<boolean>;
  /** Removes one of a person's addresses but their primary; false when it is not theirs (ADR-0082). */
  removeAddress?(person: string, address: string): Promise<boolean>;
}

// The lifecycle's own routes, as @cmokit/cli names them; the content server does not depend on it.
const LIFECYCLE_ORIGIN = 'https://lifecycle.internal';
const LIFECYCLE_CHECKOUT = '/internal/checkout';
const LIFECYCLE_PORTAL = '/internal/portal';

/** The lifecycle's checkout and portal links, over its service binding. */
export function lifecycleBilling(env: ContentEnv): Billing | undefined {
  const lifecycle = env.LIFECYCLE;
  if (!lifecycle) return undefined;
  const ask = async (path: string, body: object) => {
    const response = await lifecycle.fetch(`${LIFECYCLE_ORIGIN}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!response.ok) throw new Error(`The lifecycle answered ${response.status}`);
    return ((await response.json()) as { url: string }).url;
  };
  return {
    checkout: (person, { successUrl, cancelUrl }) =>
      ask(LIFECYCLE_CHECKOUT, { person, successUrl, cancelUrl }),
    portal: (billing, returnUrl) => ask(LIFECYCLE_PORTAL, { billing, returnUrl }),
  };
}

/**
 * A new brand's slug, from its name, with a random 64-bit end so two brands never meet, even names
 * with no Latin letters, which all share the base "brand".
 */
export function brandSlug(name: string): string {
  const base = name
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/, '');
  const end = [...crypto.getRandomValues(new Uint8Array(8))]
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `${base || 'brand'}-${end}`;
}

/** How many fresh slugs a new brand tries before giving up; with a 64-bit end, a second is already never needed. */
const SLUG_TRIES = 3;

/**
 * Makes a new brand: claims a fresh slug, which makes the person its first user only if no brand
 * holds it yet, and tries another slug where one does, so a new brand never lands on an existing one.
 */
export async function newBrand(
  name: string,
  claim: (slug: string) => Promise<boolean>,
  slugOf: (name: string) => string = brandSlug,
): Promise<string> {
  for (let tried = 0; tried < SLUG_TRIES; tried++) {
    const slug = slugOf(name);
    if (await claim(slug)) return slug;
  }
  throw new Error(`Every slug tried for the new brand ${JSON.stringify(name)} was taken.`);
}

/** The Instagram app, sending brands back to the account page, when its ID, secret and configuration are set. */
export function instagramFor(env: ContentEnv): InstagramApp | undefined {
  const appId = env.INSTAGRAM_APP_ID?.trim();
  const appSecret = env.INSTAGRAM_APP_SECRET?.trim();
  const configId = env.INSTAGRAM_CONFIG_ID?.trim();
  if (!appId || !appSecret || !configId || !env.APP_URL) return undefined;
  return instagramApp({
    appId,
    appSecret,
    configId,
    redirectUri: `${new URL(env.APP_URL).origin}/instagram/callback`,
  });
}

/** The Meta app's ads configuration, coming back to the Instagram app's callback, when it and that app are set. */
export function metaAdsFor(env: ContentEnv): MetaAdsApp | undefined {
  const configId = env.META_ADS_CONFIG_ID?.trim();
  if (!configId || !instagramFor(env)) return undefined;
  return metaAdsApp({
    appId: env.INSTAGRAM_APP_ID!.trim(),
    appSecret: env.INSTAGRAM_APP_SECRET!.trim(),
    configId,
    redirectUri: `${new URL(env.APP_URL!).origin}/instagram/callback`,
  });
}

/** The addresses in ACTIVATED_EMAILS, in lower case. */
export function activatedEmails(env: ContentEnv): Set<string> {
  return new Set(
    (env.ACTIVATED_EMAILS ?? '')
      .split(/[\s,]+/)
      .map((a) => a.trim().toLowerCase())
      .filter(Boolean),
  );
}

/** An activated person's first brand's slug, the same every time, so activating them twice makes one brand. */
export async function activatedSlug(person: string): Promise<string> {
  const digest = new Uint8Array(
    await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`activated ${person}`)),
  );
  return `c${[...digest]
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .slice(0, 15)}`;
}

/** Checks tokens with CMOKit's own issuer, for the content server's audience alone. */
export function issuerTokens(env: ContentEnv): Tokens {
  return {
    async check(token) {
      if (!env.ISSUER) throw new Error('The ISSUER service binding is not set');
      const valid = await env.ISSUER.validateToken(env.AUDIENCE, token);
      if (!valid) return undefined;
      const terms = valid.props?.terms;
      return {
        person: valid.userId,
        audience: valid.audience,
        customer: valid.props?.customer ?? undefined,
        ...(terms ? { terms } : {}),
      };
    },
  };
}

export interface DurableObjectNamespace {
  idFromName(name: string): unknown;
  get(id: unknown): { fetch(input: string, init?: RequestInit): Promise<Response> };
}

export interface DurableObjectState {
  storage: {
    sql: {
      exec(
        query: string,
        ...params: unknown[]
      ): { toArray(): Record<string, string | number | null>[] };
    };
    transactionSync<T>(fn: () => T): T;
    /** Point-in-time recovery of the object's SQLite, for the last 30 days; not in local development. */
    getCurrentBookmark?(): Promise<string>;
    onNextSessionRestoreBookmark?(bookmark: string): Promise<string>;
    /** Sets the object's alarm, which calls its alarm() at that time. */
    setAlarm?(at: number): Promise<void>;
  };
  /** Stops the object, so its next request starts it again. */
  abort?(reason?: string): void;
}

/** The lifecycle's entrypoint into this Worker, as the runtime constructs it. */
export interface AccessEntrypoint {
  new (
    ctx: unknown,
    env: ContentEnv,
  ): {
    provision(customer: string, person: string, billing: string): Promise<void>;
    access(customer: string, access: 'trial' | 'active' | 'lapsed'): Promise<void>;
  };
}

export interface CustomerClass {
  new (
    ctx: DurableObjectState,
    env: ContentEnv,
  ): { fetch(request: Request): Promise<Response>; alarm(): Promise<void> };
}

/** The calls the Worker may make on a customer's object. */
const CALLS = [
  'status',
  'connection',
  'eventsLink',
  'eventsDisconnect',
  'brandRead',
  'brandHistory',
  'brandChange',
  'brandApprove',
  'brandProposalShow',
  'offersList',
  'pieceSave',
  'pieceShow',
  'pieceApprove',
  'pieceEdit',
  'piecesList',
  'pieceMake',
  'pieceStep',
  'pieceMaker',
  'pieceRender',
  'pieceRenderDue',
  'piecePost',
  'pieceCaption',
  'brandMaker',
  'workStatus',
  'experimentSave',
  'experimentsList',
  'experimentShow',
  'planShow',
  'planApprove',
  'experimentsStart',
  'resultsRead',
  'isUser',
  'access',
  'billing',
  'linkFor',
  'connect',
  'termsAccepted',
  'termsRecord',
  'termsLink',
  'termsFor',
  'acceptTerms',
  'provision',
  'setAccess',
  'addUser',
  'addFirstUser',
  'claim',
  'exportAll',
  'claudeSeen',
  'claudeConnected',
  'inviteCreate',
  'inviteFor',
  'inviteAccept',
  'users',
  'userRemove',
  'invites',
  'inviteCancel',
  'waitlistSites',
  'waitlistSetSites',
  'waitlistJoin',
  'waitlistList',
  'waitlistActivate',
  'waitlistDecline',
  'waitlistActivated',
  'waitlistActivatedInstagram',
  'funnelVisit',
  'funnelRead',
  'messagesRead',
  'messagesShow',
  'messageSend',
  'traceAdd',
  'cardShown',
  'cardLatest',
  'cardCallBegin',
  'cardCallDone',
  'cardCallForget',
  'traceRead',
  'instagramStart',
  'instagramTake',
  'instagramSave',
  'instagramAccount',
  'instagramCount',
  'instagramDisconnect',
  'metaSave',
  'metaAds',
  'metaDisconnect',
  'setupCheck',
  'boostPropose',
  'boostOptions',
  'boostApprove',
  'boostChange',
  'boostResults',
  'boostShow',
  'postsFind',
  'leave',
  'waitlistForget',
  'backup',
  'restore',
  'forgetAgain',
  'erase',
  'snapshot',
  'pieceClip',
  'pieceUploads',
  'pieceUpload',
  'pieceVoice',
  'pieceLeave',
  'pieceText',
] as const;
type Call = (typeof CALLS)[number];

/** How many renderers run at once, each its own container; each job goes to one of them, all its requests alike. */
const RENDERERS = 5;

/** The renderer, over its Durable Object namespace, when the server has one (ADR-0060). */
export function rendererFor(env: ContentEnv): Renderer | undefined {
  const namespace = env.RENDERER;
  if (!namespace) return undefined;
  return httpRenderer((job, path, init) => {
    const one = namespace.get(namespace.idFromName(`renderer-${rendererOf(job, RENDERERS)}`));
    return one.fetch(`http://renderer${path}`, init);
  });
}

/** The account page, at APP_URL, signing in through the issuer over its service binding (ADR-0041). */
export function accountFor(env: ContentEnv): AccountOptions | undefined {
  const issuer = env.ISSUER;
  if (!env.APP_URL || !issuer?.fetch) return undefined;
  const fetchIssuer = issuer.fetch.bind(issuer);
  return {
    origin: new URL(env.APP_URL).origin,
    // The key that signs play links is derived from the vault's secret, so it needs no variable of its own (ADR-0061).
    ...(env.CREDENTIAL_KEY ? { playSecret: env.CREDENTIAL_KEY } : {}),
    exchange: async (form) => {
      const response = await fetchIssuer(`${env.ISSUER_URL.replace(/\/$/, '')}/oauth2/token`, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: form.toString(),
      });
      if (!response.ok) return undefined;
      const body = (await response.json()) as {
        access_token?: unknown;
        expires_in?: unknown;
        refresh_token?: unknown;
      };
      if (typeof body.access_token !== 'string') return undefined;
      return {
        access_token: body.access_token,
        ...(typeof body.expires_in === 'number' ? { expires_in: body.expires_in } : {}),
        ...(typeof body.refresh_token === 'string' ? { refresh_token: body.refresh_token } : {}),
      };
    },
    email: (person) => issuer.email(person),
    ...(issuer.instagram
      ? { handle: async (person: string) => (await issuer.instagram!(person))?.handle ?? null }
      : {}),
    ...(issuer.waysIn ? { waysIn: (person: string) => issuer.waysIn!(person) } : {}),
    ...(issuer.startLink && issuer.joinWay
      ? {
          addWay: (person: string) => issuer.startLink!(person),
          joinWay: (link: string, way: string) => issuer.joinWay!(link, way),
        }
      : {}),
    ...(issuer.makePrimary && issuer.removeAddress
      ? {
          makePrimary: async (person: string, address: string) =>
            (await issuer.makePrimary?.(person, address)) ?? false,
          removeAddress: async (person: string, address: string) =>
            (await issuer.removeAddress?.(person, address)) ?? false,
        }
      : {}),
  };
}

/**
 * `fonts` are the pages' two fonts, served at `/fonts/`; without them the pages use the system font (ADR-0046).
 * `apps` are the built cards Claude shows beside a tool's result; without them the tools answer in text alone (ADR-0049).
 * `portal` is the built account page (ADR-0051); without it the account origin serves no page.
 */
export function createContentWorker(options: {
  tokens(env: ContentEnv): Tokens;
  fonts?: Fonts;
  apps?: Apps;
  portal?: Portal;
}) {
  class Customer {
    readonly #logic: CustomerLogic;
    readonly #ctx: DurableObjectState;

    constructor(ctx: DurableObjectState, env: ContentEnv) {
      this.#ctx = ctx;
      const sql: Sql = {
        all: (query, ...params) => ctx.storage.sql.exec(query, ...params).toArray(),
        transaction: (fn) => ctx.storage.transactionSync(fn),
      };
      const instagram = instagramFor(env);
      const meta = metaAdsFor(env);
      const renderer = rendererFor(env);
      // A render runs at the object's alarm, after the call that asked for it has answered (ADR-0060).
      const rendering =
        renderer && env.MEDIA
          ? { renderer, media: env.MEDIA, schedule: () => void ctx.storage.setAlarm?.(Date.now()) }
          : {};
      this.#logic = new CustomerLogic(sql, {
        vault: aesGcmVault(env.CREDENTIAL_KEY),
        events: luma(),
        ...(instagram ? { instagram } : {}),
        ...(meta ? { meta } : {}),
        ...rendering,
      });
    }

    /** Runs the brand's renders waiting, then its posts. */
    async alarm(): Promise<void> {
      await this.#logic.renderRun();
      await this.#logic.postRun();
    }

    async fetch(request: Request): Promise<Response> {
      const call = new URL(request.url).pathname.slice(1) as Call;
      if ((call as string) === 'bookmark') return Response.json({ result: await this.#bookmark() });
      if ((call as string) === 'pointInTime')
        return Response.json({
          result: await this.#pointInTime(((await request.json()) as [string])[0]),
        });
      if ((call as string) === 'restart') {
        this.#ctx.abort?.('Restarting to restore');
        return Response.json({ result: null });
      }
      if (!CALLS.includes(call)) return new Response(null, { status: 404 });
      const args = decodeCall(await request.json());
      try {
        const result = await (this.#logic[call] as (...a: unknown[]) => Promise<unknown>)(...args);
        return Response.json(encodeResult(result));
      } catch (error) {
        if (error instanceof Refusal)
          return Response.json({ refusal: error.message }, { status: 422 });
        throw error;
      }
    }

    /** The store's bookmark now. */
    async #bookmark(): Promise<string> {
      const { storage } = this.#ctx;
      if (!storage.getCurrentBookmark) throw new Error('This store has no point-in-time recovery.');
      return await storage.getCurrentBookmark();
    }

    /** Sets the store to come back at a bookmark when it next starts, and returns the bookmark that undoes it. */
    async #pointInTime(bookmark: string): Promise<string> {
      const { storage } = this.#ctx;
      if (!storage.getCurrentBookmark || !storage.onNextSessionRestoreBookmark)
        throw new Error('This store has no point-in-time recovery.');
      const undo = await storage.getCurrentBookmark();
      await storage.onNextSessionRestoreBookmark(bookmark);
      return undo;
    }
  }

  type CustomerAdmin = Pick<
    CustomerLogic,
    | 'provision'
    | 'setAccess'
    | 'addUser'
    | 'addFirstUser'
    | 'claim'
    | 'waitlistActivated'
    | 'waitlistActivatedInstagram'
    | 'leave'
    | 'waitlistForget'
    | 'backup'
    | 'restore'
    | 'forgetAgain'
    | 'erase'
    | 'snapshot'
    | 'pieceClip'
  >;
  // Every call the tools, the pages and the admin make must be one the object answers.
  const covered: Exclude<
    keyof CustomerCalls | keyof CustomerPages | keyof CustomerAdmin,
    Call
  > extends never
    ? true
    : never = true;
  void covered;
  const customerFor = (
    env: ContentEnv,
    slug: string,
  ): CustomerCalls & CustomerPages & CustomerAdmin => {
    const stub = env.CUSTOMERS.get(env.CUSTOMERS.idFromName(slug));
    const call = async (name: Call, ...args: unknown[]) => {
      const response = await stub.fetch(`https://customer/${name}`, {
        method: 'POST',
        body: encodeCall(args),
      });
      const body = (await response.json()) as { result?: unknown; refusal?: string };
      if (body.refusal !== undefined) throw new Refusal(body.refusal);
      return body.result;
    };
    return Object.fromEntries(
      CALLS.map((name) => [name, (...args: unknown[]) => call(name, ...args)]),
    ) as unknown as CustomerCalls & CustomerPages & CustomerAdmin;
  };

  /** A brand's store as the restore path uses it, through a fresh stub, since a restart breaks the one before. */
  const storeFor = (env: ContentEnv, slug: string): BrandStore => {
    const raw = async (name: string, ...args: unknown[]) => {
      const stub = env.CUSTOMERS.get(env.CUSTOMERS.idFromName(slug));
      const response = await stub.fetch(`https://customer/${name}`, {
        method: 'POST',
        body: JSON.stringify(args),
      });
      return ((await response.json()) as { result?: unknown }).result;
    };
    return {
      pointInTime: async (to) => (await raw('pointInTime', to)) as string,
      bookmark: async () => (await raw('bookmark')) as string,
      // Stopping the object fails the request that stops it; the next request starts it restored.
      restart: async () => {
        await raw('restart').catch(() => undefined);
      },
      restore: (copy) => customerFor(env, slug).restore(copy),
      backup: () => customerFor(env, slug).backup(),
      forgetAgain: (people, forgotten) => customerFor(env, slug).forgetAgain(people, forgotten),
    };
  };

  const SLUG = /^[a-z0-9][a-z0-9-]{0,62}$/;

  /** The API the lifecycle calls (ADR-0017). Each call is safe to repeat. */
  class Access extends WorkerEntrypoint<ContentEnv> {
    /** Makes the customer, if it is new, with the person who paid as a user, who can then sign in to it. */
    async provision(customer: string, person: string, billing: string): Promise<void> {
      if (!SLUG.test(customer)) throw new Error('A customer is named by a slug');
      await customerFor(this.env, customer).provision(person, billing);
      await this.env.ISSUER?.addCustomer(person, customer);
    }

    async access(customer: string, access: 'trial' | 'active' | 'lapsed'): Promise<void> {
      if (!SLUG.test(customer)) throw new Error('A customer is named by a slug');
      await customerFor(this.env, customer).setAccess(access);
    }
  }

  /**
   * Makes a customer for a person whose proven address is activated, in ACTIVATED_EMAILS or on the
   * waitlist of the brand WAITLIST_CUSTOMER names, or who signed in with the Instagram account whose
   * handle a person activated on that waitlist proved (ADR-0048), with them as its first user.
   */
  const activation = (env: ContentEnv) => {
    const issuer = env.ISSUER;
    const activated = activatedEmails(env);
    const owner = env.WAITLIST_CUSTOMER?.trim();
    if (!issuer || (activated.size === 0 && !owner)) return undefined;
    return async (person: string): Promise<string | undefined> => {
      let byEmail = false;
      for (const email of await issuer.emails(person)) {
        if (
          activated.has(email.toLowerCase()) ||
          (owner && (await customerFor(env, owner).waitlistActivated(email)))
        ) {
          byEmail = true;
          break;
        }
      }
      if (!byEmail) {
        const instagram = owner && issuer.instagram ? await issuer.instagram(person) : null;
        if (
          !instagram ||
          !(await customerFor(env, owner!).waitlistActivatedInstagram(
            instagram.id,
            instagram.handle,
          ))
        )
          return undefined;
      }
      // The person's own brand, made once: activating them again never adds them back to it.
      const slug = await activatedSlug(person);
      if (!(await customerFor(env, slug).addFirstUser(person))) return undefined;
      await issuer.addCustomer(person, slug);
      return slug;
    };
  };

  /** Any user of a brand adds another, with no cap during the closed beta (ADR-0042), and invites someone to it or removes them (HST-21). */
  const accountWith = (env: ContentEnv): AccountOptions | undefined => {
    const account = accountFor(env);
    const issuer = env.ISSUER;
    if (!account || !issuer) return account;
    return {
      ...account,
      async addBrand(person, name) {
        const slug = await newBrand(name, (fresh) => customerFor(env, fresh).claim(person));
        await issuer.addCustomer(person, slug, name);
        return slug;
      },
      brands: (person) => issuer.brands(person),
      async joinBrand(person, slug, name) {
        await issuer.addCustomer(person, slug, name ?? undefined);
      },
      async dropBrand(person, slug) {
        await issuer.removeCustomer?.(person, slug);
      },
      async renameBrand(person, slug, name) {
        await issuer.nameCustomer(person, slug, name);
      },
      ...(env.WAITLIST_CUSTOMER?.trim() ? { cmokitWaitlist: env.WAITLIST_CUSTOMER.trim() } : {}),
      ...(issuer.deletePerson
        ? { deleteAccount: (person: string) => deleteAccount(env, issuer, person) }
        : {}),
    };
  };

  /**
   * Deletes a person's CMOKit account (ADR-0053): each brand whose only user they are, with
   * everything it holds; their entry on CMOKit's own waitlist, so they are not let in again by it;
   * then their sign-in records and every token issued to them. Each step is safe to repeat, so a
   * delete cut short is finished by deleting again. A user of CMOKit's own brand is refused, since
   * deleting it would delete CMOKit's waitlist.
   */
  const deleteAccount = async (
    env: ContentEnv,
    issuer: IssuerBinding,
    person: string,
  ): Promise<void> => {
    const owner = env.WAITLIST_CUSTOMER?.trim();
    const brands = await issuer.customers(person);
    if (owner && brands.includes(owner) && (await customerFor(env, owner).isUser(person))) {
      throw new Refusal("This account runs CMOKit's own waitlist, so it cannot be deleted here.");
    }
    const emails = await issuer.emails(person);
    const instagram = issuer.instagram ? await issuer.instagram(person) : null;
    // Recorded first, so a restore later does this again, even if the delete is cut short.
    if (env.BACKUPS)
      await recordDeletion(env.BACKUPS, person, brands, emails, instagram?.id ?? null);
    for (const slug of brands) {
      const { erased } = await customerFor(env, slug).leave(person);
      if (erased && env.MEDIA) await eraseClips(env.MEDIA, slug);
    }
    if (owner) {
      const waitlist = customerFor(env, owner);
      await waitlist.waitlistForget(null, instagram?.id ?? null);
      for (const email of emails) await waitlist.waitlistForget(email, null);
    }
    await issuer.deletePerson!(person);
  };

  /**
   * The restore path (NFR-07), at /operator/ on the content server, for the restore workflow. It lets
   * in only a bearer of the operator token, derived from the server's CREDENTIAL_KEY as the workflows
   * that call it derive it (operator.ts), and logs each call with the workflow run that made it.
   */
  const operator = async (request: Request, env: ContentEnv, action: string): Promise<Response> => {
    const token = request.headers.get('authorization')?.match(/^Bearer (.+)$/)?.[1] ?? '';
    if (
      request.method !== 'POST' ||
      !env.CREDENTIAL_KEY ||
      !(await sameSecret(token, await operatorToken(env.CREDENTIAL_KEY)))
    )
      return new Response(null, { status: 404 });
    if (action === 'snapshot' || action === 'media' || action === 'clip')
      return recorder(request, env, action);
    const bucket = env.BACKUPS;
    if (!bucket)
      return Response.json({ error: 'The BACKUPS bucket is not bound.' }, { status: 500 });
    const input = (await request.json().catch(() => ({}))) as {
      brand?: string;
      at?: string;
      bookmark?: string;
      day?: string;
      since?: string;
      reason?: string;
    };
    const deps: RestoreDeps = {
      bucket,
      brand: (slug) => storeFor(env, slug),
      ...(env.WAITLIST_CUSTOMER ? { owner: env.WAITLIST_CUSTOMER.trim() } : {}),
    };
    const brand = input.brand && SLUG.test(input.brand) ? input.brand : undefined;
    const time = (value: string | undefined) =>
      value && !Number.isNaN(Date.parse(value)) ? Date.parse(value) : undefined;
    let result: unknown;
    try {
      if (action === 'points' && brand) result = { points: await restorePoints(bucket, brand) };
      else if (action === 'mark' && input.reason && env.ISSUER?.backup) {
        // Before a deploy: a restore point for every brand, so a deploy that harms records can be undone.
        const at = new Date();
        const reason = input.reason.replace(/[^\w .:-]/g, '').slice(0, 80);
        const slugs = brandsOf(await env.ISSUER.backup(), deps.owner ? [deps.owner] : []);
        const failed: { slug: string; error: string }[] = [];
        for (const slug of slugs) {
          await markPoint(deps, slug, reason, at).catch((error) =>
            failed.push({ slug, error: error instanceof Error ? error.message : String(error) }),
          );
        }
        result = failed.length
          ? {
              error: `Marked ${slugs.length - failed.length} brands and failed ${failed.length}.`,
              failed,
            }
          : { marked: slugs.length, at: at.toISOString() };
      } else if (action === 'restore' && brand && time(input.at) !== undefined)
        result = await restoreToPoint(deps, brand, new Date(time(input.at)!).toISOString());
      else if (action === 'undo' && brand && input.bookmark)
        result = await undoRestore(deps, brand, input.bookmark);
      else if (action === 'rebuild' && brand && input.day && /^\d{4}-\d{2}-\d{2}$/.test(input.day))
        result = await restoreFromCopy(deps, brand, input.day);
      else if (action === 'forget-again' && time(input.since) !== undefined) {
        // After the issuer is restored with D1 Time Travel: every account deleted since is deleted again.
        const records = await deletionsSince(bucket, time(input.since)!);
        for (const record of records) {
          await env.ISSUER?.deletePerson?.(record.person);
          for (const slug of record.brands)
            await customerFor(env, slug).forgetAgain([record.person], []);
          if (deps.owner) await customerFor(env, deps.owner).forgetAgain([], record.forgotten);
        }
        result = { deletionsRedone: records.length };
      } else if (action === 'drill') {
        result = await drill({
          ...deps,
          drill: 'restore-drill',
          users: (slug) => customerFor(env, slug).users(),
          addUser: (slug, person) => customerFor(env, slug).addUser(person),
          erase: (slug) => customerFor(env, slug).erase(),
          now: () => Date.now(),
        });
      } else return Response.json({ error: 'Unknown action or missing input.' }, { status: 400 });
    } catch (error) {
      result = { error: error instanceof Error ? error.message : String(error) };
    }
    const record = JSON.stringify({
      operator: action,
      by: request.headers.get('x-operator'),
      input,
      result,
    });
    console.log(record);
    // The whole record, brands named, is kept privately in the locked bucket; the caller's run, whose
    // log is public, gets the result without them.
    await bucket
      .put(`operator/${new Date().toISOString()}-${action}.json`, record, {
        httpMetadata: { contentType: 'application/json' },
      })
      .catch((error: unknown) => console.error('Keeping the operator record failed:', error));
    return Response.json(publicResult(result), {
      status: result && typeof result === 'object' && 'error' in result ? 500 : 200,
    });
  };

  /**
   * The recorder's three actions on the operator path (ADR-0058). snapshot reads a copy of a brand,
   * CMOKit's own unless another is named, for CI's local stack. media answers one of the brand's clips,
   * uploads or renders, so the stack's cards play the clips its records link to. clip keeps a recorded clip, given as
   * the request's body, in the media bucket and puts its link on the beat's screen option that asked
   * for it, as the workflow run named in x-operator.
   */
  const recorder = async (
    request: Request,
    env: ContentEnv,
    action: 'snapshot' | 'media' | 'clip',
  ): Promise<Response> => {
    const by = request.headers.get('x-operator');
    const owner = env.WAITLIST_CUSTOMER?.trim();
    let input: Record<string, unknown> = {};
    let result: unknown;
    let logged: unknown;
    try {
      if (action === 'snapshot') {
        input = (await request.json().catch(() => ({}))) as { brand?: unknown };
        const brand = typeof input.brand === 'string' && input.brand ? input.brand : owner;
        if (!brand || !SLUG.test(brand))
          return Response.json(
            { error: 'Name a brand, or set WAITLIST_CUSTOMER.' },
            { status: 400 },
          );
        const copy = await customerFor(env, brand).snapshot();
        result = copy;
        logged = {
          brand,
          rows: Object.fromEntries(
            Object.entries(copy.tables).map(([table, rows]) => [table, rows.length]),
          ),
        };
      } else if (action === 'media') {
        const query = new URL(request.url).searchParams;
        const brand = query.get('brand') || owner;
        const path = query.get('path') ?? '';
        input = { brand, path };
        if (!env.MEDIA)
          return Response.json(
            { error: 'The MEDIA bucket is needed to read clips.' },
            { status: 500 },
          );
        // Only a clip, upload or render of the brand named, by its piece and file.
        const found = brand && SLUG.test(brand) ? clipPath(`/media/${brand}/${path}`) : undefined;
        if (!found || found.brand !== brand)
          return Response.json(
            { error: 'Give the brand, and the piece and file of one of its clips.' },
            { status: 400 },
          );
        const object = await env.MEDIA.get(found.key);
        if (!object) {
          result = { error: `The brand has no ${path}.` };
        } else {
          console.log(
            JSON.stringify({ operator: action, by, input, result: { bytes: object.size } }),
          );
          return new Response(object.body, {
            headers: {
              'content-type': object.httpMetadata?.contentType ?? 'application/octet-stream',
              'content-length': String(object.size),
            },
          });
        }
      } else {
        const query = new URL(request.url).searchParams;
        const brand = query.get('brand') || owner;
        const piece = query.get('piece') ?? '';
        const beat = Number(query.get('beat'));
        const moment = query.get('moment') ?? '';
        input = { brand, piece, beat, moment };
        if (!env.MEDIA || !env.APP_URL)
          return Response.json(
            { error: 'The MEDIA bucket and APP_URL are needed to keep clips.' },
            { status: 500 },
          );
        if (
          !brand ||
          !SLUG.test(brand) ||
          !/^[a-z0-9]{1,40}$/.test(piece) ||
          !Number.isInteger(beat) ||
          beat < 1 ||
          beat > 999 ||
          !isMoment(moment)
        ) {
          return Response.json(
            { error: 'Give the brand, piece, beat and moment.' },
            { status: 400 },
          );
        }
        const body = await request.arrayBuffer();
        // An MP4 names its type in its first box.
        if (
          body.byteLength < 12 ||
          new TextDecoder().decode(new Uint8Array(body, 4, 4)) !== 'ftyp'
        ) {
          return Response.json({ error: 'The body is not an MP4.' }, { status: 400 });
        }
        const key = clipKey(brand, piece, clipFile(beat, moment));
        const link = clipLink(new URL(env.APP_URL).origin, key);
        await env.MEDIA.put(key, body, { httpMetadata: { contentType: 'video/mp4' } });
        try {
          await customerFor(env, brand).pieceClip(
            `recorder, ${by ?? 'an unnamed run'}`,
            piece,
            beat,
            moment,
            link,
          );
        } catch (error) {
          // A clip no option asked for is not kept.
          await env.MEDIA.delete(key);
          throw error;
        }
        result = { link, bytes: body.byteLength };
      }
    } catch (error) {
      result = { error: error instanceof Error ? error.message : String(error) };
    }
    console.log(JSON.stringify({ operator: action, by, input, result: logged ?? result }));
    const failed = result && typeof result === 'object' && 'error' in result;
    return Response.json(result, { status: failed ? 500 : 200 });
  };

  const worker = {
    async fetch(request: Request, env: ContentEnv): Promise<Response> {
      const path = new URL(request.url).pathname;
      if (path.startsWith('/operator/'))
        return operator(request, env, path.slice('/operator/'.length));
      const font = fontResponse(request, options.fonts);
      if (font) return font;
      const handle = createContentServer({
        issuer: env.ISSUER_URL,
        audience: env.AUDIENCE,
        tokens: options.tokens(env),
        customer: (slug) => customerFor(env, slug),
        customersOf: env.ISSUER ? (person) => env.ISSUER!.customers(person) : undefined,
        brandsOf: env.ISSUER ? (person) => env.ISSUER!.brands(person) : undefined,
        billing: lifecycleBilling(env),
        activate: activation(env),
        // Read only where a call or page needs them, so no other request waits on that page.
        terms: () => publishedTerms(env.TERMS_URL),
        account: accountWith(env),
        join: {
          allow: env.JOINS ? async (key) => (await env.JOINS!.limit({ key })).success : undefined,
        },
        instagram: instagramFor(env),
        meta: metaAdsFor(env),
        apps: options.apps,
        ...(options.portal ? { portal: options.portal } : {}),
        ...(env.MEDIA ? { media: env.MEDIA } : {}),
        // A card's tap address is sealed with a key derived from the vault's secret too (ADR-0049).
        ...(env.CREDENTIAL_KEY ? { tapSecret: env.CREDENTIAL_KEY } : {}),
      });
      return handle(request);
    },

    /**
     * The nightly run, on the Worker's cron trigger: deletes sign-in sessions that ended more than 90
     * days ago, then backs up (NFR-07). A failed cleanup is logged and never stops the backup.
     */
    async scheduled(controller: { scheduledTime: number }, env: ContentEnv): Promise<void> {
      const { BACKUPS: bucket, ISSUER: issuer } = env;
      await issuer
        ?.pruneSessions?.()
        .catch((error) => console.error('Deleting old sign-in sessions failed:', error));
      if (!bucket || !issuer?.backup)
        throw new Error('The nightly backup needs the BACKUPS bucket and the issuer bound.');
      const at = new Date(controller.scheduledTime);
      const deps: RestoreDeps = { bucket, brand: (slug) => storeFor(env, slug) };
      const manifest = await backUp({
        bucket,
        mark: (slug) => markPoint(deps, slug, 'nightly', at),
        issuer: () => issuer.backup!(),
        brand: (slug) => customerFor(env, slug).backup(),
        also: env.WAITLIST_CUSTOMER ? [env.WAITLIST_CUSTOMER] : [],
        at,
      });
      console.log(`Backed up the issuer and ${manifest.brands.length} brands.`);
    },
  };

  return { worker, Customer: Customer as CustomerClass, Access: Access as AccessEntrypoint };
}
