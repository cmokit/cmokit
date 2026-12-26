// The demo brand the recorded flows run against (ADR-0057): a fictional pottery studio, Brightwater
// Studio, on Node's SQLite, with stand-ins for the event platform, Instagram and Meta that answer from
// the fixtures here. Nothing here reaches a real account, and nothing names a real brand or person,
// because the recordings are published.

import { readFile } from 'node:fs/promises';
import {
  Customer,
  aesGcmVault,
  tally,
  type AdAccount,
  type EventSummary,
  type Events,
  type InstagramApp,
  type InstagramMedia,
  type MetaAdAccount,
  type MetaAdsApp,
} from '../packages/content/src/index.ts';
import type {
  DirectMessage,
  DirectThread,
  InstagramPage,
} from '../packages/content/src/instagram.ts';
import { KEY, approvePiece, brandSave, sqlite } from '../packages/content/test/fixtures.ts';
import type { MediaStore } from '../packages/content/src/media.ts';
import type { RenderFile, Renderer } from '../packages/content/src/render.ts';
import { APP_ORIGIN, CAPTIONS, MCP_ORIGIN, POSTED_LINK, type Seeded } from './names.ts';

const DAY = 86_400_000;
/** A three-second test pattern (VP8 in WebM, which the test browser plays), so the cards' players play a real video. */
const CLIP = new URL('./media/test-pattern.webm', import.meta.url);
export const CALENDAR_KEY = 'stand-in-calendar-key';
export const PORTFOLIO_TOKEN = 'stand-in-portfolio-token';
export const SYSTEM_TOKEN = 'stand-in-system-token';
const HANDLE = 'brightwater.studio';
export const INSTAGRAM_ID = 'ig-brightwater';
/** The Facebook Page the brand's Instagram account is linked to, through which its messages are read and sent (ADR-0062). */
const PAGE: InstagramPage = {
  id: 'page-brightwater',
  name: 'Brightwater Studio',
  token: 'stand-in-page-token',
};

/**
 * The people who wrote to the brand on Instagram, newest first: two waiting for an answer, one the brand
 * answered, and one past Instagram's 24 hours to reply.
 */
const CONVERSATIONS = (now: number): DirectThread[] => {
  const at = (hours: number) => new Date(now - hours * 3_600_000).toISOString();
  const said = (id: string, from: string, text: string, hours: number): DirectMessage => ({
    id,
    from,
    text,
    at: at(hours),
  });
  return [
    {
      id: 'c-ada',
      with: { id: 'igsid-ada', username: 'ada.moves' },
      messages: [
        said('m-ada-2', 'igsid-ada', 'Is there parking near the studio?', 3),
        said('m-ada-1', 'igsid-ada', 'Hi! Do you still have spots for wheel night?', 3.1),
      ],
    },
    {
      id: 'c-bob',
      with: { id: 'igsid-bob', username: 'bob_k' },
      messages: [
        said('m-bob-1', 'igsid-bob', 'Can I bring a friend who has never thrown before?', 5),
      ],
    },
    {
      id: 'c-cara',
      with: { id: 'igsid-cara', username: 'cara.lin' },
      messages: [
        said('m-cara-2', INSTAGRAM_ID, 'Yes, aprons are on us.', 20),
        said('m-cara-1', 'igsid-cara', 'Do I need to bring an apron?', 21),
      ],
    },
    {
      id: 'c-dev',
      with: { id: 'igsid-dev', username: 'dev.r' },
      messages: [said('m-dev-1', 'igsid-dev', 'Do you sell gift cards?', 50)],
    },
  ];
};

/**
 * The posts the stand-in Instagram has on the brand's account, newest first: the two the demo's pieces
 * were posted as. The approved piece's post went up just now, after the piece was made, since CMOKit
 * matches a post only to a piece made before it.
 */
const POSTS = (now: number): InstagramMedia[] => [
  {
    id: 'm-made',
    link: 'https://www.instagram.com/reel/BWMADE1/',
    caption: CAPTIONS.made,
    kind: 'Reel',
    at: new Date(now).toISOString(),
    cover: `${MCP_ORIGIN}/stand-in/cover.svg`,
  },
  {
    id: 'm-posted',
    link: POSTED_LINK,
    caption: CAPTIONS.posted,
    kind: 'Reel',
    at: new Date(now - 3 * DAY).toISOString(),
    cover: `${MCP_ORIGIN}/stand-in/cover.svg`,
  },
];

