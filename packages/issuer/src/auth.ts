// CMOKit's issuer on Better Auth (ADR-0018, ADR-0035): people, their ways in, their sign-in sessions
// and the MCP OAuth server that Claude connects through, all in one SQL database (D1 when hosted,
// Node's SQLite in tests). Better Auth has no screens; the sign-in pages are CMOKit's own, in
// index.ts. Beside Better Auth's own tables, the database holds five of CMOKit's:
//
// - `brand`: the customers a person is a user of, each with the name the person gave it. The
//   customer's own object is the authority on who its users are; this is an index of it, written in
//   the same step (ADR-0030).
// - `instagramSignIn`: the Instagram account each Meta login last shared, by its ID and handle, for
//   activation by a proven handle (ADR-0048).
// - `codeSend`: when sign-in codes were sent in the last hour, to an address or from a network, each
//   kept only as a hash, for their hourly limits.
// - `wayLink`: the hashed one-time values that let a person add a way in to their own account.
// - `emailAddress`: each person's proven email addresses, one of them primary (ADR-0082, addresses.ts).

import { betterAuth, type BetterAuthPlugin } from 'better-auth';
import { emailOTP, genericOAuth } from 'better-auth/plugins';
import { oauthProvider } from '@better-auth/oauth-provider';
import { cimd } from '@better-auth/cimd';
import { holder, prove } from './addresses.ts';
import { signInLine, wayIn } from './security.ts';
import {
  instagramProvider,
  socialProviders,
  type InstagramAccount,
  type ProviderSettings,
} from './providers.ts';

/** How long a code works and how many tries it allows. */
export const CODE_LIFETIME = 10 * 60_000;
export const CODE_ATTEMPTS = 5;
/** Codes sent to one address, and from one network, in an hour. */
export const SENDS_PER_ADDRESS = 5;
export const SENDS_PER_NETWORK = 20;
const HOUR = 60 * 60_000;

/** Sends a sign-in code. It is transactional mail, in no unsubscribe group (ADR-0018). */
export interface CodeMail {
  sendCode(to: string, code: string): Promise<void>;
}

export interface AuthOptions {
  /** The issuer's own address; providers send the person back to `<issuer>/callback`. */
  issuer: string;
  /** The content server's address, the one audience tokens are issued for. */
  audience: string;
  /** At least 32 characters, which sign Better Auth's cookies and the sign-in's steps. */
  secret: string;
  /** A D1 database, or Node's SQLite in tests, with the schema in schema.ts. */
  database: unknown;
  providers: ProviderSettings;
  /** Sends email codes, or undefined when email sign-in is not set up. */
  mail?: CodeMail;
  /** Fetches a client's metadata document (ADR-0018). */
  fetchMetadata?: typeof fetch;
  /** What the Instagram provider fetches with, for tests. */
  fetch?: typeof fetch;
  now?(): number;
}

/** The SHA-256 of a value, in base64url: how tokens and one-time values are kept. */
export async function sha256(value: string): Promise<string> {
  const digest = new Uint8Array(
    await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)),
  );
  return btoa(String.fromCharCode(...digest))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

/**
 * A sign-in code as it is kept: an HMAC-SHA-256 keyed with the issuer's secret, in base64url. A code
 * has only a million values, so a plain hash of one would be as good as the code to whoever read it.
 */
export async function keptCode(secret: string, code: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const mac = new Uint8Array(
    await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`sign-in code:${code}`)),
  );
  return btoa(String.fromCharCode(...mac))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

const person = {
  type: 'string',
  required: true,
  references: { model: 'user', field: 'id', onDelete: 'cascade' },
  index: true,
} as const;

