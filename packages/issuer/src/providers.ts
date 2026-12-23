// The providers a person can sign in with besides an email code (ADR-0018), as Better Auth's own:
// Google by OpenID Connect, GitHub by OAuth and Meta by Facebook Login each ask for identity alone.
// Instagram, the creators' own way in, goes through the Meta app's Unified Login configuration, which
// decides what it asks for; the issuer reads the Instagram account's ID and handle (ADR-0048). Each is
// offered only when its client is configured, and each sends the person back to `<issuer>/callback`,
// the one redirect every provider's console names. An email address comes with a sign-in only when the
// provider says it is verified; Facebook's and Instagram's sign-ins carry a stand-in address that
// never counts as proven. The issuer keeps no provider's token.

export interface ProviderClient {
  id: string;
  secret: string;
}

/** The providers a deployment has set up, each with its client. */
export interface ProviderSettings {
  google?: ProviderClient;
  github?: ProviderClient;
  facebook?: ProviderClient;
  /** The content server's Meta app, with the sign-in's own Unified Login configuration (ADR-0048). */
  instagram?: ProviderClient & { config: string };
}

/** The ways in the sign-in page offers, by Better Auth's provider id, with Instagram first (ADR-0048). */
export const WAYS = [
  { name: 'instagram', label: 'Instagram' },
  { name: 'google', label: 'Google' },
  { name: 'github', label: 'GitHub' },
  { name: 'facebook', label: 'Facebook' },
] as const;

export type Way = (typeof WAYS)[number]['name'];

/** An Instagram account a person signed in with: its ID, and its handle without the @ and in lower case. */
export interface InstagramAccount {
  id: string;
  handle: string;
}

/** The domain of the stand-in addresses of people whose provider gave no verified address. */
export const NO_EMAIL = 'no-email.cmokit.invalid';

/** A stand-in address, unique to a provider's subject, that is never taken as proven. */
export function standIn(provider: string, subject: string): string {
  return `${provider}-${subject.toLowerCase().replace(/[^a-z0-9]/g, '')}@${NO_EMAIL}`;
}

/** The Graph API version CMOKit calls, as the content server's Instagram connection does (ADR-0045). */
const GRAPH = 'https://graph.facebook.com/v27.0';

type Fetch = typeof fetch;

async function json(response: Response, what: string): Promise<any> {
  if (!response.ok) throw new Error(`${what} answered ${response.status}`);
  return response.json();
}

/** The value at `key` of an object Meta sent, read without trusting its shape. */
function field(value: unknown, key: string): unknown {
  if (typeof value !== 'object' || value === null) return undefined;
  const found: unknown = Reflect.get(value, key);
  return found;
}

/** A Page a person shared, with its own token where Meta gave one. */
export interface SharedPage {
  id: string;
  name: string;
  token: string | null;
}

/**
 * The first Instagram professional account linked to one of the Pages a person shared, as Meta lists
 * them at /me/accounts, with its handle without the @ and in lower case, and that Page; null when no
 * Page has one (ADR-0090).
 */
export function instagramOf(pages: unknown): (InstagramAccount & { page: SharedPage }) | null {
  const data = field(pages, 'data');
  for (const page of Array.isArray(data) ? data : []) {
    const ig = field(page, 'instagram_business_account');
    const raw = field(ig, 'id');
    const id = typeof raw === 'number' ? String(raw) : raw;
    const username = field(ig, 'username');
    const handle = typeof username === 'string' ? username.replace(/^@/, '').toLowerCase() : '';
    if (typeof id !== 'string' || !id || !handle) continue;
    const pageId = field(page, 'id');
    const name = field(page, 'name');
    const token = field(page, 'access_token');
    return {
      id,
      handle,
      page: {
        id: typeof pageId === 'string' ? pageId : '',
        name: typeof name === 'string' ? name : '',
        token: typeof token === 'string' && token ? token : null,
      },
    };
  }
  return null;
}

/**
 * Instagram through the Meta app's Facebook Login for Business configuration (ADR-0048): the
 * configuration, not a scope list, says what Meta asks for. It gives a user access token, the one
 * kind Meta supports on phones (ADR-0090). The person's own Meta login names the account, not a
 * business account they manage, which others may manage too; the Instagram account comes from the
 * Pages they shared, by its ID and handle, and is passed to `shared`.
 */
export function instagramProvider(
  client: ProviderClient & { config: string },
  redirectURI: string,
  shared: (metaId: string, account: InstagramAccount) => Promise<void>,
  send: Fetch = (input, init) => fetch(input, init),
) {
  return {
    providerId: 'instagram',
    clientId: client.id,
    clientSecret: client.secret,
    authorizationUrl: 'https://www.facebook.com/dialog/oauth',
    authorizationUrlParams: { config_id: client.config },
    redirectURI,
    pkce: false,
    async getToken({ code }: { code: string }) {
      const token = await json(
        await send(
          `${GRAPH}/oauth/access_token?${new URLSearchParams({
            client_id: client.id,
            client_secret: client.secret,
            redirect_uri: redirectURI,
            code,
          })}`,
        ),
        'Instagram token',
      );
      if (typeof token.access_token !== 'string') throw new Error('Instagram sent no token');
      return { accessToken: token.access_token as string, tokenType: 'bearer' };
    },
    async getUserInfo(tokens: { accessToken?: string | undefined }) {
      const headers = { authorization: `Bearer ${tokens.accessToken}` };
      const user = await json(await send(`${GRAPH}/me?fields=id`, { headers }), 'Meta user');
      if ((typeof user.id !== 'string' && typeof user.id !== 'number') || !user.id)
        throw new Error('Meta sent no user id');
      const pages = await json(
        await send(
          `${GRAPH}/me/accounts?fields=${encodeURIComponent('instagram_business_account{id,username}')}&limit=100`,
          { headers },
        ),
        'Pages',
      );
      const account = instagramOf(pages);
      if (!account) throw new Error('No Instagram account was shared');
      const id = String(user.id);
      await shared(id, { id: account.id, handle: account.handle });
      return { id, email: standIn('instagram', id), emailVerified: false, name: account.handle };
    },
  };
}

/**
 * Better Auth's own providers for Google, GitHub and Facebook, each sent back to the one callback.
 * `known` gives, for an address a person already holds, the value Better Auth knows their account by,
 * so Google or GitHub at any of their addresses reaches that account (ADR-0082).
 */
export function socialProviders(
  settings: ProviderSettings,
  redirectURI: string,
  known: (address: string) => Promise<string | undefined>,
) {
  const reach = async (address: unknown) => {
    const key = typeof address === 'string' ? await known(address) : undefined;
    return key ? { email: key } : {};
  };
  return {
    ...(settings.google
      ? {
          google: {
            clientId: settings.google.id,
            clientSecret: settings.google.secret,
            redirectURI,
            mapProfileToUser: (profile: { email?: unknown }) => reach(profile.email),
          },
        }
      : {}),
    ...(settings.github
      ? {
          github: {
            clientId: settings.github.id,
            clientSecret: settings.github.secret,
            redirectURI,
            mapProfileToUser: (profile: { email?: unknown }) => reach(profile.email),
          },
        }
      : {}),
    ...(settings.facebook
      ? {
          facebook: {
            clientId: settings.facebook.id,
            clientSecret: settings.facebook.secret,
            redirectURI,
            // Facebook's address is not taken as verified, so it never joins one account to another.
            mapProfileToUser: (profile: { id?: string; sub?: string }) => ({
              email: standIn('facebook', String(profile.id ?? profile.sub)),
              emailVerified: false,
            }),
          },
        }
      : {}),
  };
}