/**
 * The event platform: one calendar with two wheel nights coming up. A copied brand (ADR-0058) names
 * its own calendar and has no events, since the stand-in can't know them.
 */
export function eventsStandIn(now: number, copied?: { calendar: string }): Events {
  const at = (days: number) =>
    new Date(Math.floor(now / DAY) * DAY + days * DAY + 23 * 3_600_000).toISOString();
  const upcoming: EventSummary[] = [
    {
      id: 'evt-1',
      name: 'Wheel night',
      url: 'https://brightwater.example/wheel-night',
      start: at(4),
      end: null,
      timezone: 'America/New_York',
      venue: 'Brightwater Studio',
      capacity: 12,
      remaining: 5,
    },
    {
      id: 'evt-2',
      name: 'Wheel night',
      url: 'https://brightwater.example/wheel-night',
      start: at(11),
      end: null,
      timezone: 'America/New_York',
      venue: 'Brightwater Studio',
      capacity: 12,
      remaining: 12,
    },
  ];
  return {
    vendor: 'stand-in',
    label: 'Stand-in events',
    keyHelp: 'Any key works in the stand-in.',
    verify: async (key) =>
      key === CALENDAR_KEY
        ? { id: 'cal-1', name: copied?.calendar ?? 'Brightwater events' }
        : undefined,
    list: async (_key, range) =>
      (copied ? [] : upcoming).filter(
        (e) =>
          (!range.after || e.start >= range.after) && (!range.before || e.start < range.before),
      ),
    tally: async () => tally([]),
  };
}

/**
 * Instagram: the brand's account and its recent posts. Its login comes straight back, as the stand-in
 * login page shows. The login page is on the account page's own origin, because the account page's
 * forms may post only to itself and to Facebook, and a stand-in can't be Facebook.
 */
export function instagramStandIn(
  copied?: {
    handle: string;
    posts(): InstagramMedia[];
  },
  extra: (now: number) => InstagramMedia[] = () => [],
): InstagramApp {
  // A Reel posted here goes up at once, newest first among the account's posts.
  const published: InstagramMedia[] = [];
  const posts = () => [
    ...published,
    ...extra(Date.now()),
    ...(copied ? copied.posts() : POSTS(Date.now())),
  ];
  const uploads = new Map<string, string>();
  const start = Date.now();
  const sent = new Map<string, DirectMessage[]>();
  return {
    loginUrl: (state) =>
      `${APP_ORIGIN}/stand-in/login?state=${encodeURIComponent(state)}&for=instagram`,
    connect: async () => ({
      token: PORTFOLIO_TOKEN,
      id: INSTAGRAM_ID,
      username: copied?.handle ?? HANDLE,
      page: copied ? null : PAGE,
    }),
    reelComments: async () => ({ reels: 2, comments: [] }),
    recent: async () => posts(),
    post: async (_token, _account, post) =>
      posts().find((p) => p.link === post || p.id === post) ?? null,
    threads: async (page, _account, limit = 25) => conversations(page).slice(0, limit),
    async thread(page, _account, id) {
      const found = conversations(page).find((t) => t.id === id);
      if (!found) throw Object.assign(new Error('Unsupported get request'), { name: 'MetaError' });
      return found;
    },
    async reply(page, to, text) {
      const found = conversations(page).find((t) => t.with.id === to);
      if (!found) throw Object.assign(new Error('No matching user found'), { name: 'MetaError' });
      const id = `m-sent-${(sent.get(found.id)?.length ?? 0) + 1}`;
      sent.set(found.id, [
        { id, from: INSTAGRAM_ID, text, at: new Date().toISOString() },
        ...(sent.get(found.id) ?? []),
      ]);
      return id;
    },
    async reelStart(_token, _account, reel) {
      const upload = `upload-${uploads.size + 1}`;
      uploads.set(upload, reel.caption);
      return upload;
    },
    reelStatus: async () => ({ status: 'finished' }),
    async reelPublish(_token, _account, upload) {
      const id = `posted${published.length + 1}`;
      const post: InstagramMedia = {
        id,
        link: `https://www.instagram.com/reel/${id}/`,
        caption: uploads.get(upload) ?? '',
        kind: 'Reel',
        at: new Date().toISOString(),
        cover: null,
      };
      published.unshift(post);
      return { id, link: post.link, caption: post.caption, kind: post.kind };
    },
    scopes: async () => [
      'instagram_basic',
      'instagram_content_publish',
      'instagram_manage_contents',
    ],
    numbers: async () => ({ views: 1240, likes: 41, comments: 6 }),
    async remove(_token, media) {
      const at = published.findIndex((p) => p.id === media);
      if (at >= 0) published.splice(at, 1);
    },
  };

  /** The brand's conversations, with the replies sent here since, newest first; none for a copied brand. */
  function conversations(page: InstagramPage): DirectThread[] {
    if (copied || page.token !== PAGE.token) return [];
    return CONVERSATIONS(start).map((t) => ({
      ...t,
      messages: [...(sent.get(t.id) ?? []), ...t.messages],
    }));
  }
}

