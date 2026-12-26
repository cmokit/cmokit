// Posting a Reel CMOKit made to the brand's Instagram (ADR-0028): Post now on the make card queues it,
// the post runs after the call answers, and the piece is recorded as posted, as Done on the post step
// records a post found. The Graph calls that post it, and the make card's view of where the Reel stands.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  instagramApp,
  reelUploadOf,
  type InstagramApp,
  type ReelUpload,
} from '../src/instagram.ts';
import { POST_CHECK_MS, POST_STUCK_MS, POST_WAIT_MS } from '../src/customer.ts';
import { TOOLS } from '../src/tools.ts';
import type { RenderFile, Renderer } from '../src/render.ts';
import {
  badgeOf,
  captionArgs,
  captionOf,
  CAPTION_MAX,
  contextOf,
  handleOf,
  postsHere,
  thenOf,
  WAITING,
  working,
} from '../apps/make/view.ts';
import { approvePiece, mediaStore, NO_POSTING, readyCustomer } from './fixtures.ts';

const ORIGIN = 'https://app.example';
const CAPTION = 'Every plan in one place.\nJoin the waitlist: link in bio.';
const HOOKS = [{ text: 'Your notes are lying to you' }, { text: 'Stop planning in five apps' }];
const option = (media: string, extra: Record<string, unknown> = {}) => ({
  media,
  source: 'own',
  state: 'option',
  ...extra,
});

/** A renderer that measures nothing and answers the bytes it was sent. */
const sent = new Map<string, RenderFile[]>();
const renderer: Renderer = {
  async probe({ id, files }) {
    sent.set(id, files);
    return { lengths: {}, silence: '' };
  },
  async render({ id, files }) {
    const bytes: Uint8Array[] = [];
    for (const file of [...(sent.get(id) ?? []), ...files])
      bytes.push(new Uint8Array(await new Response(await file.open()).arrayBuffer()));
    return new Response(new Blob(bytes as BlobPart[])).body!;
  },
};

/**
 * Instagram as the posting calls see it: each upload goes through `statuses` in turn, the last repeated,
 * and publishing answers a Reel with the caption. Every call is kept, in order.
 */
function instagram(statuses: ReelUpload[] = [{ status: 'finished' }], publish?: () => never) {
  const calls: { call: string; args: unknown[] }[] = [];
  let checked = 0;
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
    recent: async () => [],
    ...NO_POSTING,
    async reelStart(...args) {
      calls.push({ call: 'start', args });
      return 'upload-1';
    },
    async reelStatus(...args) {
      calls.push({ call: 'status', args });
      return statuses[Math.min(checked++, statuses.length - 1)]!;
    },
    async reelPublish(...args) {
      calls.push({ call: 'publish', args });
      if (publish) publish();
      return {
        id: 'R1',
        link: 'https://www.instagram.com/reel/R1/',
        caption: CAPTION,
        kind: 'Reel',
      };
    },
  };
  return { app, calls };
}

