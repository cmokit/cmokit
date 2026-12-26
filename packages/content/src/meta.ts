// Meta's Graph API, which the brand's Instagram (ADR-0045) and its paid promotion on Instagram and
// Facebook (ADR-0054) both call through the same Meta app. Ads have a Facebook Login for Business
// configuration of their own, which shares the brand's ad accounts, Pages and Instagram accounts with
// CMOKit as a system user's. It uses fetch alone.

/** The Graph API version CMOKit calls, as in Meta's Unified Login guide. */
const GRAPH_VERSION = 'v27.0';

const LOGIN = 'https://www.facebook.com/dialog/oauth';
const GRAPH = `https://graph.facebook.com/${GRAPH_VERSION}`;

/** A refusal by Meta, with what it said, its error code and subcode, and the trace Meta's support asks for. */
export class MetaError extends Error {
  override name = 'MetaError';
  /** Meta's error code, where it gave one. */
  readonly code?: number;
  /** Meta's error subcode, which says which case of the code it is. */
  readonly subcode?: number;
  /** Meta's trace ID for the request, which its support and developer tools look up. */
  readonly trace?: string;
  constructor(message: string, code?: number, more: { subcode?: number; trace?: string } = {}) {
    super(message);
    if (code !== undefined) this.code = code;
    if (more.subcode !== undefined) this.subcode = more.subcode;
    if (more.trace !== undefined) this.trace = more.trace;
  }

  /** Meta's code, subcode and trace in a line, such as "code 10, subcode 2207050, trace Abc"; empty when it gave none. */
  get detail(): string {
    return [
      this.code !== undefined && `code ${this.code}`,
      this.subcode !== undefined && `subcode ${this.subcode}`,
      this.trace && `trace ${this.trace}`,
    ]
      .filter(Boolean)
      .join(', ');
  }
}

/** A MetaError from the error in a Graph answer, with the message given. */
const refused = (message: string, error: Record<string, any>) =>
  new MetaError(message, typeof error.code === 'number' ? error.code : undefined, {
    ...(typeof error.error_subcode === 'number' ? { subcode: error.error_subcode } : {}),
    ...(typeof error.fbtrace_id === 'string' ? { trace: error.fbtrace_id } : {}),
  });

/** The Meta app every connection logs in through. */
export interface MetaAppOptions {
  /** The Meta app's ID, from App settings > Basic. */
  appId: string;
  /** The Meta app's secret, from the same page. */
  appSecret: string;
  /** Where Meta sends the brand back, as saved in the app's login configurations: https://app.cmokit.ai/instagram/callback. */
  redirectUri: string;
  fetch?: typeof fetch;
}

