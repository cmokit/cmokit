// Instagram, through the Instagram API with Unified Login (ADR-0045), which is built on Facebook Login
// for Business. Only a brand connects: its user logs in, picks the business portfolio that owns the
// brand's Instagram account, and CMOKit gets a token for that portfolio that does not expire. A person
// on the brand's waitlist never logs in: they comment their referral code on one of the brand's Reels,
// which proves the handle is theirs. Paid promotion calls the same Meta app through its own
// configuration, in meta.ts (ADR-0054). The brand's direct messages are read and answered through the
// Facebook Page its account is linked to, with that Page's token (ADR-0062). It uses fetch alone.

import { MetaError, metaGraph, type MetaAppOptions } from './meta.ts';

/** The most recent Reels whose comments are read, which keeps a count within a Worker's subrequests. */
const REELS_COUNTED = 25;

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

/**
 * A post's numbers as Instagram counts them, read before CMOKit deletes a Reel it replaces (ADR-0028).
 * Views, reach, shares and saves come from its insights, which need `instagram_manage_insights`; likes
 * and comments are read with the post itself where its insights can't be.
 */
export interface PostNumbers {
  views?: number;
  reach?: number;
  likes?: number;
  comments?: number;
  shares?: number;
  saves?: number;
}

/** The permission that lets CMOKit delete a post it replaces (ADR-0028). */
export const DELETE_PERMISSION = 'instagram_manage_contents';

/** The Facebook Page the brand's Instagram account is linked to, through which its messages are read and sent (ADR-0062). */
export interface InstagramPage {
  id: string;
  name: string;
  /** The Page's token, which can read and answer the account's messages. */
  token: string;
}

/** One direct message, as Meta gives it. */
export interface DirectMessage {
  id: string;
  /** The Instagram-scoped ID of whoever sent it: the brand's own account or the other person. */
  from: string;
  /** Its text; empty for a photo, a sticker or anything else with no text. */
  text: string;
  /** When it was sent, as an ISO time. */
  at: string;
}

/** One conversation in the brand's Instagram inbox, with its latest messages, newest first, as Meta lists them. */
export interface DirectThread {
  id: string;
  /** The other person: their Instagram-scoped ID and username. */
  with: { id: string; username: string };
  messages: DirectMessage[];
}

/** How many of the brand's recent conversations are read, and how many messages of each: Meta gives the latest 20. */
const THREADS_READ = 25;
const MESSAGES_READ = 20;

export interface InstagramApp {
  /** Meta's login page for the brand, which comes back to the redirect address with `state`. */
  loginUrl(state: string): string;
  /**
   * Trades the code Meta sent back for the portfolio's token, the brand's Instagram account, and the Page
   * it is linked to with that Page's token; page is null when the portfolio shared no such Page.
   */
  connect(
    code: string,
  ): Promise<{ token: string; id: string; username: string; page: InstagramPage | null }>;
  /** Revokes the portfolio's token at Meta. */
  revoke?(token: string): Promise<void>;
  /** The comments on the account's most recent Reels, the first page of each. */
  reelComments(token: string, account: string): Promise<{ reels: number; comments: ReelComment[] }>;
  /** One of the account's recent posts, by its link or media ID; null when it is not one of them. */
  post(token: string, account: string, post: string): Promise<InstagramPost | null>;
  /** The account's most recent posts, newest first. */
  recent(token: string, account: string): Promise<InstagramMedia[]>;
  /** The account's most recent conversations, newest first, each with its latest messages, through its Page. */
  threads(page: InstagramPage, account: string, limit?: number): Promise<DirectThread[]>;
  /** One conversation by its ID, with its latest messages, newest first. */
  thread(page: InstagramPage, account: string, id: string): Promise<DirectThread>;
  /** Sends a text reply to a person, by their Instagram-scoped ID, as the brand; answers the message's ID. */
  reply(page: InstagramPage, to: string, text: string): Promise<string>;
  /**
   * Starts posting a Reel on the account (ADR-0028): Instagram fetches the video from its link, which must
   * be public, and keeps it with the caption until it is published. Answers the upload's ID.
   */
  reelStart(
    token: string,
    account: string,
    reel: { video: string; caption: string },
  ): Promise<string>;
  /** Where a started Reel stands at Instagram: still taking the video, ready to publish, or failed, with why. */
  reelStatus(token: string, upload: string): Promise<ReelUpload>;
  /** Publishes a Reel Instagram has taken; answers the post as the account shows it. */
  reelPublish(token: string, account: string, upload: string): Promise<InstagramPost>;
  /** The permissions the token was granted, such as `instagram_manage_contents`. */
  scopes(token: string): Promise<string[]>;
  /** A post's numbers as Instagram counts them now. */
  numbers(token: string, media: string): Promise<PostNumbers>;
  /** Deletes a post on the account, by its media ID; Meta refuses one an ad uses. */
  remove(token: string, media: string): Promise<void>;
}