/** An approved Reel CMOKit made, with its video ready, on a brand whose Instagram is connected, or not. */
async function made(ig = instagram(), connected = true) {
  const media = mediaStore();
  let scheduled = 0;
  const waits: number[] = [];
  const ready = await readyCustomer(
    {},
    {
      renderer,
      media: media.store,
      instagram: ig.app,
      schedule: () => {
        scheduled += 1;
      },
      wait: async (ms) => {
        waits.push(ms);
        ready.later(ms);
      },
    },
  );
  const { customer } = ready;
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
    signal: 'media',
    beats: [
      {
        beat: 1,
        need: 'the messy notes app',
        options: [
          option('film the notes app', { source: 'film', state: 'picked', why: 'The real thing' }),
        ],
      },
      {
        beat: 2,
        need: 'the promise',
        options: [
          option('Text card: One place', {
            source: 'card',
            state: 'picked',
            why: 'The real thing',
          }),
        ],
      },
    ],
  });
  await customer.pieceSave('ada', {
    id: 'p1',
    signal: 'drafted',
    brief: {
      title: 'Show the mess',
      seconds: 6,
      beats: [
        { beat: 1, text: 'My week' },
        { beat: 2, text: 'One place for every plan' },
      ],
    } as never,
    handoff: { hooks: HOOKS, caption: CAPTION, script: 'Your notes are a mess.' } as never,
  });
  await approvePiece(customer, 'ada', 'p1');
  const key = 'acme/p1/up-1-aaaaaaaa.mp4';
  await media.store.put(key, new TextEncoder().encode('clip 1').buffer as ArrayBuffer);
  await customer.pieceUpload('ada', 'p1', 1, `${ORIGIN}/media/${key}`);
  await customer.pieceStep('ada', 'p1', 'voice');
  await customer.pieceRender('ada', 'p1', { brand: 'acme', origin: ORIGIN });
  await customer.renderRun();
  return { ...ready, ig, media, waits, scheduled: () => scheduled };
}

/** The tools as the make card calls them, with the play links the server signs. */
const tool = (name: string) => TOOLS.find((t) => t.name === name)!;
const PLAY = (link: string) => ({
  play: `${link}?play=signed`,
  watch: `${link}?watch=signed`,
  expires: '2026-11-09T18:00:00.000Z',
});
const context = (customer: unknown, card = false) =>
  ({
    person: 'ada',
    base: '',
    customer,
    media: { brand: 'acme', origin: ORIGIN, play: async (link: string) => PLAY(link) },
    card,
  }) as never;

test("Post now posts the hook's video with its caption after the call answers, and the piece is posted", async () => {
  const setup = await made(
    instagram([{ status: 'working' }, { status: 'working' }, { status: 'finished' }]),
  );
  const { customer, ig } = setup;
  let making = await customer.pieceMake('p1');
  const video = making.steps.find((s) => s.render)!.render!.videos.find((v) => v.hook === 2)!;
  assert.equal(making.instagram, 'acmebrand');
  assert.equal(postsHere(making), true, 'the post step shows the videos to post');
  const asked = setup.scheduled();

  making = (await tool('piece_post').call(
    { id: 'p1', hook: 2 },
    context(customer),
  )) as typeof making;
  assert.deepEqual(making.posting, { status: 'queued', hook: 2, error: null });
  assert.equal(setup.scheduled(), asked + 1, 'it runs after the call answers');
  assert.equal(ig.calls.length, 0, 'nothing reaches Instagram until the post runs');
  assert.equal(working(making), true, 'the card looks again while it posts');
  const once = setup.scheduled();
  await customer.piecePost('ada', 'p1', 2, PLAY(video.link).play);
  assert.equal(setup.scheduled(), once, 'a post waiting is not asked for twice');

  assert.equal(await customer.postRun(), 1);
  assert.deepEqual(
    ig.calls[0],
    {
      call: 'start',
      args: ['portfolio-token', 'ig-1', { video: PLAY(video.link).play, caption: CAPTION }],
    },
    "Instagram takes the hook's own video, by a link signed for it, with the approved caption",
  );
  assert.deepEqual(
    ig.calls.map((c) => c.call),
    ['start', 'status', 'status', 'status', 'publish'],
  );
  assert.deepEqual(
    setup.waits,
    [POST_CHECK_MS, POST_CHECK_MS],
    'it waits between checks while Instagram takes the video',
  );
  assert.deepEqual(ig.calls.at(-1)!.args, ['portfolio-token', 'ig-1', 'upload-1']);

  const [piece] = await customer.piecesList();
  assert.equal(piece!.status, 'posted');
  assert.equal(piece!.posting, null);
  assert.deepEqual(
    piece!.posts.map((p) => [p.url, p.media]),
    [['https://www.instagram.com/reel/R1/', 'R1']],
  );
  const signal = (await customer.signals('p1')).at(-1)!;
  assert.equal(signal.kind, 'posted');
  assert.equal((signal.data as { hook: number }).hook, 2);

  making = await customer.pieceMake('p1');
  assert.ok(making.steps.find((s) => s.step === 'post')!.done, 'the post step shows done');
  assert.deepEqual(making.piece.post, { link: 'https://www.instagram.com/reel/R1/', cover: null });
  assert.equal(badgeOf(making), 'Posted');
  assert.equal(postsHere(making), false, 'a posted Reel offers no Post to Instagram');
  await assert.rejects(
    tool('piece_post').call({ id: 'p1', hook: 1 }, context(customer)),
    /already posted/,
  );
});

