// Instagram, through the Instagram API with Unified Login (ADR-0045), which is built on Facebook Login
// for Business. Only a brand connects: its user logs in, picks the business portfolio that owns the
// brand's Instagram account, and CMOKit gets a token for that portfolio that does not expire. A person
// on the brand's waitlist never logs in: they comment their referral code on one of the brand's Reels,
// which proves the handle is theirs. The same Meta app, with a configuration of its own for ads, shares
// the brand's ad accounts with CMOKit for paid promotion (ADR-0054). It uses fetch alone.

/** The most recent Reels whose comments are read, which keeps a count within a Worker's subrequests. */
export const REELS_COUNTED = 25;
/** The Graph API version CMOKit calls, as in Meta's Unified Login guide. */
export const GRAPH_VERSION = 'v27.0';

const LOGIN = 'https://www.facebook.com/dialog/oauth';
const GRAPH = `https://graph.facebook.com/${GRAPH_VERSION}`;

/** One comment on one of the brand's Reels: who wrote it and what it says. */
export interface ReelComment {
  reel: string;
  username: string;
  text: string;
}

/** What Meta's account_status numbers mean, in the words the setup shows. */
export const AD_ACCOUNT_STATUS: Record<number, string> = {
  1: 'active', 2: 'disabled', 3: 'unsettled', 7: 'pending risk review', 8: 'pending settlement',
  9: 'in grace period', 100: 'pending closure', 101: 'closed',
};

/** One ad account the brand shared with CMOKit, as Meta reports it. */
export interface AdAccount {
  /** Meta's ID, with its act_ prefix. */
  id: string;
  name: string;
  currency: string;
  /** In AD_ACCOUNT_STATUS's words. */
  status: string;
}

/** A Page the brand shared with CMOKit, and the Instagram account linked to it, if any. */
export interface MetaPage {
  id: string;
  name: string;
  instagram: { id: string; username: string } | null;
}

/** An ad account the brand shared, with what the setup check reads on it. */
export interface MetaAdAccount extends AdAccount {
  /** Meta's account_status number. */
  code: number;
  /** Meta's disable_reason number; 0 is none. */
  disableReason: number;
  /** Whether it has a payment method. Meta hides it on a disabled account. */
  funded: boolean;
  /** Meta's spend_cap, in the currency's smallest unit; '0' is none. */
  spendCap: string;
  /** What the token may do on it, such as ADVERTISE or MANAGE. */
  tasks: string[];
  /** The IDs of the Instagram accounts it can run ads as. */
  instagram: string[];
}

/** What the brand shared with CMOKit for ads, as Meta reports it now. */
export interface MetaAssets {
  pages: MetaPage[];
  adAccounts: MetaAdAccount[];
}

export interface InstagramApp {
  /** Meta's login page for the brand, which comes back to the redirect address with `state`. */
  loginUrl(state: string): string;
  /** Trades the code Meta sent back for the portfolio's token, and the brand's Instagram account. */
  connect(code: string): Promise<{ token: string; id: string; username: string }>;
  /** The comments on the account's most recent Reels, the first page of each. */
  reelComments(token: string, account: string): Promise<{ reels: number; comments: ReelComment[] }>;
  /** The brand's ad accounts, with the ads configuration; absent without one (ADR-0054). */
  ads?: {
    /** Meta's login page for the brand's ad accounts, which comes back to the same redirect address. */
    loginUrl(state: string): string;
    /** Trades the code for the portfolio's token, and the ad accounts it was given, which may be none. */
    connect(code: string): Promise<{ token: string; id: string; adAccounts: AdAccount[] }>;
    /** The Pages and ad accounts the system user `user` was given, read again with its token. */
    assets(token: string, user: string): Promise<MetaAssets>;
  };
}

export interface InstagramOptions {
  /** The Meta app's ID, from App settings > Basic. */
  appId: string;
  /** The Meta app's secret, from the same page. */
  appSecret: string;
  /** The Facebook Login for Business configuration made under API setup with Unified login. */
  configId: string;
  /** Where Meta sends the brand back, as saved in that configuration: https://app.cmokit.ai/instagram/callback. */
  redirectUri: string;
  /**
   * The Facebook Login for Business configuration for ads: a system-user token with ads_management,
   * ads_read, business_management, pages_show_list, pages_read_engagement and instagram_basic, and the
   * brand's ad accounts, Pages and Instagram accounts as assets. Absent, ads are not offered.
   */
  adsConfigId?: string;
  fetch?: typeof fetch;
}

/** A refusal by Meta, with what it said and its error code. */
export class InstagramError extends Error {
  override name = 'InstagramError';
  /** Meta's error code, where it gave one. */
  readonly code?: number;
  constructor(message: string, code?: number) {
    super(message);
    if (code !== undefined) this.code = code;
  }
}