const AD_ACCOUNT: MetaAdAccount = {
  id: 'act_brightwater',
  name: 'Brightwater ads',
  currency: 'USD',
  status: 'active',
  code: 1,
  disableReason: 0,
  funded: true,
  spendCap: '0',
  tasks: ['MANAGE', 'ADVERTISE', 'ANALYZE'],
  instagram: [INSTAGRAM_ID],
  dsa: null,
  business: 'biz-brightwater',
};
const SHARED: AdAccount = {
  id: AD_ACCOUNT.id,
  name: AD_ACCOUNT.name,
  currency: AD_ACCOUNT.currency,
  status: AD_ACCOUNT.status,
};

/** The ad account a brand shares with CMOKit, named as a copied brand (ADR-0058) names its own. */
export const sharedAccount = (name?: string): AdAccount => ({
  ...SHARED,
  name: name ?? SHARED.name,
});

/**
 * Meta ads: one funded ad account that can run ads as the brand's Instagram, and a boost that runs. A
 * copied brand names its own ad account, Page and Instagram account.
 */
export function metaStandIn(copied?: {
  adAccount: string;
  page: string;
  handle: string;
}): MetaAdsApp {
  const account = { ...AD_ACCOUNT, name: copied?.adAccount ?? AD_ACCOUNT.name };
  return {
    loginUrl: (state) => `${APP_ORIGIN}/stand-in/login?state=${encodeURIComponent(state)}&for=meta`,
    connect: async () => ({
      token: SYSTEM_TOKEN,
      id: 'su-brightwater',
      adAccounts: [sharedAccount(copied?.adAccount)],
    }),
    assets: async () => ({
      pages: [
        {
          id: 'page-brightwater',
          name: copied?.page ?? 'Brightwater Studio',
          instagram: { id: INSTAGRAM_ID, username: copied?.handle ?? HANDLE },
        },
      ],
      adAccounts: [account],
    }),
    locales: async (_token, q) =>
      [{ key: 6, name: 'English (US)' }].filter((l) =>
        l.name.toLowerCase().startsWith(q.toLowerCase()),
      ),
    partnership: async () => null,
    boostable: async () => ({ eligible: true, reasons: [] }),
    spendCap: async () => {},
    boost: async (_token, plan, made) => {
      // Each of a paid test's boosts makes its own campaign, named after the boost.
      const n = /boost (b\w+)/.exec(plan.name)?.[1] ?? '1';
      made({ campaign: `c-${n}`, ad_set: `s-${n}`, creative: `cr-${n}`, ad: `ad-${n}` });
    },
    test: async () => 'study-1',
    results: async () => ({
      delivery: 'IN_PROCESS',
      spend: 0,
      impressions: 0,
      reach: 0,
      clicks: 0,
      link_clicks: 0,
      conversations: 0,
    }),
    change: async () => {},
  };
}

/**
 * Makes the demo brand for one person: its calendar and Instagram connected, Meta ads too unless
 * `meta` is false, its brand context, a piece at each stage, an experiment designed for next week's
 * Reels, and a waitlist with people on it.
 */
/** A renderer that stands in for FFmpeg's container: it measures nothing, and its video is the first clip it is sent, as it was. */
function rendererStandIn(): Renderer {
  const sent = new Map<string, RenderFile[]>();
  return {
    async probe({ id, files }) {
      sent.set(id, files);
      return { lengths: {}, silence: '' };
    },
    async render({ id, files }) {
      const first = [...(sent.get(id) ?? []), ...files].find((f) => !f.name.endsWith('.txt'));
      sent.delete(id);
      return first ? await first.open() : new Response(new Uint8Array(0)).body!;
    },
  };
}