/** Graph reads and writes, and the app's login and code exchange, for Instagram and ads alike. */
export function metaGraph(options: MetaAppOptions) {
  const get = options.fetch ?? fetch;
  const graph = async (path: string, params: Record<string, string>) => {
    const url = new URL(`${GRAPH}${path}`);
    for (const [name, value] of Object.entries(params)) url.searchParams.set(name, value);
    const response = await get(url.toString());
    const body = (await response.json().catch(() => ({}))) as Record<string, any>;
    if (!response.ok || body.error) {
      throw refused(
        String(body.error?.message ?? `Meta answered ${response.status}`),
        body.error ?? {},
      );
    }
    return body;
  };

  const send = async (path: string, params: Record<string, string | number | object>) => {
    const body = new URLSearchParams();
    for (const [name, value] of Object.entries(params))
      body.set(name, typeof value === 'object' ? JSON.stringify(value) : String(value));
    const response = await get(`${GRAPH}${path}`, { method: 'POST', body });
    const answer = (await response.json().catch(() => ({}))) as Record<string, any>;
    if (!response.ok || answer.error) {
      const error = answer.error ?? {};
      // Meta's error_user_msg says what to change, where it gives one.
      const message = String(
        error.error_user_msg ?? error.message ?? `Meta answered ${response.status}`,
      );
      throw refused(message, error);
    }
    return answer;
  };

  /** A Graph delete, such as of a post (ADR-0028); Meta answers success. */
  const remove = async (path: string, params: Record<string, string>) => {
    const url = new URL(`${GRAPH}${path}`);
    for (const [name, value] of Object.entries(params)) url.searchParams.set(name, value);
    const response = await get(url.toString(), { method: 'DELETE' });
    const answer = (await response.json().catch(() => ({}))) as Record<string, any>;
    if (!response.ok || answer.error || answer.success === false) {
      const error = answer.error ?? {};
      throw refused(
        String(error.error_user_msg ?? error.message ?? `Meta answered ${response.status}`),
        error,
      );
    }
  };

  /** The permissions a token was granted, through Meta's debug_token, read with the app's own token. */
  const scopes = async (token: string): Promise<string[]> => {
    const read = await graph('/debug_token', {
      input_token: token,
      access_token: `${options.appId}|${options.appSecret}`,
    });
    const granted: unknown = read.data?.scopes;
    return Array.isArray(granted) ? granted.filter((s): s is string => typeof s === 'string') : [];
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
      client_id: options.appId,
      client_secret: options.appSecret,
      redirect_uri: options.redirectUri,
      code,
    });
    if (typeof granted.access_token !== 'string') throw new MetaError('Meta gave no token');
    return granted.access_token;
  };

  /**
   * Revokes a token CMOKit holds, through Meta's oauth/revoke, which takes the token both as the one
   * revoked and as the caller's, with the app's ID and secret. Used when a brand disconnects or is
   * erased, so the token stops working at Meta too.
   */
  const revoke = async (token: string): Promise<void> => {
    await graph('/oauth/revoke', {
      revoke_token: token,
      client_id: options.appId,
      client_secret: options.appSecret,
      access_token: token,
    });
  };

  return { graph, send, remove, scopes, login, exchange, revoke };
}

/** What Meta's account_status numbers mean, in the words the setup shows. */
export const AD_ACCOUNT_STATUS: Record<number, string> = {
  1: 'active',
  2: 'disabled',
  3: 'unsettled',
  7: 'pending risk review',
  8: 'pending settlement',
  9: 'in grace period',
  100: 'pending closure',
  101: 'closed',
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
  /** Its default payor and beneficiary for ads aimed at the EU, which Meta fills in for itself; null for none. */
  dsa: { payor: string; beneficiary: string } | null;
  /** The business portfolio that owns it, which finds a creator's post by its partnership ad code; null for none. */
  business: string | null;
}

/** A creator's post that a partnership ad code points to, as Meta's Advertisable Content Discovery API reads it. */
interface MetaPartnershipPost {
  id: string;
  link: string;
  caption: string;
  kind: string;
  /** AD_READY when Meta can run it as an ad now; otherwise INELIGIBLE, NEEDS_ATTENTION or EXCLUDED. */
  eligibility: string;
  /** Why it can't run now, in Meta's words. */
  errors: string[];
}

/** Everything a boost runs with, in Meta's own terms; amounts in the currency's smallest unit. */
export interface MetaBoostPlan {
  account: string;
  page: string;
  instagram: string;
  media: string;
  name: string;
  budget: number;
  per: 'day' | 'total';
  start: string;
  end: string;
  /** Countries, or a street address and the kilometres around it; locales are Meta's language keys. */
  audience: {
    countries: string[];
    place: { address: string; radius_km: number } | null;
    age_min: number;
    age_max: number;
    locales: number[];
  };
  /** Who pays for the ad and who it benefits, which an ad aimed at the EU must say. */
  dsa?: { payor: string; beneficiary: string };
  special_ad_categories: string[];
  /** Where a boost for visits sends people: the piece's tracked link. Absent for any other goal. */
  link?: string;
  /** A boost for messages: its Send message button opens a conversation in the brand's Instagram inbox. */
  messages?: boolean;
  /** The creator's partnership ad code, for a partnership ad of their post; `media` is then unused. */
  code?: string;
  /** One of a paid test's boosts: its campaign stays paused, to start once Meta's A/B test holds every one. */
  hold?: boolean;
}