export function instagramApp(options: InstagramOptions): InstagramApp {
  const get = options.fetch ?? fetch;
  const graph = async (path: string, params: Record<string, string>) => {
    const url = new URL(`${GRAPH}${path}`);
    for (const [name, value] of Object.entries(params)) url.searchParams.set(name, value);
    const response = await get(url.toString());
    const body = await response.json().catch(() => ({})) as Record<string, any>;
    if (!response.ok || body.error) {
      throw new InstagramError(String(body.error?.message ?? `Meta answered ${response.status}`), typeof body.error?.code === 'number' ? body.error.code : undefined);
    }
    return body;
  };

  const login = (configId: string, state: string, systemUser = false) => {
    const url = new URL(LOGIN);
    url.searchParams.set('client_id', options.appId);
    url.searchParams.set('config_id', configId);
    url.searchParams.set('redirect_uri', options.redirectUri);
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('state', state);
    // Meta's guide: a login for a system-user access token must override the default response type.
    if (systemUser) url.searchParams.set('override_default_response_type', 'true');
    return url.toString();
  };
  const exchange = async (code: string): Promise<string> => {
    const granted = await graph('/oauth/access_token', {
      client_id: options.appId, client_secret: options.appSecret, redirect_uri: options.redirectUri, code,
    });
    if (typeof granted.access_token !== 'string') throw new InstagramError('Meta gave no token');
    return granted.access_token;
  };
  const { adsConfigId } = options;

  return {
    loginUrl: (state) => login(options.configId, state),

    async connect(code) {
      const token = await exchange(code);
      const accounts = await graph('/me/assigned_instagram_accounts', { fields: 'id,username', access_token: token });
      const account = ((accounts.data ?? []) as { id?: string; username?: string }[])[0];
      if (!account?.id || typeof account.username !== 'string') throw new InstagramError('No Instagram account was shared');
      return { token, id: String(account.id), username: account.username.toLowerCase() };
    },

    async reelComments(token, account) {
      const media = await graph(`/${account}/media`, { fields: 'id,media_product_type', limit: '50', access_token: token });
      const reels = ((media.data ?? []) as { id: string; media_product_type?: string }[])
        .filter((m) => m.media_product_type === 'REELS').slice(0, REELS_COUNTED);
      const comments: ReelComment[] = [];
      for (const reel of reels) {
        const page = await graph(`/${reel.id}/comments`, { fields: 'username,text', limit: '100', access_token: token });
        for (const c of (page.data ?? []) as { username?: string; text?: string }[]) {
          if (c.username) comments.push({ reel: reel.id, username: c.username.toLowerCase(), text: c.text ?? '' });
        }
      }
      return { reels: reels.length, comments };
    },

    ...(adsConfigId ? {
      ads: {
        loginUrl: (state: string) => login(adsConfigId, state, true),
        async connect(code: string) {
          const token = await exchange(code);
          // The token is the portfolio's system user's, whose ad accounts are those the brand picked.
          const me = await graph('/me', { fields: 'id', access_token: token });
          if (typeof me.id !== 'string') throw new InstagramError('Meta gave no user for the token');
          const assigned = await graph(`/${me.id}/assigned_ad_accounts`, { fields: 'id,name,currency,account_status', limit: '100', access_token: token });
          const adAccounts = ((assigned.data ?? []) as { id?: string; name?: string; currency?: string; account_status?: number }[])
            .filter((a) => typeof a.id === 'string')
            .map((a) => ({
              id: a.id!, name: a.name ?? a.id!, currency: a.currency ?? '',
              status: AD_ACCOUNT_STATUS[a.account_status ?? 0] ?? `status ${a.account_status}`,
            }));
          return { token, id: me.id, adAccounts };
        },
        async assets(token: string, user: string) {
          const pages = await graph(`/${user}/assigned_pages`, { fields: 'id,name,instagram_business_account{id,username}', limit: '100', access_token: token });
          const accounts = await graph(`/${user}/assigned_ad_accounts`, {
            fields: 'id,name,currency,account_status,disable_reason,funding_source,spend_cap,user_tasks', limit: '100', access_token: token,
          });
          const adAccounts: MetaAdAccount[] = [];
          for (const a of (accounts.data ?? []) as Record<string, any>[]) {
            if (typeof a.id !== 'string') continue;
            // A refusal here, such as on a disabled account, reads as no Instagram account it can use.
            const connected = await graph(`/${a.id}/connected_instagram_accounts`, { fields: 'id', limit: '100', access_token: token })
              .catch((error) => { if (error instanceof InstagramError) return { data: [] }; throw error; });
            const code = Number(a.account_status ?? 0);
            adAccounts.push({
              id: a.id, name: a.name ?? a.id, currency: a.currency ?? '', status: AD_ACCOUNT_STATUS[code] ?? `status ${code}`,
              code, disableReason: Number(a.disable_reason ?? 0), funded: Boolean(a.funding_source),
              spendCap: String(a.spend_cap ?? '0'), tasks: Array.isArray(a.user_tasks) ? a.user_tasks.map(String) : [],
              instagram: ((connected.data ?? []) as { id?: string }[]).flatMap((i) => (i.id ? [String(i.id)] : [])),
            });
          }
          return {
            pages: ((pages.data ?? []) as Record<string, any>[]).filter((p) => typeof p.id === 'string').map((p) => ({
              id: p.id, name: p.name ?? p.id,
              instagram: p.instagram_business_account?.id
                ? { id: String(p.instagram_business_account.id), username: String(p.instagram_business_account.username ?? '').toLowerCase() }
                : null,
            })),
            adAccounts,
          };
        },
      },
    } : {}),
  };
}
