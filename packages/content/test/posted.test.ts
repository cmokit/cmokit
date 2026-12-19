import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Refusal, instagramApp, type InstagramApp, type InstagramMedia } from '../src/index.ts';
import { TOOLS } from '../src/tools.ts';
import { NO_POSTING, approvePiece, readyCustomer } from './fixtures.ts';

const CAPTION = 'One place for every idea.\nJoin the waitlist: link in bio.';
const REEL = 'https://www.instagram.com/reel/ABC123/';

const media = (
  id: string,
  caption: string,
  extra: Partial<InstagramMedia> = {},
): InstagramMedia => ({
  id,
  link: `https://www.instagram.com/reel/${id}/`,
  caption,
  kind: 'Reel',
  at: '2026-11-10T15:00:00.000Z',
  cover: `https://scontent.cdninstagram.com/${id}.jpg`,
  ...extra,
});

/** A brand whose Instagram account lists `posts`, newest first, and its approved Reel p1 with CAPTION. */
async function brand(posts: InstagramMedia[] = [], connected = true) {
  const app: InstagramApp = {
    loginUrl: () => '',
    connect: async () => ({ token: '', id: '', username: '', page: null }),
    reelComments: async () => ({ reels: 0, comments: [] }),
    post: async () => null,
    threads: async () => [],
    thread: async () => {
      throw new Error('No conversations');
    },
    reply: async () => '',
    ...NO_POSTING,
    recent: async (token, account) => {
      assert.deepEqual([token, account], ['portfolio-token', 'ig-1']);
      return posts;
    },
  };
  const made = await readyCustomer({}, { instagram: app });
  const { customer } = made;
  if (connected) await customer.instagramSave('ada', 'ig-1', 'acmebrand', 'portfolio-token');
  await customer.pieceSave('ada', {
    signal: 'planned',
    week: '2026-W46',
    offer: 'supper',
    format: 'teaser',
    kind: 'reel',
    destination: 'https://supper.example/',
  });
  await customer.pieceSave('ada', {
    id: 'p1',
    signal: 'drafted',
    brief: { title: 'Show the mess' },
    handoff: { hooks: [{ text: 'One hook' }], caption: CAPTION } as never,
  });
  await approvePiece(customer, 'ada', 'p1');
  return { ...made, posts };
}

test("the Graph client reads the account's recent posts, each with when it went up and its cover", async () => {
  const asked: URL[] = [];
  const app = instagramApp({
    appId: 'app',
    appSecret: 'secret',
    configId: 'cfg',
    redirectUri: 'https://app.example/instagram/callback',
    fetch: (async (input: string) => {
      const url = new URL(input);
      asked.push(url);
      return Response.json({
        data: [
          {
            id: '1',
            permalink: REEL,
            caption: 'A Reel',
            media_type: 'VIDEO',
            media_product_type: 'REELS',
            thumbnail_url: 'https://scontent.cdninstagram.com/1.jpg',
            media_url: 'https://video.example/1.mp4',
            timestamp: '2026-12-05T13:00:00+0000',
          },
          {
            id: '2',
            permalink: 'https://www.instagram.com/p/DEF/',
            media_type: 'IMAGE',
            media_product_type: 'FEED',
            media_url: 'https://scontent.cdninstagram.com/2.jpg',
            timestamp: '2026-12-04T09:30:00+0000',
          },
          {
            id: '3',
            permalink: 'https://www.instagram.com/p/GHI/',
            media_type: 'VIDEO',
            media_product_type: 'FEED',
          },
        ],
      });
    }) as typeof fetch,
  });
  assert.deepEqual(await app.recent('portfolio', '17841'), [
    {
      id: '1',
      link: REEL,
      caption: 'A Reel',
      kind: 'Reel',
      at: '2026-12-05T13:00:00.000Z',
      cover: 'https://scontent.cdninstagram.com/1.jpg',
    },
    {
      id: '2',
      link: 'https://www.instagram.com/p/DEF/',
      caption: '',
      kind: 'Photo',
      at: '2026-12-04T09:30:00.000Z',
      cover: 'https://scontent.cdninstagram.com/2.jpg',
    },
    {
      id: '3',
      link: 'https://www.instagram.com/p/GHI/',
      caption: '',
      kind: 'Video',
      at: '',
      cover: null,
    },
  ]);
  assert.equal(asked[0]!.pathname, '/v27.0/17841/media');
  assert.match(asked[0]!.searchParams.get('fields')!, /thumbnail_url.*timestamp/);
  assert.deepEqual(
    await app.post('portfolio', '17841', 'https://www.instagram.com/reel/ABC123/?igsh=x'),
    { id: '1', link: REEL, caption: 'A Reel', kind: 'Reel' },
    'a post is found among the same posts',
  );
});

