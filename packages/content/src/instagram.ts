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

/** One of the brand's Instagram posts, as the boost card shows it. */
export interface InstagramPost {
  /** Its media ID. */
  id: string;
  /** Its permalink. */
  link: string;
  caption: string;
  /** Reel, Carousel, Photo or Video. */
  kind: string;
}

/** Everything a boost runs with, in Meta's own terms; amounts in the currency's smallest unit. */
export interface BoostPlan {
  account: string;
  page: string;
  instagram: string;
  media: string;
  name: string;
  budget: number;
  per: 'day' | 'total';
  start: string;
  end: string;
  audience: { countries: string[]; age_min: number; age_max: number };
  special_ad_categories: string[];
}

/** What a running boost has done, as Meta reports it; spend in the currency itself, such as 4.2 for $4.20. */
export interface BoostNumbers {
  /** The ad's effective_status, such as ACTIVE, IN_PROCESS or PAUSED. */
  delivery: string;
  spend: number;
  impressions: number;
  reach: number;
  clicks: number;
}

/** One track or original sound the account may use in a Reel, as Instagram's Audio API lists it (ADR-0055). */
export interface InstagramAudio {
  id: string;
  title: string;
  artist: string;
  /** Its length in whole seconds. */
  seconds: number;
  /** Whether Meta allows it in ads, so a Reel that uses it can be boosted. */
  adsEligible: boolean;
  /** Where the person can hear it on Instagram. */
  preview: string;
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
  /** One of the account's recent posts, by its link or media ID; null when it is not one of them. */
  post(token: string, account: string, post: string): Promise<InstagramPost | null>;
  /** Music or original sounds the account may use in a Reel: those matching `query`, or trending ones without it. */
  audio(token: string, account: string, search: { type: 'music' | 'original_sound'; query?: string }): Promise<InstagramAudio[]>;
  /** The brand's ad accounts, with the ads configuration; absent without one (ADR-0054). */
  ads?: {
    /** Meta's login page for the brand's ad accounts, which comes back to the same redirect address. */
    loginUrl(state: string): string;
    /** Trades the code for the portfolio's token, and the ad accounts it was given, which may be none. */
    connect(code: string): Promise<{ token: string; id: string; adAccounts: AdAccount[] }>;
    /** The Pages and ad accounts the system user `user` was given, read again with its token. */
    assets(token: string, user: string): Promise<MetaAssets>;
    /** Whether Meta can boost the post now, and if not, why. */
    boostable(token: string, media: string): Promise<{ eligible: boolean; reasons: string[] }>;
    /** Sets the ad account's spend limit, written in the currency itself, such as 23.5 for $23.50, as Meta takes it. */
    spendCap(token: string, account: string, limit: number): Promise<void>;
    /**
     * Runs the plan: a paused campaign, its ad set, the post's creative and its ad, then starts the
     * campaign. `made` hears each ID as it is made, so a failure partway still says what exists.
     */
    boost(token: string, plan: BoostPlan, made: (ids: { campaign?: string; ad_set?: string; creative?: string; ad?: string }) => void): Promise<void>;
    /** What the ad has done since it started. */
    results(token: string, ad: string): Promise<BoostNumbers>;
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

/** The shortcode in an Instagram post link, such as ABC123 in instagram.com/reel/ABC123/; null when there is none. */
export function shortcode(link: string): string | null {
  return /instagram\.com\/(?:[^/?#]+\/)?(?:p|reel|reels|tv)\/([A-Za-z0-9_-]+)/.exec(link)?.[1] ?? null;
}

const kindOf = (media: Record<string, any>): string => {
  if (media.media_product_type === 'REELS') return 'Reel';
  if (media.media_type === 'CAROUSEL_ALBUM') return 'Carousel';
  return media.media_type === 'VIDEO' ? 'Video' : 'Photo';
};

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

  const send = async (path: string, params: Record<string, string | number | object>) => {
    const body = new URLSearchParams();
    for (const [name, value] of Object.entries(params)) body.set(name, typeof value === 'object' ? JSON.stringify(value) : String(value));
    const response = await get(`${GRAPH}${path}`, { method: 'POST', body });
    const answer = await response.json().catch(() => ({})) as Record<string, any>;
    if (!response.ok || answer.error) {
      const error = answer.error ?? {};
      // Meta's error_user_msg says what to change, where it gives one.
      const message = String(error.error_user_msg ?? error.message ?? `Meta answered ${response.status}`);
      throw new InstagramError(message, typeof error.code === 'number' ? error.code : undefined);
    }
    return answer;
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

    async post(token, account, post) {
      const media = await graph(`/${account}/media`, { fields: 'id,permalink,caption,media_type,media_product_type', limit: '50', access_token: token });
      const wanted = shortcode(post);
      const found = ((media.data ?? []) as Record<string, any>[])
        .find((m) => m.id === post || (wanted !== null && shortcode(String(m.permalink ?? '')) === wanted));
      if (!found) return null;
      return { id: String(found.id), link: String(found.permalink ?? ''), caption: String(found.caption ?? ''), kind: kindOf(found) };
    },

    async audio(token, account, search) {
      const found = await graph('/ig_audio', {
        audio_type: search.type, user_id: account, ...(search.query ? { search_query: search.query } : {}), access_token: token,
      });
      // Meta's guide answers with an audio list, where other Graph lists use data.
      return ((found.audio ?? found.data ?? []) as Record<string, any>[]).filter((a) => a.audio_id !== undefined).map((a) => ({
        id: String(a.audio_id), title: String(a.title ?? ''), artist: String(a.display_artist ?? ''),
        seconds: Math.round(Number(a.duration_in_ms ?? 0) / 1000), adsEligible: a.is_ads_eligible === true,
        preview: String(a.on_platform_audio_preview_link ?? ''),
      }));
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
        async boostable(token: string, media: string) {
          const read = await graph(`/${media}`, { fields: 'boost_eligibility_info', access_token: token });
          const info = (read.boost_eligibility_info ?? {}) as Record<string, any>;
          const reason = info.boost_ineligible_reason;
          return {
            eligible: info.eligible_to_boost !== false,
            reasons: (Array.isArray(reason) ? reason : reason ? [reason] : []).map(String),
          };
        },
        async spendCap(token: string, account: string, limit: number) {
          await send(`/${account}`, { spend_cap: limit, access_token: token });
        },
        async boost(token: string, plan: BoostPlan, made: (ids: { campaign?: string; ad_set?: string; creative?: string; ad?: string }) => void) {
          // A boost promotes the post for engagement on Instagram. The campaign starts paused and is
          // started last, so a refusal partway leaves nothing that spends.
          const campaign = String((await send(`/${plan.account}/campaigns`, {
            name: plan.name, objective: 'OUTCOME_ENGAGEMENT', status: 'PAUSED',
            special_ad_categories: plan.special_ad_categories,
            // The budget is the ad set's own, which Meta's v24 change asks to say outright.
            is_adset_budget_sharing_enabled: 'false',
            access_token: token,
          })).id);
          made({ campaign });
          const ad_set = String((await send(`/${plan.account}/adsets`, {
            name: plan.name, campaign_id: campaign, status: 'ACTIVE',
            [plan.per === 'day' ? 'daily_budget' : 'lifetime_budget']: plan.budget,
            start_time: plan.start, end_time: plan.end,
            billing_event: 'IMPRESSIONS', optimization_goal: 'POST_ENGAGEMENT', destination_type: 'ON_POST',
            bid_strategy: 'LOWEST_COST_WITHOUT_CAP',
            targeting: {
              geo_locations: { countries: plan.audience.countries },
              age_min: plan.audience.age_min, age_max: plan.audience.age_max,
              publisher_platforms: ['instagram'],
              // The audience the person approved, not one Meta widens.
              targeting_automation: { advantage_audience: 0 },
            },
            access_token: token,
          })).id);
          made({ ad_set });
          const creative = String((await send(`/${plan.account}/adcreatives`, {
            name: plan.name, object_id: plan.page, instagram_user_id: plan.instagram, source_instagram_media_id: plan.media,
            access_token: token,
          })).id);
          made({ creative });
          const ad = String((await send(`/${plan.account}/ads`, {
            name: plan.name, adset_id: ad_set, creative: { creative_id: creative }, status: 'ACTIVE', access_token: token,
          })).id);
          made({ ad });
          await send(`/${campaign}`, { status: 'ACTIVE', access_token: token });
        },
        async results(token: string, ad: string) {
          const status = await graph(`/${ad}`, { fields: 'effective_status', access_token: token });
          const insights = await graph(`/${ad}/insights`, { fields: 'spend,impressions,reach,clicks', date_preset: 'maximum', access_token: token });
          const row = ((insights.data ?? []) as Record<string, any>[])[0] ?? {};
          const count = (value: unknown) => Number(value ?? 0) || 0;
          return {
            delivery: String(status.effective_status ?? 'UNKNOWN'),
            spend: count(row.spend), impressions: count(row.impressions), reach: count(row.reach), clicks: count(row.clicks),
          };
        },
      },
    } : {}),
  };
}