export async function demoBrand(
  person: string,
  options: {
    meta?: boolean;
    render?: { slug: string; media: MediaStore };
    test?: boolean;
    retakes?: boolean;
  } = {},
): Promise<{ customer: Customer; seeded: Seeded }> {
  const now = Date.now();
  const { render } = options;
  // Where CMOKit renders Reels (ADR-0060), a stand-in renderer, run as the object's alarm would run it, after the
  // call, with any post asked for after it.
  const rendering = render
    ? {
        renderer: rendererStandIn(),
        media: render.media,
        schedule: () =>
          void setTimeout(() => void customer.renderRun().then(() => customer.postRun()), 1500),
      }
    : {};
  const customer: Customer = new Customer(sqlite(), {
    vault: aesGcmVault(KEY),
    events: eventsStandIn(now),
    instagram: instagramStandIn(undefined, options.test ? TEST_POSTS : undefined),
    meta: metaStandIn(),
    ...rendering,
  });
  await customer.addUser(person);

  const { missing } = await customer.status(person, `${MCP_ORIGIN}/customers/demo`);
  const token = new URL(missing.find((m) => m.what === 'event platform')!.link).searchParams.get(
    't',
  )!;
  await customer.connect(token, CALENDAR_KEY);
  await customer.instagramSave(person, INSTAGRAM_ID, HANDLE, PORTFOLIO_TOKEN, PAGE);
  if (options.meta !== false)
    await customer.metaSave(person, 'su-brightwater', SYSTEM_TOKEN, [SHARED]);

  const { version } = await brandSave(customer, person, {
    base_version: 0,
    reason: 'First version, from the brand sprint',
    sections: {
      positioning:
        'A small pottery studio where beginners make something real on their first night.',
      audiences: 'Adults new to clay who want a night off their screens, often with a friend.',
      voice:
        'Warm, plain and a little wry. Short sentences.\n\n- **No** craft jargon\n- Show hands and clay, not the room',
    },
    offers: [
      {
        id: 'wheel-night',
        name: 'Wheel night',
        pattern: 'series',
        destination: 'https://brightwater.example/wheel-night',
        goal: { result: 'registrations' },
      },
    ],
    targeting: { primary: { countries: ['US'], age_min: 21, age_max: 45 } },
  });

  const reel = { offer: 'wheel-night', kind: 'reel', format: 'teaser' } as const;
  const posted = await customer.pieceSave(person, { ...reel, signal: 'planned', week: 'this' });
  await customer.pieceSave(person, {
    id: posted.id,
    signal: 'drafted',
    brief: { title: 'Bring a friend' },
    handoff: { hooks: [{ text: 'Bring a friend' }], caption: CAPTIONS.posted },
  });
  await approvePiece(customer, person, posted.id);
  await customer.pieceSave(person, {
    id: posted.id,
    signal: 'posted',
    url: POSTED_LINK,
    posted_at: new Date(now - 3 * DAY).toISOString(),
  });

  const approved = await customer.pieceSave(person, { ...reel, signal: 'planned', week: 'this' });
  await customer.pieceSave(person, {
    id: approved.id,
    signal: 'media',
    beats: [
      {
        beat: 1,
        need: 'hands on wet clay, close',
        options: [
          {
            media: 'hands on wet clay, close',
            source: 'film',
            state: 'picked',
            why: 'Real hands, real clay',
          },
        ],
      },
      {
        beat: 2,
        need: 'a lopsided bowl, held up',
        options: [
          { media: 'IMG_2041.mov', source: 'own', state: 'picked', why: "Last week's wobbly bowl" },
        ],
      },
    ],
  });
  await customer.pieceSave(person, {
    id: approved.id,
    signal: 'drafted',
    brief: {
      title: 'Your first bowl will wobble',
      seconds: 12,
      beats: [
        { beat: 1, text: 'Your first bowl will wobble', need: 'hands on wet clay, close' },
        { beat: 2, text: 'That is the point', need: 'a lopsided bowl, held up' },
      ],
    },
    handoff: {
      hooks: [{ text: 'Your first bowl will wobble', line: 'Your first bowl will wobble.' }],
      script:
        'Your first bowl will wobble. That is the point. Come make one Thursday at wheel night.',
      cover: 'The wobble',
      caption: CAPTIONS.made,
      story: 'Thursday, 7pm',
      music: { search: 'warm acoustic guitar' },
    },
  });
  await approvePiece(customer, person, approved.id);
  if (render) {
    // Both clips uploaded from the phone, so the Reel is ready for CMOKit to make.
    const clip = await readFile(CLIP);
    for (const beat of [1, 2]) {
      const key = `${render.slug}/${approved.id}/up-${beat}-demo000${beat}.webm`;
      await render.media.put(
        key,
        clip.buffer.slice(clip.byteOffset, clip.byteOffset + clip.byteLength) as ArrayBuffer,
        { httpMetadata: { contentType: 'video/webm' } },
      );
      await customer.pieceUpload(person, approved.id, beat, `${APP_ORIGIN}/media/${key}`);
    }
  }

  const drafted = await customer.pieceSave(person, { ...reel, signal: 'planned', week: 'this' });
  await customer.pieceSave(person, {
    id: drafted.id,
    signal: 'drafted',
    brief: {
      title: 'Clay under the nails',
      emotion: 'calm',
      seconds: 15,
      beats: [
        { beat: 1, from: 0, to: 7, text: 'Ten minutes in', need: 'the wheel starting' },
        {
          beat: 2,
          from: 7,
          to: 15,
          text: 'Nobody checked their phone',
          need: 'a table of four, laughing',
        },
      ],
    },
    handoff: {
      hooks: [{ text: 'Ten minutes in, nobody checked their phone' }],
      caption: 'Thursday wheel night. Phones in the basket. Link in bio.',
    },
  });

  await customer.experimentSave(person, {
    step: 'proposed',
    offer: 'wheel-night',
    hypothesis: 'A friend in the hook brings more sign-ups than the bowl',
    why: 'Most sign-ups come in pairs',
  });
  await customer.experimentSave(person, {
    id: 'EXP-001',
    step: 'designed',
    design: {
      variable: 'the hook',
      held: 'length, music and cover',
      metric: { count: 'goal', per: 'reach' },
      prediction: 'more sign-ups per reach with a friend in the hook',
      vehicle: 'trial_reels',
      detects: 'a large difference',
      win_bar: { at_least: 3, times: 1.5 },
      tiebreakers: [{ count: 'shares', per: 'reach' }],
      certainty: 'directional',
    },
  });
  // Next week's two Reels for EXP-001, drafted, so the plan card shows each brief for Approve the week.
  for (const [title, hook] of [
    ['A friend in the hook', 'Bring a friend, leave with two bowls'],
    ['The bowl in the hook', 'Your first bowl, in one night'],
  ] as const) {
    const planned = await customer.pieceSave(person, {
      ...reel,
      signal: 'planned',
      experiment: 'EXP-001',
    });
    await customer.pieceSave(person, {
      id: planned.id,
      signal: 'drafted',
      brief: {
        title,
        seconds: 12,
        beats: [
          { beat: 1, text: hook, need: 'two friends at one wheel' },
          { beat: 2, text: 'Thursday, 7pm', need: 'the finished bowls on a shelf' },
        ],
      },
      handoff: { hooks: [{ text: hook }], caption: `${hook}. Thursday wheel night. Link in bio.` },
    });
  }

  for (const [email, details] of [
    ['mara@example.com', { source: { utm_source: 'instagram', utm_content: posted.id } }],
    ['jo@example.com', {}],
    ['priya@example.com', { source: { utm_source: 'instagram' } }],
    ['lee@example.com', {}],
  ] as const) {
    await customer.waitlistJoin(email, details);
  }
  const { code } = await customer.waitlistJoin('mara@example.com');
  await customer.waitlistJoin('sam@example.com', { ref: code });

  const test = options.test ? await paidTest(customer, person, reel) : undefined;
  const retakes =
    options.retakes && render ? await twoHooks(customer, person, reel, render) : undefined;
  return {
    customer,
    seeded: {
      posted: posted.id,
      approved: approved.id,
      drafted: drafted.id,
      version,
      ...(test ? { test } : {}),
      ...(retakes ? { retakes } : {}),
    },
  };
}