test('a posted Reel whose clip changed is made again from the card, and stays posted as it was', async () => {
  const setup = await made();
  const { customer, media } = setup;
  let making = await customer.pieceMake('p1');
  const first = making.steps.find((s) => s.render)!.render!.videos[0]!;
  await customer.piecePost('ada', 'p1', 1, PLAY(first.link).play);
  await customer.postRun();
  const [posted] = await customer.piecesList();
  assert.equal(posted!.status, 'posted');

  // A new clip for beat 1, uploaded after the Reel went up.
  const clip = 'clip 1, filmed again';
  const key = 'acme/p1/up-1-bbbbbbbb.mp4';
  await media.store.put(key, new Blob([clip]).stream());
  await customer.pieceUpload('ada', 'p1', 1, `${ORIGIN}/media/${key}`);
  making = await customer.pieceMake('p1');
  const stale = making.steps.find((s) => s.render)!.render!;
  assert.equal(stale.status, 'stale', 'the video was made from the clip before');
  assert.equal(stale.can, true, 'the card offers Make it again');

  // The card's Make it again, as the card sends it: the server makes it on the same rule.
  await tool('piece_render').call({ id: 'p1' }, context(customer, true));
  making = await customer.pieceMake('p1');
  assert.equal(making.steps.find((s) => s.render)!.render!.status, 'queued');
  assert.equal(await customer.renderRun(), 1);

  making = await customer.pieceMake('p1');
  const remade = making.steps.find((s) => s.render)!.render!;
  assert.equal(remade.status, 'ready');
  const video = remade.videos[0]!;
  assert.notEqual(video.link, first.link, 'a new video, under a new name');
  const bytes = await media.store.get(new URL(video.link).pathname.replace(/^\/media\//, ''));
  assert.ok(
    (await new Response(bytes!.body).text()).includes(clip),
    'the new video is made from the new clip',
  );
  const [piece] = await customer.piecesList();
  assert.equal(piece!.status, 'posted', 'it stays posted');
  assert.deepEqual(piece!.posts, posted!.posts, 'the post on Instagram is the one it had');
  assert.ok(making.steps.find((s) => s.step === 'post')!.done, 'the post step stays done');
  assert.equal(postsHere(making), false, 'posting it in place of the one up is still to come');

  // Asked for again in the chat with nothing changed, Claude's call makes it again; the card's own
  // tap, which can be behind, leaves a video made from the Reel as it is.
  await tool('piece_render').call({ id: 'p1' }, context(customer, true));
  assert.equal(
    (await customer.pieceMake('p1')).steps.find((s) => s.render)!.render!.status,
    'ready',
  );
  await tool('piece_render').call({ id: 'p1' }, context(customer));
  assert.equal(
    (await customer.pieceMake('p1')).steps.find((s) => s.render)!.render!.status,
    'queued',
  );
});

test('the video of a piece with no make card is not made', async () => {
  const { customer } = await made();
  await customer.pieceSave('ada', { id: 'p1', signal: 'rejected', reason: 'off_voice' });
  const [piece] = await customer.piecesList();
  await assert.rejects(
    customer.pieceRender('ada', 'p1', { brand: 'acme', origin: ORIGIN }),
    new RegExp(`is ${piece!.status}; CMOKit makes the video of an approved or posted Reel`),
  );
});

/** A Reel on the account with the approved caption, as Instagram lists it, by its ID and when it went up. */
const listedReel = (id: string, at: number) => ({
  id,
  link: `https://www.instagram.com/reel/${id}/`,
  caption: CAPTION,
  kind: 'Reel',
  at: new Date(at).toISOString(),
  cover: null,
});

/**
 * Instagram after the object stopped mid-post: publishing the upload takes and never answers, as a run
 * cut off by a restart, after which Instagram says the upload is published. The account shows an older
 * Reel with the same caption, from just before Post now, and, once `listed`, the new Reel, which went up
 * the moment Post now was tapped, at `since`.
 */
function cutOff(listed: boolean) {
  const ig = { ...instagram(), since: '' };
  let published = false;
  ig.app.reelStatus = async (...args) => {
    ig.calls.push({ call: 'status', args });
    return published ? { status: 'published' } : { status: 'finished' };
  };
  ig.app.reelPublish = (...args) => {
    ig.calls.push({ call: 'publish', args });
    published = true;
    return new Promise(() => {});
  };
  ig.app.recent = async (...args) => {
    ig.calls.push({ call: 'recent', args });
    const older = listedReel('R0', Date.parse(ig.since) - 1000);
    return published && listed ? [listedReel('R1', Date.parse(ig.since)), older] : [older];
  };
  return ig;
}

/** Posts the Reel, lets the run stop at publishing, and runs it again once it is taken to have stopped. */
async function retried(ig: ReturnType<typeof cutOff>) {
  const setup = await made(ig);
  const { customer, sql } = setup;
  await tool('piece_post').call({ id: 'p1', hook: 1 }, context(customer));
  ig.since = JSON.parse(
    String(sql.all("SELECT record FROM pieces WHERE id = 'p1'")[0]!.record),
  ).posting.at;
  void customer.postRun();
  while (!ig.calls.some((c) => c.call === 'publish')) await new Promise((r) => setTimeout(r, 1));
  const before = ig.calls.length;
  assert.equal((await customer.pieceMake('p1')).posting!.status, 'posting');
  setup.later(POST_STUCK_MS + 1);
  assert.equal(await customer.postRun(), 1, 'the stopped post runs again');
  const posted = (await customer.signals('p1')).filter((s) => s.kind === 'posted');
  assert.equal(posted.length, 1, 'the post is recorded once');
  return { ...setup, again: ig.calls.slice(before), posted: posted[0]!.data };
}

test('a post that stopped after Instagram published it records that post and publishes nothing new', async () => {
  const { customer, again, posted } = await retried(cutOff(true));
  assert.deepEqual(
    again.map((c) => [c.call, c.args.at(-1)]),
    [
      ['status', 'upload-1'],
      ['recent', 'ig-1'],
    ],
    'the retry asks about the same upload and finds the post, and starts or publishes nothing',
  );
  const [piece] = await customer.piecesList();
  assert.equal(piece!.status, 'posted');
  assert.equal(piece!.posting, null);
  assert.deepEqual(
    piece!.posts.map((p) => [p.url, p.media]),
    [['https://www.instagram.com/reel/R1/', 'R1']],
    'the Reel that went up since Post now is recorded, not the older one with the same caption',
  );
  assert.equal(posted.media, 'R1');
});

test('a published post Instagram does not list yet is recorded as posted, for finding its link later', async () => {
  const { customer, again, posted } = await retried(cutOff(false));
  assert.deepEqual(
    again.map((c) => c.call),
    ['status', 'recent'],
  );
  const [piece] = await customer.piecesList();
  assert.equal(piece!.status, 'posted');
  assert.equal(piece!.posting, null);
  assert.deepEqual(
    piece!.posts.map((p) => [p.url, p.media]),
    [[null, undefined]],
    'the older Reel with the same caption is not taken for it',
  );
  assert.equal(posted.media, null);
});

test('a post that stopped before publishing goes on with the same upload', async () => {
  const ig = instagram();
  const setup = await made(ig);
  const { customer, sql } = setup;
  await tool('piece_post').call({ id: 'p1', hook: 1 }, context(customer));
  const row = sql.all('SELECT record FROM pieces WHERE id = ?', 'p1')[0]!;
  const piece = JSON.parse(String(row.record));
  piece.posting = {
    ...piece.posting,
    status: 'posting',
    started: piece.posting.at,
    upload: 'upload-7',
  };
  sql.all('UPDATE pieces SET record = ? WHERE id = ?', JSON.stringify(piece), 'p1');
  setup.later(POST_STUCK_MS + 1);
  assert.equal(await customer.postRun(), 1);
  assert.deepEqual(
    ig.calls.map((c) => [c.call, c.args.at(-1)]),
    [
      ['status', 'upload-7'],
      ['publish', 'upload-7'],
    ],
  );
  assert.equal((await customer.piecesList())[0]!.status, 'posted');
});

test('a post Instagram refuses says why on the card, and Post now tries again', async () => {
  const reason = 'The video is too short for a Reel.';
  const setup = await made(instagram([{ status: 'failed', error: reason }]));
  const { customer } = setup;
  await tool('piece_post').call({ id: 'p1', hook: 1 }, context(customer));
  await customer.postRun();
  let making = await customer.pieceMake('p1');
  assert.deepEqual(making.posting, {
    status: 'failed',
    hook: 1,
    error: `Instagram could not take the video: ${reason}`,
  });
  assert.equal(making.piece.status, 'approved');
  assert.equal(working(making), false);
  assert.match(contextOf(making), new RegExp(reason.replace('.', '\\.')), 'Claude hears why');
  making = (await tool('piece_post').call(
    { id: 'p1', hook: 1 },
    context(customer),
  )) as typeof making;
  assert.equal(making.posting!.status, 'queued');
});

test('a video Instagram is still taking past the wait fails with what to do, and an error from Meta is kept as Meta said it', async () => {
  const slow = await made(instagram([{ status: 'working' }]));
  await tool('piece_post').call({ id: 'p1', hook: 1 }, context(slow.customer));
  await slow.customer.postRun();
  assert.equal(
    slow.waits.length,
    POST_WAIT_MS / POST_CHECK_MS,
    'it checks until the wait runs out, and no longer',
  );
  assert.equal(
    (await slow.customer.pieceMake('p1')).posting!.error,
    'Instagram is still taking the video. Tap Post now again in a few minutes.',
  );

  const broken = await made(
    instagram([{ status: 'finished' }], () => {
      throw new Error('socket hang up');
    }),
  );
  await tool('piece_post').call({ id: 'p1', hook: 1 }, context(broken.customer));
  await broken.customer.postRun();
  assert.equal(
    (await broken.customer.pieceMake('p1')).posting!.error,
    'Something went wrong while posting it.',
    'what went wrong inside stays off the card',
  );
});

test('Post now is refused where CMOKit cannot post the Reel, saying what to do', async () => {
  const unconnected = await made(instagram(), false);
  assert.equal(
    (await unconnected.customer.pieceMake('p1')).instagram,
    undefined,
    'no account to post to, so the card offers no Post to Instagram',
  );
  await assert.rejects(
    tool('piece_post').call({ id: 'p1', hook: 1 }, context(unconnected.customer)),
    /Connect the brand's Instagram account first/,
  );

  const { customer } = await made();
  await assert.rejects(
    tool('piece_post').call({ id: 'p1', hook: 3 }, context(customer)),
    /no video for hook 3/,
  );
  const unsigned = {
    person: 'ada',
    base: '',
    customer,
    media: { brand: 'acme', origin: ORIGIN },
  } as never;
  await assert.rejects(
    tool('piece_post').call({ id: 'p1', hook: 1 }, unsigned),
    /cannot give Instagram a link/,
  );

  // A clip changed since the video was made: the video on the card is not what would post.
  await customer.pieceUpload('ada', 'p1', 1, `${ORIGIN}/media/acme/p1/up-1-bbbbbbbb.mp4`);
  await assert.rejects(
    tool('piece_post').call({ id: 'p1', hook: 1 }, context(customer)),
    /no video for hook 1|changed since it was made/,
  );
});

test('the caption changed on the card is the one posted, the brief stays approved, and the video stays as made', async () => {
  const setup = await made();
  const { customer, ig } = setup;
  const before = await customer.pieceMake('p1');
  assert.equal(captionOf(before), CAPTION, 'the card shows the approved caption');
  const changed = `${CAPTION}\n\nSee you there.`;
  const making = (await tool('piece_caption').call(
    { id: 'p1', caption: `  ${changed}  ` },
    context(customer),
  )) as typeof before;
  assert.equal(captionOf(making), changed, 'kept as written, trimmed');
  assert.equal(making.piece.status, 'approved');
  assert.equal(badgeOf(making), 'Video ready', 'a caption is not in the video');
  await assert.rejects(
    tool('piece_caption').call({ id: 'p1', caption: '   ' }, context(customer)),
    /Write the caption/,
  );
  await assert.rejects(
    tool('piece_caption').call(
      { id: 'p1', caption: 'x'.repeat(CAPTION_MAX + 1) },
      context(customer),
    ),
    /2200 characters/,
  );

  await tool('piece_post').call({ id: 'p1', hook: 1 }, context(customer));
  await assert.rejects(
    tool('piece_caption').call({ id: 'p1', caption: 'Too late' }, context(customer)),
    /being posted now/,
  );
  await customer.postRun();
  assert.equal((ig.calls[0]!.args[2] as { caption: string }).caption, changed);
});

test('the card checks a caption before saving it, as the server would', () => {
  assert.deepEqual(captionArgs('p1', '  A caption  '), {
    args: { id: 'p1', caption: 'A caption' },
  });
  assert.deepEqual(captionArgs('p1', ' \n '), { missing: 'Give it a caption.' });
  assert.deepEqual(captionArgs('p1', 'x'.repeat(CAPTION_MAX + 1)), {
    missing: `Keep it to ${CAPTION_MAX} characters.`,
  });
  assert.equal(handleOf('@acmebrand'), '@acmebrand');
  assert.equal(handleOf('acmebrand'), '@acmebrand');
});

test('while the video is made, the card says the person can leave and what comes after, from the steps themselves', async () => {
  const media = mediaStore();
  const { customer } = await readyCustomer(
    {},
    { renderer, media: media.store, schedule: () => undefined },
  );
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
    signal: 'media',
    beats: [
      {
        beat: 1,
        need: 'the promise',
        options: [
          option('Text card: One place', { source: 'card', state: 'picked', why: 'Plain' }),
        ],
      },
    ],
  });
  await customer.pieceSave('ada', {
    id: 'p1',
    signal: 'drafted',
    brief: { title: 'Show the mess', seconds: 3, beats: [{ beat: 1, text: 'One place' }] } as never,
    handoff: { hooks: [HOOKS[0]], caption: CAPTION, story: 'Join us' } as never,
  });
  await approvePiece(customer, 'ada', 'p1');
  let making = await customer.pieceMake('p1');
  if (making.steps.find((s) => s.render)!.render!.status === 'none') {
    await customer.pieceStep('ada', 'p1', 'voice').catch(() => undefined);
    making = await customer.pieceRender('ada', 'p1', { brand: 'acme', origin: ORIGIN });
  }
  const render = making.steps.find((s) => s.render)!;
  assert.equal(render.render!.status, 'queued');
  assert.equal(render.does, 'Approved. CMOKit is making your video now.');
  assert.equal(badgeOf(making), 'Making the video');
  assert.equal(working(making), true);
  assert.match(WAITING, /You can leave/);
  const after = making.steps.slice(making.steps.indexOf(render) + 1).map((s) => s.title);
  assert.deepEqual(thenOf(making), ['Watch it, and change it if you like', ...after]);
  assert.ok(after.length >= 1, 'posting comes after it');
  assert.equal(
    making.steps.some((s) => s.step === 'music'),
    false,
    "no track step: Instagram's music is added in Edits",
  );
  assert.match(contextOf(making), /making the video for "Show the mess"/);
});