test("a posted piece is found on the brand's Instagram by its caption and recorded with its link and cover, once", async () => {
  const posts = [
    media('ABC123', `${CAPTION.toUpperCase().replace('\n', '  \n\n')}\n\n#founders #notes`, {
      at: '2026-11-10T15:00:00.000Z',
    }),
    media('OLD1', CAPTION, { at: '2026-11-01T10:00:00.000Z' }),
    media('OTHER', 'Something else entirely'),
  ];
  const { customer } = await brand(posts);
  const found = await customer.postsFind('ada');
  assert.deepEqual(
    found,
    {
      account: 'acmebrand',
      found: [
        {
          piece: 'p1',
          link: 'https://www.instagram.com/reel/ABC123/',
          cover: 'https://scontent.cdninstagram.com/ABC123.jpg',
          at: '2026-11-10T15:00:00.000Z',
          kind: 'Reel',
        },
      ],
      waiting: [],
      unclear: [],
    },
    'case, spacing and hashtags aside; a post from before the piece existed is not it',
  );
  const [piece] = await customer.piecesList();
  assert.equal(piece!.status, 'posted');
  assert.deepEqual(piece!.posts, [
    {
      platform: 'instagram',
      at: '2026-11-10T15:00:00.000Z',
      url: 'https://www.instagram.com/reel/ABC123/',
      media: 'ABC123',
      cover: 'https://scontent.cdninstagram.com/ABC123.jpg',
    },
  ]);
  assert.ok(piece!.made.post, 'its make card shows the post step done');
  assert.equal((await customer.signals('p1')).at(-1)!.kind, 'posted');

  assert.deepEqual(
    (await customer.postsFind('ada')).found,
    [],
    'a post found once is not found again',
  );
  assert.equal((await customer.piecesList())[0]!.posts.length, 1);

  await customer.pieceSave('ada', {
    id: 'p1',
    signal: 'posted',
    url: 'https://www.instagram.com/reel/ABC123/?igsh=x',
    trial: true,
  });
  const marked = (await customer.piecesList())[0]!.posts;
  assert.deepEqual(
    [marked.length, marked[0]!.trial, marked[0]!.media],
    [1, true, 'ABC123'],
    'saved again by its link, the same post is marked a trial reel',
  );
});

test("a second post under the same caption, such as another hook's version, is recorded on the same piece", async () => {
  const { customer, posts } = await brand([media('ABC123', CAPTION)]);
  await customer.postsFind('ada');
  posts.unshift(media('XYZ789', CAPTION, { at: '2026-11-11T15:00:00.000Z' }));
  assert.deepEqual(
    (await customer.postsFind('ada')).found.map((f) => f.piece),
    ['p1'],
  );
  assert.deepEqual(
    (await customer.piecesList())[0]!.posts.map((p) => p.media),
    ['ABC123', 'XYZ789'],
  );
});

test('a piece not on the account yet is waiting, and a post two pieces could be is left for the person', async () => {
  const { customer, posts } = await brand([]);
  assert.deepEqual(await customer.postsFind('ada'), {
    account: 'acmebrand',
    found: [],
    waiting: [{ piece: 'p1', caption: CAPTION }],
    unclear: [],
  });

  await customer.pieceSave('ada', {
    signal: 'planned',
    week: '2026-W46',
    offer: 'supper',
    format: 'teaser',
    kind: 'reel',
    destination: 'https://supper.example/',
  });
  await customer.pieceSave('ada', {
    id: 'p2',
    signal: 'drafted',
    brief: { title: 'Another' },
    handoff: { hooks: [{ text: 'Two' }], caption: CAPTION } as never,
  });
  await approvePiece(customer, 'ada', 'p2');
  posts.push(media('ABC123', CAPTION));
  const found = await customer.postsFind('ada');
  assert.deepEqual(found.unclear, [
    { link: 'https://www.instagram.com/reel/ABC123/', pieces: ['p1', 'p2'] },
  ]);
  assert.deepEqual(found.found, []);
  assert.deepEqual(
    found.waiting.map((w) => w.piece),
    ['p1', 'p2'],
  );
});