/** CMOKit's own tables, declared to Better Auth so its adapter reads and writes them. */
const cmokit = {
  id: 'cmokit',
  schema: {
    brand: {
      fields: {
        person,
        slug: { type: 'string', required: true },
        name: { type: 'string', required: false },
        addedAt: { type: 'number', required: true },
      },
    },
    instagramSignIn: {
      fields: {
        metaId: { type: 'string', required: true, unique: true },
        instagramId: { type: 'string', required: true },
        handle: { type: 'string', required: true },
        at: { type: 'number', required: true },
      },
    },
    codeSend: {
      fields: {
        key: { type: 'string', required: true, index: true },
        at: { type: 'number', required: true },
      },
    },
    wayLink: {
      fields: {
        hash: { type: 'string', required: true, unique: true },
        person,
        expiresAt: { type: 'number', required: true },
      },
    },
    emailAddress: {
      fields: {
        person,
        address: { type: 'string', required: true, unique: true },
        primary: { type: 'boolean', required: true },
        addedAt: { type: 'number', required: true },
      },
    },
  },
} satisfies BetterAuthPlugin;

/**
 * Counts a send against a limit per hour. False, and nothing counted, when the limit is reached. The
 * address or network is kept only as a hash, and every send older than the hour is forgotten.
 */
async function allow(adapter: Adapter, sent: string, limit: number, now: number): Promise<boolean> {
  const key = await sha256(sent);
  await adapter.deleteMany({
    model: 'codeSend',
    where: [{ field: 'at', operator: 'lte', value: now - HOUR }],
  });
  if ((await adapter.count({ model: 'codeSend', where: [{ field: 'key', value: key }] })) >= limit)
    return false;
  await adapter.create({ model: 'codeSend', data: { key, at: now } });
  return true;
}

/**
 * Counts a code about to be sent to an address from a network against both hourly limits (ADR-0018).
 * False, with the code not to be sent, when either is reached.
 */
export async function allowCode(
  adapter: Adapter,
  network: string,
  address: string,
  now: number,
): Promise<boolean> {
  return (
    (await allow(adapter, `network:${network}`, SENDS_PER_NETWORK, now)) &&
    (await allow(adapter, `email:${address}`, SENDS_PER_ADDRESS, now))
  );
}

/** No provider's token is kept: the sign-in reads who the person is and nothing more. */
const NO_TOKENS = {
  accessToken: null,
  refreshToken: null,
  idToken: null,
  accessTokenExpiresAt: null,
  refreshTokenExpiresAt: null,
  scope: null,
};