/**
 * A Reel Instagram is taking from its link: in progress, finished and ready to publish, already
 * published, or failed with Instagram's reason.
 */
export type ReelUpload =
  { status: 'working' | 'finished' | 'published' } | { status: 'failed'; error: string };

/**
 * Instagram's status_code for a container, as a Reel upload's state: IN_PROGRESS while it takes the
 * video, FINISHED once it can be published, PUBLISHED once it is, ERROR or EXPIRED when it never will be.
 */
export function reelUploadOf(raw: Record<string, unknown>): ReelUpload {
  const code = String(raw.status_code ?? '');
  if (code === 'FINISHED') return { status: 'finished' };
  if (code === 'PUBLISHED') return { status: 'published' };
  if (code === 'ERROR' || code === 'EXPIRED') {
    const said =
      typeof raw.status === 'string' && raw.status.trim()
        ? raw.status.trim()
        : code === 'EXPIRED'
          ? 'The upload expired before it was published.'
          : 'Instagram could not take the video.';
    return { status: 'failed', error: said };
  }
  return { status: 'working' };
}

export interface InstagramOptions extends MetaAppOptions {
  /** The Facebook Login for Business configuration made under API setup with Unified login. */
  configId: string;
}

/** The shortcode in an Instagram post link, such as ABC123 in instagram.com/reel/ABC123/; null when there is none. */
export function shortcode(link: string): string | null {
  return (
    /instagram\.com\/(?:[^/?#]+\/)?(?:p|reel|reels|tv)\/([A-Za-z0-9_-]+)/.exec(link)?.[1] ?? null
  );
}

const kindOf = (media: Record<string, any>): string => {
  if (media.media_product_type === 'REELS') return 'Reel';
  if (media.media_type === 'CAROUSEL_ALBUM') return 'Carousel';
  return media.media_type === 'VIDEO' ? 'Video' : 'Photo';
};

/** A conversation as Meta's Conversations API gives it, read as the brand's account sees it. */
function threadOf(raw: Record<string, any>, account: string): DirectThread {
  const people = (raw.participants?.data ?? []) as { id?: unknown; username?: unknown }[];
  const other = people.find((p) => String(p.id) !== account) ?? {};
  const messages = ((raw.messages?.data ?? []) as Record<string, any>[]).map((m) => ({
    id: String(m.id),
    from: String(m.from?.id ?? ''),
    text: typeof m.message === 'string' ? m.message : '',
    at: timeOf(m.created_time),
  }));
  return {
    id: String(raw.id),
    with: { id: String(other.id ?? ''), username: String(other.username ?? '').toLowerCase() },
    messages,
  };
}

const THREAD_FIELDS = `id,participants,messages.limit(${MESSAGES_READ}){id,created_time,from,message}`;

export function instagramApp(options: InstagramOptions): InstagramApp {
  const { graph, send, remove, scopes, login, exchange, revoke } = metaGraph(options);

  /** The account's most recent posts, newest first, as Meta lists them. */
  async function recent(token: string, account: string): Promise<InstagramMedia[]> {
    const media = await graph(`/${account}/media`, {
      fields:
        'id,permalink,caption,media_type,media_product_type,thumbnail_url,media_url,timestamp',
      limit: '50',
      access_token: token,
    });
    return ((media.data ?? []) as Record<string, any>[]).map((m) => ({
      id: String(m.id),
      link: String(m.permalink ?? ''),
      caption: String(m.caption ?? ''),
      kind: kindOf(m),
      at: timeOf(m.timestamp),
      // A video's own address is the video; its thumbnail is the cover.
      cover:
        typeof m.thumbnail_url === 'string'
          ? m.thumbnail_url
          : m.media_type !== 'VIDEO' && typeof m.media_url === 'string'
            ? m.media_url
            : null,
    }));
  }

  return {
    loginUrl: (state) => login(options.configId, state),
    revoke,

    async connect(code) {
      const token = await exchange(code);
      const accounts = await graph('/me/assigned_instagram_accounts', {
        fields: 'id,username',
        access_token: token,
      });
      const account = ((accounts.data ?? []) as { id?: string; username?: string }[])[0];
      if (!account?.id || typeof account.username !== 'string')
        throw new MetaError('No Instagram account was shared');
      const id = String(account.id);
      // The Page the account is linked to, with its token, where the portfolio shared it and allowed messaging.
      const pages = await graph('/me/accounts', {
        fields: 'id,name,access_token,instagram_business_account{id}',
        limit: '100',
        access_token: token,
      }).catch((error) => {
        if (error instanceof MetaError) return { data: [] };
        throw error;
      });
      const linked = ((pages.data ?? []) as Record<string, any>[]).find(
        (p) =>
          String(p.instagram_business_account?.id ?? '') === id &&
          typeof p.access_token === 'string',
      );
      const page = linked
        ? {
            id: String(linked.id),
            name: String(linked.name ?? ''),
            token: linked.access_token as string,
          }
        : null;
      return { token, id, username: account.username.toLowerCase(), page };
    },

    async reelComments(token, account) {
      const media = await graph(`/${account}/media`, {
        fields: 'id,media_product_type',
        limit: '50',
        access_token: token,
      });
      const reels = ((media.data ?? []) as { id: string; media_product_type?: string }[])
        .filter((m) => m.media_product_type === 'REELS')
        .slice(0, REELS_COUNTED);
      const comments: ReelComment[] = [];
      for (const reel of reels) {
        const page = await graph(`/${reel.id}/comments`, {
          fields: 'username,text',
          limit: '100',
          access_token: token,
        });
        for (const c of (page.data ?? []) as { username?: string; text?: string }[]) {
          if (c.username)
            comments.push({
              reel: reel.id,
              username: c.username.toLowerCase(),
              text: c.text ?? '',
            });
        }
      }
      return { reels: reels.length, comments };
    },

    async post(token, account, post) {
      const wanted = shortcode(post);
      const found = (await recent(token, account)).find(
        (m) => m.id === post || (wanted !== null && shortcode(m.link) === wanted),
      );
      return found
        ? { id: found.id, link: found.link, caption: found.caption, kind: found.kind }
        : null;
    },

    recent,

    async threads(page, account, limit = THREADS_READ) {
      const read = await graph(`/${page.id}/conversations`, {
        platform: 'instagram',
        fields: THREAD_FIELDS,
        limit: String(limit),
        access_token: page.token,
      });
      return ((read.data ?? []) as Record<string, any>[]).map((raw) => threadOf(raw, account));
    },

    async thread(page, account, id) {
      return threadOf(
        await graph(`/${id}`, { fields: THREAD_FIELDS, access_token: page.token }),
        account,
      );
    },

    async reply(page, to, text) {
      const sent = await send(`/${page.id}/messages`, {
        recipient: { id: to },
        message: { text },
        messaging_type: 'RESPONSE',
        access_token: page.token,
      });
      return String(sent.message_id ?? '');
    },

    // Meta's content publishing: a REELS container from the video's public link, then media_publish.
    async reelStart(token, account, reel) {
      const made = await send(`/${account}/media`, {
        media_type: 'REELS',
        video_url: reel.video,
        caption: reel.caption,
        access_token: token,
      });
      if (!made.id) throw new MetaError('Instagram gave no upload ID');
      return String(made.id);
    },

    async reelStatus(token, upload) {
      return reelUploadOf(
        await graph(`/${upload}`, { fields: 'status_code,status', access_token: token }),
      );
    },

    async reelPublish(token, account, upload) {
      const published = await send(`/${account}/media_publish`, {
        creation_id: upload,
        access_token: token,
      });
      const id = String(published.id ?? '');
      if (!id) throw new MetaError('Instagram gave no post ID');
      const media = await graph(`/${id}`, {
        fields: 'id,permalink,caption,media_type,media_product_type',
        access_token: token,
      });
      return {
        id,
        link: String(media.permalink ?? ''),
        caption: String(media.caption ?? ''),
        kind: kindOf(media),
      };
    },

    scopes,

    // A Reel's insights, where the token may read them, else its like and comment counts.
    async numbers(token, media) {
      const read = await graph(`/${media}/insights`, {
        metric: 'views,reach,likes,comments,shares,saved',
        access_token: token,
      }).catch((error) => {
        if (error instanceof MetaError) return null;
        throw error;
      });
      if (read) {
        const value = (name: string) => {
          const rows: {
            name?: string;
            values?: { value?: unknown }[];
            total_value?: { value?: unknown };
          }[] = Array.isArray(read.data) ? read.data : [];
          const row = rows.find((m) => m.name === name);
          const n = Number(row?.values?.[0]?.value ?? row?.total_value?.value);
          return Number.isFinite(n) ? n : undefined;
        };
        const numbers: PostNumbers = {};
        for (const [name, as] of [
          ['views', 'views'],
          ['reach', 'reach'],
          ['likes', 'likes'],
          ['comments', 'comments'],
          ['shares', 'shares'],
          ['saved', 'saves'],
        ] as const) {
          const n = value(name);
          if (n !== undefined) numbers[as] = n;
        }
        return numbers;
      }
      const post = await graph(`/${media}`, {
        fields: 'like_count,comments_count',
        access_token: token,
      });
      const numbers: PostNumbers = {};
      if (typeof post.like_count === 'number') numbers.likes = post.like_count;
      if (typeof post.comments_count === 'number') numbers.comments = post.comments_count;
      return numbers;
    },

    async remove(token, media) {
      await remove(`/${media}`, { access_token: token });
    },
  };
}

/** Meta's time, such as 2026-12-05T13:00:00+0000, as an ISO time; empty when Meta gives none. */
function timeOf(value: unknown): string {
  const at =
    typeof value === 'string' ? Date.parse(value.replace(/([+-]\d{2})(\d{2})$/, '$1:$2')) : NaN;
  return Number.isNaN(at) ? '' : new Date(at).toISOString();
}