/** The lines the two Reels of the demo's hook test share after their first. */
const SHARED_LINES = ['Phones go in the basket at the door.', 'Come make one Thursday at seven.'];

/**
 * Two Reels of one experiment, the same but their first line, each beat a text card with its spoken
 * line and seconds; the first's voiceover recorded on the teleprompter, so the second's beats 2 and 3
 * can take it (ADR-0091).
 */
async function twoHooks(
  customer: Customer,
  person: string,
  reel: { offer: string; kind: 'reel'; format: 'teaser' },
  render: { slug: string; media: MediaStore },
): Promise<{ first: string; second: string }> {
  const { id: experiment } = await customer.experimentSave(person, {
    step: 'proposed',
    offer: 'wheel-night',
    hypothesis: 'A hook about the wobble brings more sign-ups than one about friends',
    why: 'Guests laugh about their first bowls',
  });
  const made: string[] = [];
  for (const [title, hook] of [
    ['The wobble in the hook', 'Your first bowl will wobble.'],
    ['A friend in the hook', 'Bring a friend to wheel night.'],
  ] as const) {
    const { id } = await customer.pieceSave(person, {
      ...reel,
      signal: 'planned',
      week: 'this',
      experiment,
    });
    const lines = [hook, ...SHARED_LINES];
    await customer.pieceSave(person, {
      id,
      signal: 'media',
      beats: lines.map((_, i) => ({
        beat: i + 1,
        need: `Card ${i + 1}`,
        options: [
          { media: `Text card: ${lines[i]}`, source: 'card', state: 'picked', why: 'Says it' },
        ],
      })),
    });
    await customer.pieceSave(person, {
      id,
      signal: 'drafted',
      brief: {
        title,
        seconds: 9,
        beats: lines.map((line, i) => ({
          beat: i + 1,
          from: i * 3,
          to: i * 3 + 3,
          text: line,
          line,
        })),
      },
      handoff: {
        hooks: [{ text: hook, line: hook }],
        script: lines.join(' '),
        caption: `${hook} Thursday wheel night. Link in bio.`,
      },
    });
    await approvePiece(customer, person, id);
    made.push(id);
  }
  const [first, second] = made;
  if (!first || !second) throw new Error('Both Reels of the hook test were made.');
  // The first Reel's voiceover, read on the teleprompter, each line at the band 3 seconds apart.
  const key = `${render.slug}/${first}/voice-demo0001.webm`;
  await render.media.put(key, new TextEncoder().encode('stand-in voiceover').buffer, {
    httpMetadata: { contentType: 'audio/webm' },
  });
  await customer.pieceVoice(person, first, `${APP_ORIGIN}/media/${key}`, [0.1, 3.1, 6.1]);
  return { first, second };
}