export function createAuth(options: AuthOptions) {
  const now = options.now ?? Date.now;
  const issuer = options.issuer.replace(/\/$/, '');
  const callback = `${issuer}/callback`;
  const { instagram } = options.providers;
  // The adapter itself is kept, never a promise of it: no request waits on another's (CLAUDE.md).
  let adapter: Adapter | undefined;
  const records = async () => (adapter ??= (await auth.$context).adapter as unknown as Adapter);

  /** Keeps the Instagram account a Meta login shared, replacing what it shared before (ADR-0048). */
  const shared = async (metaId: string, account: InstagramAccount) => {
    const db = await records();
    await db.deleteMany({ model: 'instagramSignIn', where: [{ field: 'metaId', value: metaId }] });
    await db.create({
      model: 'instagramSignIn',
      data: { metaId, instagramId: account.id, handle: account.handle, at: now() },
    });
  };

  const auth = betterAuth({
    baseURL: issuer,
    basePath: '/',
    secret: options.secret,
    database: options.database as never,
    trustedOrigins: [issuer],
    // Sign-in sessions last only as long as a sign-in; the tokens a client gets outlive them.
    session: {
      expiresIn: 60 * 60,
      additionalFields: { brand: { type: 'string', required: false, input: false } },
    },
    // The version of the beta terms the person last accepted at sign-in (ADR-0047).
    user: { additionalFields: { terms: { type: 'string', required: false, input: false } } },
    account: { accountLinking: { enabled: true } },
    // A provider at an address another of a person's addresses signs in with reaches their account.
    socialProviders: socialProviders(options.providers, callback, async (address) => {
      const found = await holder(await records(), address);
      return found?.key;
    }),
    rateLimit: { enabled: false },
    advanced: {
      database: { generateId: () => crypto.randomUUID() },
      ipAddress: { ipAddressHeaders: ['cf-connecting-ip'] },
    },
    databaseHooks: {
      // An address an account proves, by a code or a provider that says it is verified, is kept with
      // it (ADR-0082).
      user: {
        create: {
          after: async (user) => {
            if (user.emailVerified) await prove(await records(), user.id, user.email, now());
          },
        },
        update: {
          after: async (user) => {
            if (user.emailVerified) await prove(await records(), user.id, user.email, now());
          },
        },
      },
      // Each sign-in makes a session, and leaves one line in the logs naming who and how (SOC 2).
      session: {
        create: {
          after: async (session, context) => {
            console.log(signInLine(session.userId, wayIn(context?.path, context?.params), now()));
          },
        },
      },
      account: {
        create: { before: async (account) => ({ data: { ...account, ...NO_TOKENS } }) },
        update: { before: async (account) => ({ data: { ...account, ...NO_TOKENS } }) },
      },
    },
    plugins: [
      cmokit,
      ...(options.mail
        ? [
            emailOTP({
              otpLength: 6,
              expiresIn: CODE_LIFETIME / 1000,
              allowedAttempts: CODE_ATTEMPTS,
              storeOTP: { hash: (code) => keptCode(options.secret, code) },
              sendVerificationOTP: async ({ email, otp }) => options.mail!.sendCode(email, otp),
            }),
          ]
        : []),
      ...(instagram
        ? [
            genericOAuth({
              config: [instagramProvider(instagram, callback, shared, options.fetch)],
            }),
          ]
        : []),
      oauthProvider({
        loginPage: '/sign-in',
        consentPage: '/consent',
        scopes: ['offline_access'],
        resources: [options.audience],
        clientRegistrationDefaultResources: [options.audience],
        // Claude registers by its Client ID Metadata Document; a client that cannot, such as a coding
        // agent, registers dynamically. Either way every redirect it names must be allowed (index.ts).
        allowDynamicClientRegistration: true,
        allowUnauthenticatedClientRegistration: true,
        disableJwtPlugin: true,
        storeTokens: { hash: (token) => sha256(token) },
        // A connection's access token lasts an hour and its refresh token 30 days from its last use, and
        // each refresh rotates it. A refresh retried or raced with the token just rotated, as by two of
        // Claude's conversations at once, gets the same answer back for a minute, rather than being
        // taken for a stolen token, which would end every connection the person has.
        accessTokenExpiresIn: 60 * 60,
        refreshTokenExpiresIn: 30 * 86_400,
        refreshTokenReuseInterval: 60,
        // The brand a connection serves is chosen after signing in, and the tokens name it (ADR-0029).
        postLogin: {
          page: '/choose',
          consentReferenceId: async ({ session }) =>
            (session as { brand?: string | null }).brand || undefined,
          shouldRedirect: async ({ session }) =>
            (session as { brand?: string | null }).brand == null,
        },
      }),
      cimd({
        fetchClientMetadataResource: (url, init) => (options.fetchMetadata ?? fetch)(url, init),
      }),
    ],
  });
  return auth;
}

/** The part of Better Auth's database adapter the issuer uses. */
export interface Adapter {
  create<T = Record<string, unknown>>(options: {
    model: string;
    data: Record<string, unknown>;
    forceAllowId?: boolean;
  }): Promise<T>;
  findOne<T = Record<string, unknown>>(options: {
    model: string;
    where: Where[];
  }): Promise<T | null>;
  findMany<T = Record<string, unknown>>(options: {
    model: string;
    where?: Where[];
    sortBy?: { field: string; direction: 'asc' | 'desc' };
  }): Promise<T[]>;
  count(options: { model: string; where?: Where[] }): Promise<number>;
  update<T = Record<string, unknown>>(options: {
    model: string;
    where: Where[];
    update: Record<string, unknown>;
  }): Promise<T | null>;
  updateMany(options: {
    model: string;
    where: Where[];
    update: Record<string, unknown>;
  }): Promise<number>;
  delete(options: { model: string; where: Where[] }): Promise<void>;
  deleteMany(options: { model: string; where: Where[] }): Promise<number>;
}

interface Where {
  field: string;
  value: string | number | boolean | null | string[];
  operator?: 'eq' | 'ne' | 'lt' | 'lte' | 'gt' | 'gte' | 'in';
}
