// Instagram, through the Instagram API with Unified Login (ADR-0045), which is built on Facebook Login
// for Business. Only a brand connects: its user logs in, picks the business portfolio that owns the
// brand's Instagram account, and CMOKit gets a token for that portfolio that does not expire. A person
// on the brand's waitlist never logs in: they comment their referral code on one of the brand's Reels,
// which proves the handle is theirs. Paid promotion calls the same Meta app through its own
// configuration, in meta.ts (ADR-0054). It uses fetch alone.

import { MetaError, metaGraph, type MetaAppOptions } from './meta.ts';

/** The most recent Reels whose comments are read, which keeps a count within a Worker's subrequests. */
export const REELS_COUNTED = 25;

/** One comment on one of the brand's Reels: who wrote it and what it says. */
export interface ReelComment {
  reel: string;
  username: string;
  text: string;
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

/** One of the brand's recent posts, as CMOKit finds a posted piece by its caption. */
export interface InstagramMedia extends InstagramPost {
  /** When it went up, as an ISO time. */
  at: string;
  /** Instagram's address for its cover image, which Instagram may stop serving later; null when Meta gives none. */
  cover: string | null;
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
  /** The account's most recent posts, newest first. */
  recent(token: string, account: string): Promise<InstagramMedia[]>;
}

export interface InstagramOptions extends MetaAppOptions {
  /** The Facebook Login for Business configuration made under API setup with Unified login. */
  configId: string;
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
  const { graph, login, exchange } = metaGraph(options);

  /** The account's most recent posts, newest first, as Meta lists them. */
  async function recent(token: string, account: string): Promise<InstagramMedia[]> {
    const media = await graph(`/${account}/media`, {
      fields: 'id,permalink,caption,media_type,media_product_type,thumbnail_url,media_url,timestamp', limit: '50', access_token: token,
    });
    return ((media.data ?? []) as Record<string, any>[]).map((m) => ({
      id: String(m.id), link: String(m.permalink ?? ''), caption: String(m.caption ?? ''), kind: kindOf(m),
      at: timeOf(m.timestamp),
      // A video's own address is the video; its thumbnail is the cover.
      cover: typeof m.thumbnail_url === 'string' ? m.thumbnail_url : m.media_type !== 'VIDEO' && typeof m.media_url === 'string' ? m.media_url : null,
    }));
  }

  return {
    loginUrl: (state) => login(options.configId, state),

    async connect(code) {
      const token = await exchange(code);
      const accounts = await graph('/me/assigned_instagram_accounts', { fields: 'id,username', access_token: token });
      const account = ((accounts.data ?? []) as { id?: string; username?: string }[])[0];
      if (!account?.id || typeof account.username !== 'string') throw new MetaError('No Instagram account was shared');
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
      const wanted = shortcode(post);
      const found = (await recent(token, account)).find((m) => m.id === post || (wanted !== null && shortcode(m.link) === wanted));
      return found ? { id: found.id, link: found.link, caption: found.caption, kind: found.kind } : null;
    },

    recent,
  };
}

/** Meta's time, such as 2026-12-05T13:00:00+0000, as an ISO time; empty when Meta gives none. */
function timeOf(value: unknown): string {
  const at = typeof value === 'string' ? Date.parse(value.replace(/([+-]\d{2})(\d{2})$/, '$1:$2')) : NaN;
  return Number.isNaN(at) ? '' : new Date(at).toISOString();
}