/** A paid test's boosts as one of Meta's A/B tests (ADR-0090): each campaign a cell of its own share. */
export interface MetaTestPlan {
  name: string;
  start: string;
  end: string;
  cells: { name: string; campaign: string; share: number }[];
}

/** What a running boost has done, as Meta reports it; spend in the currency itself, such as 4.2 for $4.20. */
export interface BoostNumbers {
  /** The ad's effective_status, such as ACTIVE, IN_PROCESS or PAUSED. */
  delivery: string;
  spend: number;
  impressions: number;
  reach: number;
  /** Every click on the ad, likes and taps on the profile included. */
  clicks: number;
  /** Clicks on the ad's link, the result a boost for visits is judged by. */
  link_clicks: number;
  /** Conversations the ad started in the brand's Instagram inbox, the result a boost for messages is judged by. */
  conversations: number;
}

/** What the brand shared with CMOKit for ads, as Meta reports it now. */
export interface MetaAssets {
  pages: MetaPage[];
  adAccounts: MetaAdAccount[];
}

/** The brand's ad accounts, through the ads configuration (ADR-0054). */
export interface MetaAdsApp {
  /** Meta's login page for the brand's ad accounts, which comes back to the same redirect address. */
  loginUrl(state: string): string;
  /** Trades the code for the portfolio's token, and the ad accounts it was given, which may be none. */
  connect(code: string): Promise<{ token: string; id: string; adAccounts: AdAccount[] }>;
  /** Revokes the portfolio's token at Meta. */
  revoke?(token: string): Promise<void>;
  /** The Pages and ad accounts the system user `user` was given, read again with its token. */
  assets(token: string, user: string): Promise<MetaAssets>;
  /** Meta's languages for ads whose names start with `q`, each with its key. */
  locales(token: string, q: string): Promise<{ key: number; name: string }[]>;
  /** The creator's post that a partnership ad code points to, through the brand's portfolio and Instagram account; null when none. */
  partnership(
    token: string,
    business: string,
    instagram: string,
    code: string,
  ): Promise<MetaPartnershipPost | null>;
  /** Whether Meta can boost the post now, and if not, why. */
  boostable(token: string, media: string): Promise<{ eligible: boolean; reasons: string[] }>;
  /** Sets the ad account's spend limit, written in the currency itself, such as 23.5 for $23.50, as Meta takes it. */
  spendCap(token: string, account: string, limit: number): Promise<void>;
  /**
   * Runs the plan: a paused campaign, its ad set, the post's creative and its ad, then starts the
   * campaign, unless the plan holds it for a test. `made` hears each ID as it is made, so a failure
   * partway still says what exists.
   */
  boost(
    token: string,
    plan: MetaBoostPlan,
    made: (ids: { campaign?: string; ad_set?: string; creative?: string; ad?: string }) => void,
  ): Promise<void>;
  /**
   * Makes Meta's A/B test of the campaigns, in the brand's business portfolio, so each person is in one
   * cell only, and answers its ID. It starts no campaign.
   */
  test(token: string, business: string, plan: MetaTestPlan): Promise<string>;
  /** What the ad has done since it started. */
  results(token: string, ad: string): Promise<BoostNumbers>;
  /**
   * Changes a running boost: the campaign's status (PAUSED stops delivery, ACTIVE restarts it, ARCHIVED
   * ends it for good), and the ad set's budget, in the currency's smallest unit, or its end.
   */
  change(
    token: string,
    made: { campaign: string; ad_set: string },
    change: MetaBoostChange,
  ): Promise<void>;
}

/** A change to a running boost, in Meta's own terms. */
export interface MetaBoostChange {
  status?: 'ACTIVE' | 'PAUSED' | 'ARCHIVED';
  budget?: { amount: number; per: 'day' | 'total' };
  end?: string;
}

export interface MetaAdsOptions extends MetaAppOptions {
  /**
   * The Facebook Login for Business configuration for ads: a system-user token with ads_management,
   * ads_read, business_management, pages_show_list, pages_read_engagement, instagram_basic and, for
   * partnership ads, instagram_branded_content_ads_brand, and the
   * brand's ad accounts, Pages and Instagram accounts as assets.
   */
  configId: string;
}