/** The two Reels of the demo's paid test, on the brand's Instagram (ADR-0090). */
const TEST_HOOKS = ['Phones in the basket', 'Two hands, one bowl'] as const;
const TEST_POSTS = (now: number): InstagramMedia[] =>
  TEST_HOOKS.map((hook, i) => ({
    id: `m-test-${i + 1}`,
    link: `https://www.instagram.com/reel/BWTEST${i + 1}/`,
    caption: `${hook}. Thursday wheel night.`,
    kind: 'Reel',
    at: new Date(now).toISOString(),
    cover: `${MCP_ORIGIN}/stand-in/cover.svg`,
  }));

/**
 * A paid test of two hooks, each Reel approved and the first posted. The second is up on the brand's
 * Instagram too, for Done on its make card's post step to find.
 */
async function paidTest(
  customer: Customer,
  person: string,
  reel: { offer: string; kind: 'reel'; format: 'teaser' },
): Promise<{ experiment: string; pieces: string[] }> {
  const { id: experiment } = await customer.experimentSave(person, {
    step: 'proposed',
    offer: 'wheel-night',
    hypothesis: 'A hook about phones brings more sign-ups per dollar than one about hands',
    why: 'Guests talk about the phone basket',
  });
  await customer.experimentSave(person, {
    id: experiment,
    step: 'designed',
    design: {
      variable: 'the hook',
      held: 'length, music and cover',
      metric: { count: 'goal', per: 'dollar' },
      prediction: 'more sign-ups per dollar with the phones hook',
      vehicle: 'paid',
      detects: 'only a large difference at this budget',
      win_bar: { at_least: 3, times: 1.5 },
      tiebreakers: [{ count: 'hook_rate', per: 'piece' }],
      certainty: 'directional',
    },
  });
  const pieces: string[] = [];
  for (const [i, hook] of TEST_HOOKS.entries()) {
    const piece = await customer.pieceSave(person, {
      ...reel,
      signal: 'planned',
      week: 'this',
      experiment,
    });
    await customer.pieceSave(person, {
      id: piece.id,
      signal: 'drafted',
      brief: { title: hook },
      handoff: { hooks: [{ text: hook }], caption: `${hook}. Thursday wheel night.` },
    });
    await approvePiece(customer, person, piece.id);
    if (i === 0)
      await customer.pieceSave(person, {
        id: piece.id,
        signal: 'posted',
        url: `https://www.instagram.com/reel/BWTEST${i + 1}/`,
      });
    pieces.push(piece.id);
  }
  return { experiment, pieces };
}