test("finding posts needs the brand's Instagram connected, and a Story is never looked for", async () => {
  const { customer } = await brand([], false);
  await assert.rejects(
    customer.postsFind('ada'),
    (error: unknown) =>
      error instanceof Refusal && /Connect the brand's Instagram/.test(error.message),
  );

  const story = await brand([media('ABC123', 'Join the waitlist')]);
  await story.customer.pieceSave('ada', {
    signal: 'planned',
    week: '2026-W46',
    offer: 'supper',
    format: 'teaser',
    kind: 'story',
    destination: 'https://supper.example/',
  });
  await story.customer.pieceSave('ada', {
    id: 'p2',
    signal: 'drafted',
    brief: { title: 'Story' },
    handoff: { caption: 'Join the waitlist' } as never,
  });
  await approvePiece(story.customer, 'ada', 'p2');
  const found = await story.customer.postsFind('ada');
  assert.deepEqual([found.found, found.waiting.map((w) => w.piece)], [[], ['p1']]);
});

test('Done on the post step finds the post, and is refused until it is on the account', async () => {
  const { customer, posts } = await brand([]);
  await assert.rejects(
    customer.pieceStep('ada', 'p1', 'post'),
    (error: unknown) =>
      error instanceof Refusal &&
      error.message ===
        "CMOKit doesn't see it on @acmebrand yet, under the caption saved here. Instagram can take a minute after you share; tap Done again once it is up.",
  );
  assert.equal((await customer.piecesList())[0]!.status, 'approved', 'nothing is recorded');

  posts.push(media('ABC123', CAPTION));
  const making = await customer.pieceStep('ada', 'p1', 'post');
  assert.equal(making.piece.status, 'posted');
  assert.deepEqual(making.piece.post, {
    link: 'https://www.instagram.com/reel/ABC123/',
    cover: 'https://scontent.cdninstagram.com/ABC123.jpg',
  });
  assert.ok(making.steps.find((s) => s.step === 'post')!.done);
  assert.deepEqual(
    (await customer.pieceMake('p1')).piece.post,
    making.piece.post,
    'the make card shows it when opened again',
  );
});

test('Done on the post step marks a post whose link was given, and a post marked done before Instagram was connected gets its link', async () => {
  const given = await brand([]);
  await given.customer.pieceSave('ada', { id: 'p1', signal: 'posted', url: REEL });
  const marked = await given.customer.pieceStep('ada', 'p1', 'post');
  assert.ok(marked.steps.find((s) => s.step === 'post')!.done);
  assert.deepEqual(marked.piece.post, { link: REEL, cover: null });

  const early = await brand([media('ABC123', CAPTION)], false);
  await early.customer.pieceStep('ada', 'p1', 'post');
  const before = (await early.customer.piecesList())[0]!;
  assert.deepEqual(
    [before.posts.length, before.posts[0]!.url],
    [1, null],
    'with no Instagram, Done records it posted without a link',
  );
  await early.customer.instagramSave('ada', 'ig-1', 'acmebrand', 'portfolio-token');
  await early.customer.postsFind('ada');
  const after = (await early.customer.piecesList())[0]!;
  assert.equal(after.posts.length, 1, 'the same post, not a second one');
  assert.deepEqual(
    [after.posts[0]!.url, after.posts[0]!.media, after.posts[0]!.at],
    [REEL, 'ABC123', '2026-11-10T15:00:00.000Z'],
  );
});

test('the posts_find tool records what it finds, for the person who asked', async () => {
  const tool = TOOLS.find((t) => t.name === 'posts_find')!;
  assert.equal(tool.annotations.readOnlyHint, false);
  assert.equal(tool.cardOnly, undefined, 'Claude calls it when the person says they posted');
  const calls: string[] = [];
  const customer = {
    postsFind: async (person: string) => {
      calls.push(person);
      return { account: 'acmebrand', found: [], waiting: [], unclear: [] };
    },
  };
  await tool.call({}, { person: 'ada', base: '', customer: customer as any });
  assert.deepEqual(calls, ['ada']);
});