export function metaAdsApp(options: MetaAdsOptions): MetaAdsApp {
  const { graph, send, login, exchange, revoke } = metaGraph(options);
  return {
    loginUrl: (state: string) => login(options.configId, state, true),
    revoke,
    async connect(code: string) {
      const token = await exchange(code);
      // The token is the portfolio's system user's, whose ad accounts are those the brand picked.
      const me = await graph('/me', { fields: 'id', access_token: token });
      if (typeof me.id !== 'string') throw new MetaError('Meta gave no user for the token');
      const assigned = await graph(`/${me.id}/assigned_ad_accounts`, {
        fields: 'id,name,currency,account_status',
        limit: '100',
        access_token: token,
      });
      const adAccounts = (
        (assigned.data ?? []) as {
          id?: string;
          name?: string;
          currency?: string;
          account_status?: number;
        }[]
      )
        .filter((a) => typeof a.id === 'string')
        .map((a) => ({
          id: a.id!,
          name: a.name ?? a.id!,
          currency: a.currency ?? '',
          status: AD_ACCOUNT_STATUS[a.account_status ?? 0] ?? `status ${a.account_status}`,
        }));
      return { token, id: me.id, adAccounts };
    },
    async assets(token: string, user: string) {
      const pages = await graph(`/${user}/assigned_pages`, {
        fields: 'id,name,instagram_business_account{id,username}',
        limit: '100',
        access_token: token,
      });
      const accounts = await graph(`/${user}/assigned_ad_accounts`, {
        fields:
          'id,name,currency,account_status,disable_reason,funding_source,spend_cap,user_tasks,default_dsa_payor,default_dsa_beneficiary,business',
        limit: '100',
        access_token: token,
      });
      const adAccounts: MetaAdAccount[] = [];
      for (const a of (accounts.data ?? []) as Record<string, any>[]) {
        if (typeof a.id !== 'string') continue;
        // A refusal here, such as on a disabled account, reads as no Instagram account it can use.
        const connected = await graph(`/${a.id}/connected_instagram_accounts`, {
          fields: 'id',
          limit: '100',
          access_token: token,
        }).catch((error) => {
          if (error instanceof MetaError) return { data: [] };
          throw error;
        });
        const code = Number(a.account_status ?? 0);
        adAccounts.push({
          id: a.id,
          name: a.name ?? a.id,
          currency: a.currency ?? '',
          status: AD_ACCOUNT_STATUS[code] ?? `status ${code}`,
          code,
          disableReason: Number(a.disable_reason ?? 0),
          funded: Boolean(a.funding_source),
          spendCap: String(a.spend_cap ?? '0'),
          tasks: Array.isArray(a.user_tasks) ? a.user_tasks.map(String) : [],
          instagram: ((connected.data ?? []) as { id?: string }[]).flatMap((i) =>
            i.id ? [String(i.id)] : [],
          ),
          dsa:
            a.default_dsa_payor && a.default_dsa_beneficiary
              ? {
                  payor: String(a.default_dsa_payor),
                  beneficiary: String(a.default_dsa_beneficiary),
                }
              : null,
          business: a.business?.id ? String(a.business.id) : null,
        });
      }
      return {
        pages: ((pages.data ?? []) as Record<string, any>[])
          .filter((p) => typeof p.id === 'string')
          .map((p) => ({
            id: p.id,
            name: p.name ?? p.id,
            instagram: p.instagram_business_account?.id
              ? {
                  id: String(p.instagram_business_account.id),
                  username: String(p.instagram_business_account.username ?? '').toLowerCase(),
                }
              : null,
          })),
        adAccounts,
      };
    },
    async locales(token: string, q: string) {
      const found = await graph('/search', {
        type: 'adlocale',
        q,
        limit: '25',
        access_token: token,
      });
      return ((found.data ?? []) as { key?: unknown; name?: unknown }[])
        .filter((l) => typeof l.name === 'string' && Number.isInteger(Number(l.key)))
        .map((l) => ({ key: Number(l.key), name: String(l.name) }));
    },
    async partnership(token: string, business: string, instagram: string, code: string) {
      // The Advertisable Content Discovery API, which replaced branded_content_advertisable_medias on 2026-12-01.
      const found = await graph(`/${business}/partnership-ads-advertisable-content`, {
        ig_user_id: instagram,
        ad_codes: JSON.stringify([code]),
        fields:
          'content_id,platform,media_type,caption,permalink,partnership_info{ad_eligibility,eligibility_errors}',
        access_token: token,
      });
      const row = ((found.data ?? []) as Record<string, any>[]).find(
        (r) => typeof r.content_id === 'string' && r.platform !== 'FACEBOOK',
      );
      if (!row) return null;
      const info = (row.partnership_info ?? {}) as Record<string, any>;
      return {
        id: row.content_id,
        link: String(row.permalink ?? ''),
        caption: String(row.caption ?? ''),
        kind: String(row.media_type ?? '').toLowerCase(),
        eligibility: String(info.ad_eligibility ?? 'INELIGIBLE'),
        errors: ((info.eligibility_errors ?? []) as Record<string, any>[])
          .filter(
            (e) => e.severity === undefined || e.severity === 'error' || e.severity === 'warning',
          )
          .map((e) => String(e.message ?? e.code ?? ''))
          .filter(Boolean),
      };
    },
    async boostable(token: string, media: string) {
      const read = await graph(`/${media}`, {
        fields: 'boost_eligibility_info',
        access_token: token,
      });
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
    async boost(
      token: string,
      plan: MetaBoostPlan,
      made: (ids: { campaign?: string; ad_set?: string; creative?: string; ad?: string }) => void,
    ) {
      // A boost promotes the post on Instagram, for engagement on the post, for visits to its link, or for
      // messages to the brand's Instagram inbox (Meta's click to Instagram Direct ad).
      // The campaign starts paused and is started last, so a refusal partway leaves nothing that spends.
      const campaign = String(
        (
          await send(`/${plan.account}/campaigns`, {
            name: plan.name,
            objective: plan.link ? 'OUTCOME_TRAFFIC' : 'OUTCOME_ENGAGEMENT',
            status: 'PAUSED',
            special_ad_categories: plan.special_ad_categories,
            // The budget is the ad set's own, which Meta's v24 change asks to say outright.
            is_adset_budget_sharing_enabled: 'false',
            access_token: token,
          })
        ).id,
      );
      made({ campaign });
      const ad_set = String(
        (
          await send(`/${plan.account}/adsets`, {
            name: plan.name,
            campaign_id: campaign,
            status: 'ACTIVE',
            [plan.per === 'day' ? 'daily_budget' : 'lifetime_budget']: plan.budget,
            start_time: plan.start,
            end_time: plan.end,
            billing_event: 'IMPRESSIONS',
            ...(plan.link
              ? { optimization_goal: 'LINK_CLICKS', destination_type: 'WEBSITE' }
              : plan.messages
                ? {
                    optimization_goal: 'CONVERSATIONS',
                    destination_type: 'INSTAGRAM_DIRECT',
                    promoted_object: { page_id: plan.page },
                  }
                : { optimization_goal: 'POST_ENGAGEMENT', destination_type: 'ON_POST' }),
            bid_strategy: 'LOWEST_COST_WITHOUT_CAP',
            targeting: {
              // A place is a street address and the kilometres around it; CMOKit sends a place or countries, never both.
              geo_locations: plan.audience.place
                ? {
                    custom_locations: [
                      {
                        address_string: plan.audience.place.address,
                        radius: plan.audience.place.radius_km,
                        distance_unit: 'kilometer',
                      },
                    ],
                  }
                : { countries: plan.audience.countries },
              age_min: plan.audience.age_min,
              age_max: plan.audience.age_max,
              ...(plan.audience.locales.length ? { locales: plan.audience.locales } : {}),
              publisher_platforms: ['instagram'],
              // The audience the person approved, not one Meta widens.
              targeting_automation: { advantage_audience: 0 },
            },
            // Sent together for an ad aimed at the EU; Meta keeps neither for anywhere else.
            ...(plan.dsa
              ? { dsa_payor: plan.dsa.payor, dsa_beneficiary: plan.dsa.beneficiary }
              : {}),
            access_token: token,
          })
        ).id,
      );
      made({ ad_set });
      const creative = String(
        (
          await send(`/${plan.account}/adcreatives`, {
            name: plan.name,
            object_id: plan.page,
            // A partnership ad runs the creator's post by the code they shared, with the brand as its sponsor and both names shown.
            ...(plan.code
              ? {
                  branded_content: { instagram_boost_post_access_token: plan.code, ad_format: 1 },
                  facebook_branded_content: { sponsor_page_id: plan.page },
                  instagram_branded_content: { sponsor_id: plan.instagram },
                }
              : { instagram_user_id: plan.instagram, source_instagram_media_id: plan.media }),
            ...(plan.link
              ? { call_to_action: { type: 'LEARN_MORE', value: { link: plan.link } } }
              : {}),
            // Meta's example for an existing Instagram post gives the Send message button Instagram's own address.
            ...(plan.messages
              ? {
                  call_to_action: {
                    type: 'INSTAGRAM_MESSAGE',
                    value: { link: 'https://www.instagram.com' },
                  },
                }
              : {}),
            access_token: token,
          })
        ).id,
      );
      made({ creative });
      const ad = String(
        (
          await send(`/${plan.account}/ads`, {
            name: plan.name,
            adset_id: ad_set,
            creative: { creative_id: creative },
            status: 'ACTIVE',
            access_token: token,
          })
        ).id,
      );
      made({ ad });
      if (!plan.hold) await send(`/${campaign}`, { status: 'ACTIVE', access_token: token });
    },
    async test(token: string, business: string, plan: MetaTestPlan) {
      // Meta's split test: one cell for each campaign, each a share of the audience, so no one sees two.
      return String(
        (
          await send(`/${business}/ad_studies`, {
            name: plan.name,
            type: 'SPLIT_TEST',
            start_time: unixSeconds(plan.start),
            end_time: unixSeconds(plan.end),
            cells: plan.cells.map((c) => ({
              name: c.name,
              treatment_percentage: c.share,
              campaigns: [c.campaign],
            })),
            access_token: token,
          })
        ).id,
      );
    },
    async results(token: string, ad: string) {
      const status = await graph(`/${ad}`, { fields: 'effective_status', access_token: token });
      const insights = await graph(`/${ad}/insights`, {
        fields: 'spend,impressions,reach,clicks,inline_link_clicks,actions',
        date_preset: 'maximum',
        access_token: token,
      });
      const row = ((insights.data ?? []) as Record<string, any>[])[0] ?? {};
      const count = (value: unknown) => Number(value ?? 0) || 0;
      // Meta counts the conversations an ad started among its actions, over a seven day window.
      const actions = (Array.isArray(row.actions) ? row.actions : []) as {
        action_type?: string;
        value?: unknown;
      }[];
      const conversations = actions.find(
        (a) => a.action_type === 'onsite_conversion.messaging_conversation_started_7d',
      )?.value;
      return {
        delivery: String(status.effective_status ?? 'UNKNOWN'),
        spend: count(row.spend),
        impressions: count(row.impressions),
        reach: count(row.reach),
        clicks: count(row.clicks),
        link_clicks: count(row.inline_link_clicks),
        conversations: count(conversations),
      };
    },
    async change(
      token: string,
      made: { campaign: string; ad_set: string },
      change: MetaBoostChange,
    ) {
      if (change.budget || change.end) {
        await send(`/${made.ad_set}`, {
          ...(change.budget
            ? {
                [change.budget.per === 'day' ? 'daily_budget' : 'lifetime_budget']:
                  change.budget.amount,
              }
            : {}),
          ...(change.end ? { end_time: change.end } : {}),
          access_token: token,
        });
      }
      if (change.status)
        await send(`/${made.campaign}`, { status: change.status, access_token: token });
    },
  };
}

/** An ISO time as Meta's whole Unix seconds. */
const unixSeconds = (at: string): number => Math.floor(Date.parse(at) / 1000);