test('the Graph client starts a Reel from its link, reads where Instagram is with it, and publishes it', async () => {
  const asked: { url: URL; method: string; body: URLSearchParams | null }[] = [];
  const app = instagramApp({
    appId: 'app',
    appSecret: 'secret',
    configId: 'cfg',
    redirectUri: 'https://app.example/instagram/callback',
    fetch: (async (input: string, init?: RequestInit) => {
      const url = new URL(input);
      asked.push({
        url,
        method: init?.method ?? 'GET',
        body: init?.body ? new URLSearchParams(init.body as URLSearchParams) : null,
      });
      if (url.pathname.endsWith('/17841/media')) return Response.json({ id: 'container-9' });
      if (url.pathname.endsWith('/17841/media_publish')) return Response.json({ id: 'R9' });
      if (url.pathname.endsWith('/container-9'))
        return Response.json({ status_code: 'IN_PROGRESS', id: 'container-9' });
      return Response.json({
        id: 'R9',
        permalink: 'https://www.instagram.com/reel/R9/',
        caption: CAPTION,
        media_type: 'VIDEO',
        media_product_type: 'REELS',
      });
    }) as typeof fetch,
  });
  const video = 'https://app.example/media/acme/p1/render-1-aaaaaaaa.mp4?play=signed';
  assert.equal(await app.reelStart('tok', '17841', { video, caption: CAPTION }), 'container-9');
  assert.equal(asked[0]!.method, 'POST');
  assert.deepEqual(Object.fromEntries(asked[0]!.body!), {
    media_type: 'REELS',
    video_url: video,
    caption: CAPTION,
    access_token: 'tok',
  });
  assert.deepEqual(await app.reelStatus('tok', 'container-9'), { status: 'working' });
  assert.equal(asked[1]!.url.searchParams.get('fields'), 'status_code,status');
  assert.deepEqual(await app.reelPublish('tok', '17841', 'container-9'), {
    id: 'R9',
    link: 'https://www.instagram.com/reel/R9/',
    caption: CAPTION,
    kind: 'Reel',
  });
  assert.deepEqual(Object.fromEntries(asked[2]!.body!), {
    creation_id: 'container-9',
    access_token: 'tok',
  });
});

test('where Instagram is with a Reel, from its status code', () => {
  assert.deepEqual(reelUploadOf({ status_code: 'FINISHED' }), { status: 'finished' });
  assert.deepEqual(reelUploadOf({ status_code: 'PUBLISHED' }), { status: 'published' });
  assert.deepEqual(reelUploadOf({ status_code: 'IN_PROGRESS' }), { status: 'working' });
  assert.deepEqual(reelUploadOf({}), { status: 'working' }, 'no code yet is still working');
  assert.deepEqual(reelUploadOf({ status_code: 'ERROR', status: 'Error: video too short' }), {
    status: 'failed',
    error: 'Error: video too short',
  });
  assert.equal(
    (reelUploadOf({ status_code: 'EXPIRED' }) as { error: string }).error,
    'The upload expired before it was published.',
  );
  assert.equal(
    (reelUploadOf({ status_code: 'ERROR' }) as { error: string }).error,
    'Instagram could not take the video.',
  );
});
