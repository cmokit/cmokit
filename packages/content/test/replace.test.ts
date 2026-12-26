// Replacing a posted Reel (ADR-0028): once a posted Reel CMOKit made has a newer video, Replace on
// Instagram posts it as a new Reel and, once that one is up, deletes the Reels of the piece already on
// Instagram, keeping their numbers. A running boost or a connection without the permission to delete
// stops it before anything is posted, and a delete Instagram refuses leaves the old Reel up, said so.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  DELETE_PERMISSION,
  instagramApp,
  type InstagramApp,
  type InstagramMedia,
  type PostNumbers,
  type ReelUpload,
} from '../src/instagram.ts';
import { MetaError } from '../src/meta.ts';
import type { Piece } from '../src/customer.ts';
import { TOOLS, type Context, type CustomerCalls } from '../src/tools.ts';
import type { RenderFile, Renderer } from '../src/render.ts';
import {
  contextOf,
  dayOf,
  daysOf,
  postsHere,
  replacedLine,
  replaceSaid,
  stillUpSaid,
} from '../apps/make/view.ts';
import { approvePiece, mediaStore, readyCustomer } from './fixtures.ts';

const ORIGIN = 'https://app.example';
const CAPTION = 'Every plan in one place.\nJoin the waitlist: link in bio.';
const HOUR = 60 * 60 * 1000;
const option = (media: string, extra: Record<string, unknown> = {}) => ({
  media,
  source: 'own',
  state: 'option',
  ...extra,
});

/** A renderer that answers the bytes it was sent, so a video holds its clips. */
const sent = new Map<string, RenderFile[]>();
const renderer: Renderer = {
  async probe({ id, files }) {
    sent.set(id, files);
    return { lengths: {}, silence: '' };
  },
  async render({ id, files }) {
    let text = '';
    for (const file of [...(sent.get(id) ?? []), ...files])
      text += await new Response(await file.open()).text();
    return new Response(text).body!;
  },
};

const reelLink = (id: string) => `https://www.instagram.com/reel/${id}/`;

/**
 * Instagram as the replace sees it: each Reel published goes up as R1, R2 and so on and is listed on the
 * account; a Reel deleted leaves the list. Every call is kept, in order.
 */
function instagram(
  more: {
    granted?: string[];
    numbers?: PostNumbers;
    unread?: boolean;
    refuseDelete?: boolean;
    statuses?: ReelUpload[];
    unlisted?: boolean;
  } = {},
) {
  const calls: { call: string; args: unknown[] }[] = [];
  const listed: InstagramMedia[] = [];
  let checked = 0;
  let published = 0;
  const app: InstagramApp = {
    loginUrl: () => '',
    connect: async () => ({ token: '', id: '', username: '', page: null }),
    reelComments: async () => ({ reels: 0, comments: [] }),
    async post(_token, _account, post) {
      calls.push({ call: 'post', args: [post] });
      return listed.find((m) => m.link === post || m.id === post) ?? null;
    },
    recent: async () => listed,
    threads: async () => [],
    thread: async () => {
      throw new Error('No conversations');
    },
    reply: async () => '',
    async reelStart(...args) {
      calls.push({ call: 'start', args });
      return `upload-${calls.filter((c) => c.call === 'start').length}`;
    },
    async reelStatus() {
      const statuses = more.statuses ?? [{ status: 'finished' }];
      return statuses[Math.min(checked++, statuses.length - 1)]!;
    },
    async reelPublish(...args) {
      calls.push({ call: 'publish', args });
      const id = `R${++published}`;
      const post = { id, link: reelLink(id), caption: CAPTION, kind: 'Reel' };
      // Listed as gone up long ago, so only a post placed in the list by a test reads as new.
      if (!more.unlisted) listed.unshift({ ...post, at: new Date(0).toISOString(), cover: null });
      return post;
    },
    async scopes(...args) {
      calls.push({ call: 'scopes', args });
      return (
        more.granted ?? [
          'instagram_basic',
          'instagram_content_publish',
          'instagram_manage_contents',
        ]
      );
    },
    async numbers(_token, media) {
      calls.push({ call: 'numbers', args: [media] });
      if (more.unread) throw new MetaError('Unsupported get request', 100);
      return more.numbers ?? {};
    },
    async remove(_token, media) {
      calls.push({ call: 'remove', args: [media] });
      if (more.refuseDelete) throw new MetaError('Media cannot be deleted', 100);
      const at = listed.findIndex((m) => m.id === media);
      if (at >= 0) listed.splice(at, 1);
    },
  };
  return { app, calls, listed };
}

/** The tools as the make card calls them, with the play links the server signs. */
const tool = (name: string) => TOOLS.find((t) => t.name === name)!;
const PLAY = (link: string) => ({
  play: `${link}?play=signed`,
  watch: `${link}?watch=signed`,
  expires: Date.parse('2026-11-09T18:00:00.000Z'),
});
const context = (customer: CustomerCalls): Context => ({
  person: 'ada',
  base: '',
  customer,
  media: { brand: 'acme', origin: ORIGIN, play: async (link: string) => PLAY(link) },
});

/**
 * An approved Reel CMOKit made, posted from the card as R1, then its clip for beat 1 uploaded again and
 * its video made again an hour later, so the video is newer than the post.
 */
async function posted(ig = instagram()) {
  const media = mediaStore();
  const ready = await readyCustomer(
    {},
    {
      renderer,
      media: media.store,
      instagram: ig.app,
      wait: async (ms) => ready.later(ms),
    },
  );
  const { customer } = ready;
  await customer.instagramSave('ada', 'ig-1', 'acmebrand', 'portfolio-token');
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
        options: [option('film the notes app', { source: 'film', state: 'picked', why: 'Real' })],
      },
    ],
  });
  await customer.pieceSave('ada', {
    id: 'p1',
    signal: 'drafted',
    brief: { title: 'Show the mess', seconds: 3, beats: [{ beat: 1, text: 'My week' }] },
    handoff: {
      hooks: [{ text: 'Your notes are lying' }],
      caption: CAPTION,
      story: 'Join us',
    },
  });
  await approvePiece(customer, 'ada', 'p1');
  const upload = async (key: string, clip: string) => {
    await media.store.put(key, new Blob([clip]).stream());
    await customer.pieceUpload('ada', 'p1', 1, `${ORIGIN}/media/${key}`);
  };
  const offered = async () => (await customer.pieceMake('p1')).replace;
  await upload('acme/p1/up-1-aaaaaaaa.mp4', 'clip 1');
  await customer.renderRun();
  await tool('piece_render').call({ id: 'p1' }, context(customer));
  await customer.renderRun();
  assert.equal(await offered(), undefined, 'a Reel not posted yet is posted, not replaced');
  await tool('piece_post').call({ id: 'p1', hook: 1 }, context(customer));
  await customer.postRun();
  assert.equal(await offered(), undefined, 'the video posted is the one on Instagram');
  ready.later(HOUR);
  await upload('acme/p1/up-1-bbbbbbbb.mp4', 'clip 1, filmed again');
  assert.equal(await offered(), undefined, 'a video out of date replaces nothing');
  await tool('piece_render').call({ id: 'p1' }, context(customer));
  assert.equal(await offered(), undefined, 'nor one still being made');
  await customer.renderRun();
  ig.calls.length = 0;
  return { ...ready, ig, media };
}

/** The piece's first post, as recorded before the replace. */
const firstPost = async (customer: { piecesList(): Promise<Piece[]> }) =>
  (await customer.piecesList())[0]!.posts[0]!;

test('a posted Reel with a newer video offers Replace on Instagram, saying what the Reel it replaces loses', async () => {
  const { customer } = await posted();
  const [piece] = await customer.piecesList();
  const [up] = piece!.posts;
  assert.equal(piece!.status, 'posted');
  const making = await customer.pieceMake('p1');
  assert.deepEqual(making.replace, {
    posts: [{ at: up!.at, link: reelLink('R1') }],
    boosted: null,
  });
  assert.equal(postsHere(making), true, 'the post step shows the new video to post');
  const said = replaceSaid(making)!;
  assert.equal(
    said.line,
    `Posted ${dayOf(up!.at)}. This video is newer than the one on Instagram.`,
  );
  assert.equal(
    said.does,
    `Posts this video to @acmebrand as a new Reel, then deletes the Reel you posted ${dayOf(up!.at)}.`,
  );
  assert.deepEqual(said.loses, [
    `The ${dayOf(up!.at)} Reel's views, likes, comments, shares, and saves go with it.`,
    `Links to the ${dayOf(up!.at)} Reel stop working.`,
    "CMOKit keeps its numbers in this Reel's results, and your tracked link stays the same.",
  ]);
  assert.match(contextOf(making), /Replace on Instagram/);
  await assert.rejects(
    tool('piece_post').call({ id: 'p1', hook: 1 }, context(customer)),
    /already posted/,
    'only Replace now posts a posted Reel again',
  );
});

test('Replace now posts the new Reel, then deletes the old one with its numbers kept, and the new one is the post', async () => {
  const numbers = { views: 1240, likes: 41, comments: 6, shares: 3, saves: 2 };
  const { customer, ig } = await posted(instagram({ numbers }));
  const old = await firstPost(customer);
  let making = await customer.pieceMake('p1');
  const video = making.steps.find((s) => s.render)!.render!.videos[0]!;

  await tool('piece_post').call({ id: 'p1', hook: 1, replace: true }, context(customer));
  assert.deepEqual(
    ig.calls.map((c) => c.call),
    ['scopes'],
    'nothing is posted or deleted until the post runs',
  );
  const asked = (await customer.signals('p1')).findLast((x) => x.kind === 'made');
  assert.deepEqual(asked?.data, { step: 'post', hook: 1, replace: true });
  assert.equal(await customer.postRun(), 1);
  assert.deepEqual(
    ig.calls.map((c) => c.call),
    ['scopes', 'start', 'publish', 'numbers', 'remove'],
    'the new Reel is published before the old one is read and deleted',
  );
  assert.deepEqual(ig.calls[1]!.args.at(-1), { video: PLAY(video.link).play, caption: CAPTION });
  assert.deepEqual(ig.calls.at(-1)!.args, ['R1']);
  assert.deepEqual(
    ig.listed.map((m) => m.id),
    ['R2'],
    'only the new Reel is on Instagram',
  );

  const piece = await customer.piecesList().then((all) => all[0]!);
  assert.equal(piece.status, 'posted');
  assert.equal(piece.posts.length, 2, 'both posts are kept on the piece');
  const [gone, now] = piece.posts;
  assert.equal(gone!.at, old.at);
  assert.equal(gone!.media, 'R1');
  assert.ok(gone!.replaced_at && gone!.removed_at, 'the old post is replaced and deleted');
  assert.deepEqual(gone!.numbers, numbers, 'its numbers as Instagram counted them before');
  assert.equal(now!.url, reelLink('R2'));
  assert.equal(now!.replaced_at, undefined);

  making = await customer.pieceMake('p1');
  assert.deepEqual(making.piece.post, { link: reelLink('R2'), cover: null });
  assert.equal(making.replace, undefined, 'the video is the one on Instagram now');
  assert.deepEqual(making.replaced, [old.at]);
  assert.equal(
    replacedLine(making),
    `Posted ${dayOf(now!.at)}. It replaced the Reel from ${dayOf(old.at)}.`,
  );
  assert.equal(making.still_up, undefined);
  assert.equal(postsHere(making), false);

  const results = await customer.resultsRead({
    from: old.at.slice(0, 10),
    to: now!.at.slice(0, 10),
  });
  const row = results.pieces.find((p) => p.id === 'p1')!;
  assert.deepEqual(row.posted, [old.at, now!.at]);
  assert.deepEqual(row.replaced, [{ posted: old.at, deleted: gone!.removed_at, numbers }]);
});

test('a Reel Instagram will not delete stays up, and the card says so with a way to open it', async () => {
  const { customer, ig } = await posted(instagram({ refuseDelete: true }));
  const old = await firstPost(customer);
  await tool('piece_post').call({ id: 'p1', hook: 1, replace: true }, context(customer));
  await customer.postRun();
  assert.deepEqual(
    ig.listed.map((m) => m.id),
    ['R2', 'R1'],
    'the new Reel is up beside the old one',
  );
  const making = await customer.pieceMake('p1');
  assert.deepEqual(making.piece.post, { link: reelLink('R2'), cover: null });
  assert.deepEqual(making.still_up, [{ at: old.at, link: reelLink('R1') }]);
  assert.equal(making.replace, undefined, 'it is not offered again over the Reel left up');
  assert.deepEqual(stillUpSaid(making), {
    text: `The new Reel is up. The ${dayOf(old.at)} Reel couldn't be deleted, so it's still on Instagram. You can delete it there.`,
    open: [{ label: `Open the ${dayOf(old.at)} Reel`, link: reelLink('R1') }],
  });
});

test('a new Reel Instagram refuses deletes nothing, and the Reel up stays the post', async () => {
  const at: { statuses?: ReelUpload[] } = {};
  const { customer, ig } = await posted(instagram(at));
  const old = await firstPost(customer);
  // The first post went through; Instagram refuses the new one.
  at.statuses = [{ status: 'failed', error: 'The video is too long.' }];
  await tool('piece_post').call({ id: 'p1', hook: 1, replace: true }, context(customer));
  await customer.postRun();
  assert.equal(
    ig.calls.some((c) => c.call === 'remove' || c.call === 'numbers'),
    false,
    'nothing is deleted',
  );
  const [piece] = await customer.piecesList();
  assert.equal(piece!.posts.length, 1);
  const making = await customer.pieceMake('p1');
  assert.equal(making.posting?.status, 'failed');
  assert.deepEqual(making.piece.post, { link: reelLink('R1'), cover: null });
  assert.deepEqual(making.replace?.posts, [{ at: old.at, link: reelLink('R1') }]);
});

test('without the permission to delete, Replace now asks to connect Instagram again and posts nothing', async () => {
  const { customer, ig } = await posted(
    instagram({ granted: ['instagram_basic', 'instagram_content_publish'] }),
  );
  await assert.rejects(
    tool('piece_post').call({ id: 'p1', hook: 1, replace: true }, context(customer)),
    /Connect Instagram again first, so CMOKit can delete the Reel it replaces\./,
  );
  assert.equal(await customer.postRun(), 0);
  assert.deepEqual(
    ig.calls.map((c) => c.call),
    ['scopes'],
  );
});

test('a running boost on the Reel up stops the replace, before anything is posted', async () => {
  const { customer, sql, ig } = await posted();
  const up = await firstPost(customer);
  const boost = {
    id: 'b1',
    status: 'running',
    piece: 'p1',
    post: { id: 'R1', link: reelLink('R1'), caption: CAPTION, kind: 'Reel' },
  };
  sql.all('INSERT INTO boosts (id, at, record) VALUES (?, ?, ?)', 'b1', 1, JSON.stringify(boost));
  const making = await customer.pieceMake('p1');
  assert.deepEqual(making.replace?.boosted, { at: up.at });
  const said = replaceSaid(making)!;
  assert.equal(
    said.boosted,
    `The ${dayOf(up.at)} Reel is in a running boost, so it can't be replaced. Stop the boost first, then replace it.`,
  );
  const utc = new Date(up.at).toLocaleDateString('en', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
  await assert.rejects(
    tool('piece_post').call({ id: 'p1', hook: 1, replace: true }, context(customer)),
    {
      message: `The ${utc} Reel is in a running boost, so it can't be replaced. Stop the boost first, then replace it.`,
    },
  );
  assert.equal(await customer.postRun(), 0);
  assert.equal(ig.calls.length, 0);
});

test('a piece posted twice replaces both Reels, the one known only by its link too, and keeps every post', async () => {
  const { customer, sql, ig, later, media } = await posted();
  // A second post of the piece, recorded by its link only, as one found on Instagram after it went up.
  const [piece] = await customer.piecesList();
  const first = piece!.posts[0]!;
  later(HOUR);
  const second: Piece['posts'][number] = {
    platform: 'instagram',
    at: new Date(Date.parse(first.at) + 2 * HOUR).toISOString(),
    url: reelLink('E1'),
  };
  ig.listed.unshift({
    id: 'E1',
    link: reelLink('E1'),
    caption: CAPTION,
    kind: 'Reel',
    at: second.at,
    cover: null,
  });
  piece!.posts.push(second, {
    platform: 'linkedin',
    at: second.at,
    url: 'https://www.linkedin.com/posts/acme-1',
  });
  sql.all('UPDATE pieces SET record = ? WHERE id = ?', JSON.stringify(piece), 'p1');
  assert.equal(
    (await customer.pieceMake('p1')).replace,
    undefined,
    'a video made before the newest post replaces nothing',
  );
  later(HOUR);
  await media.store.put('acme/p1/up-1-cccccccc.mp4', new Blob(['clip 1, a third take']).stream());
  await customer.pieceUpload('ada', 'p1', 1, `${ORIGIN}/media/acme/p1/up-1-cccccccc.mp4`);
  await tool('piece_render').call({ id: 'p1' }, context(customer));
  await customer.renderRun();

  let making = await customer.pieceMake('p1');
  assert.deepEqual(
    making.piece.post,
    { link: reelLink('E1'), cover: null },
    'the newest post is the one up',
  );
  assert.deepEqual(
    making.replace?.posts.map((p) => p.link),
    [reelLink('R1'), reelLink('E1')],
    'both Reels on Instagram are replaced, oldest first',
  );
  const said = replaceSaid(making)!;
  assert.equal(
    said.does,
    `Posts this video to @acmebrand as a new Reel, then deletes the Reels you posted ${daysOf([first.at, second.at])}.`,
  );

  ig.calls.length = 0;
  await tool('piece_post').call({ id: 'p1', hook: 1, replace: true }, context(customer));
  await customer.postRun();
  assert.deepEqual(
    ig.calls.filter((c) => c.call === 'remove').map((c) => c.args),
    [['R1'], ['E1']],
    'the one known by its link is found on the account and deleted too',
  );
  const after = (await customer.piecesList())[0]!;
  assert.equal(after.posts.length, 4, 'no post is lost');
  assert.deepEqual(
    after.posts.map((p) => [p.platform, p.url, !!p.removed_at]),
    [
      ['instagram', reelLink('R1'), true],
      ['instagram', reelLink('E1'), true],
      ['linkedin', 'https://www.linkedin.com/posts/acme-1', false],
      ['instagram', ig.listed[0]!.link, false],
    ],
  );
  making = await customer.pieceMake('p1');
  assert.deepEqual(making.piece.post, { link: ig.listed[0]!.link, cover: null });
  assert.deepEqual(making.replaced, [first.at, second.at]);
  const story = making.steps.find((s) => s.step === 'story')!;
  assert.equal(story.items[0]!.open, ig.listed[0]!.link, 'the Story step shares the new one');
});

test("the Graph client reads what a token was granted, a Reel's numbers, and deletes it", async () => {
  const asked: { url: URL; method: string }[] = [];
  let insights: 'read' | 'refused' | 'broken' = 'read';
  let scopes: unknown = ['instagram_basic', 7, 'instagram_manage_contents'];
  const app = instagramApp({
    appId: 'app',
    appSecret: 'secret',
    configId: 'cfg',
    redirectUri: 'https://app.example/instagram/callback',
    fetch: async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(input instanceof Request ? input.url : input);
      asked.push({ url, method: init?.method ?? 'GET' });
      if (url.pathname.endsWith('/debug_token')) return Response.json({ data: { scopes } });
      if (url.pathname.endsWith('/R1/insights')) {
        if (insights === 'broken') throw new TypeError('fetch failed');
        return insights === 'read'
          ? Response.json({
              data: [
                { name: 'views', values: [{ value: 1240 }] },
                { name: 'likes', values: [{ value: 41 }] },
                { name: 'saved', total_value: { value: 2 } },
                { name: 'shares', values: [{ value: 'none' }] },
              ],
            })
          : Response.json({ error: { message: 'Missing permission', code: 10 } }, { status: 403 });
      }
      if (url.pathname.endsWith('/R1') && init?.method === 'DELETE')
        return Response.json({ success: true });
      if (url.pathname.endsWith('/R2') && init?.method === 'DELETE')
        return Response.json(
          { error: { message: 'Media is used in an ad', code: 100 } },
          { status: 400 },
        );
      if (url.pathname.endsWith('/R3') && init?.method === 'DELETE')
        return Response.json({ success: false });
      return Response.json({ comments_count: 6 });
    },
  });
  assert.deepEqual(
    await app.scopes('tok'),
    ['instagram_basic', 'instagram_manage_contents'],
    'only the permissions named',
  );
  assert.equal(asked[0]!.url.pathname.endsWith('/debug_token'), true);
  assert.equal(asked[0]!.url.searchParams.get('input_token'), 'tok');
  assert.equal(asked[0]!.url.searchParams.get('access_token'), 'app|secret');
  scopes = 'instagram_basic';
  assert.deepEqual(await app.scopes('tok'), [], 'none, where Meta lists none');
  assert.equal(DELETE_PERMISSION, 'instagram_manage_contents');

  assert.deepEqual(
    await app.numbers('tok', 'R1'),
    { views: 1240, likes: 41, saves: 2 },
    'each number Instagram gives, by its name on the card',
  );
  assert.equal(
    asked.at(-1)!.url.searchParams.get('metric'),
    'views,reach,likes,comments,shares,saved',
  );
  assert.equal(asked.at(-1)!.url.searchParams.get('access_token'), 'tok');
  insights = 'refused';
  assert.deepEqual(
    await app.numbers('tok', 'R1'),
    { comments: 6 },
    "without insights, the post's own counts",
  );
  assert.equal(asked.at(-1)!.url.searchParams.get('fields'), 'like_count,comments_count');
  insights = 'broken';
  await assert.rejects(
    app.numbers('tok', 'R1'),
    /fetch failed/,
    'a failure other than Meta is not hidden',
  );

  await app.remove('tok', 'R1');
  assert.equal(asked.at(-1)!.method, 'DELETE');
  assert.equal(asked.at(-1)!.url.pathname.endsWith('/R1'), true);
  assert.equal(asked.at(-1)!.url.searchParams.get('access_token'), 'tok');
  await assert.rejects(app.remove('tok', 'R2'), /used in an ad/);
  await assert.rejects(app.remove('tok', 'R3'), /Meta answered 200/, 'a delete Meta says failed');
});

test('the days of the Reels a replace names read as a sentence', () => {
  const ats = ['2026-12-16T15:00:00.000Z', '2026-12-18T15:00:00.000Z', '2026-12-23T15:00:00.000Z'];
  assert.equal(daysOf(ats.slice(0, 1)), dayOf(ats[0]!));
  assert.equal(daysOf(ats.slice(0, 2)), `${dayOf(ats[0]!)} and ${dayOf(ats[1]!)}`);
  assert.equal(daysOf(ats), `${dayOf(ats[0]!)}, ${dayOf(ats[1]!)}, and ${dayOf(ats[2]!)}`);
});

test('a boost stopped, or on another Reel, leaves the replace open; one on the Reel, by its ID or its link, stops it', async () => {
  const { customer, sql } = await posted();
  const boost = (id: string, status: string, post: { id: string; link: string }) =>
    sql.all(
      'INSERT INTO boosts (id, at, record) VALUES (?, ?, ?)',
      id,
      Number(id.slice(1)),
      JSON.stringify({
        id,
        status,
        piece: 'p1',
        post: { ...post, caption: CAPTION, kind: 'Reel' },
      }),
    );
  const boosted = async () => (await customer.pieceMake('p1')).replace?.boosted;
  boost('b1', 'stopped', { id: 'R1', link: reelLink('R1') });
  boost('b2', 'running', { id: 'X1', link: reelLink('X1') });
  assert.equal(await boosted(), null, "a stopped boost, and one on another Reel, don't stop it");
  boost('b3', 'paused', { id: 'X2', link: reelLink('R1') });
  const up = await firstPost(customer);
  assert.deepEqual(await boosted(), { at: up.at }, 'a paused boost on its link stops it');
  sql.all('DELETE FROM boosts WHERE id = ?', 'b3');
  boost('b4', 'running', { id: 'R1', link: reelLink('X3') });
  assert.deepEqual(await boosted(), { at: up.at }, 'and one on its media ID');
});

test('a post refused for what the piece is never replaces, and only an approved piece is posted', async () => {
  const { customer } = await posted();
  await customer.pieceSave('ada', { id: 'p1', signal: 'rejected', reason: 'off_voice' });
  await assert.rejects(
    customer.piecePost('ada', 'p1', 1, 'https://app.example/video.mp4', undefined, true),
    /is rejected; only an approved piece is posted/,
  );
});

test('a new Reel published that Instagram has not listed yet deletes nothing, and the old one shows as still up', async () => {
  const later: { unlisted?: boolean; statuses?: ReelUpload[] } = {};
  const { customer, ig } = await posted(instagram(later));
  later.unlisted = true;
  later.statuses = [{ status: 'published' }];
  const old = await firstPost(customer);
  await tool('piece_post').call({ id: 'p1', hook: 1, replace: true }, context(customer));
  await customer.postRun();
  assert.equal(
    ig.calls.some((c) => c.call === 'remove'),
    false,
    'nothing is deleted',
  );
  const making = await customer.pieceMake('p1');
  assert.deepEqual(making.still_up, [{ at: old.at, link: reelLink('R1') }]);
});

test("a Reel whose numbers can't be read, or that is no longer on the account, stays as it was", async () => {
  const { customer, ig, sql } = await posted(instagram({ unread: true }));
  const [piece] = await customer.piecesList();
  // A second post known by a link the account no longer lists.
  piece!.posts.push({
    platform: 'instagram',
    at: piece!.posts[0]!.at.replace(/Z$/, '1Z'),
    url: reelLink('Gone'),
  });
  sql.all('UPDATE pieces SET record = ? WHERE id = ?', JSON.stringify(piece), 'p1');
  await tool('piece_post').call({ id: 'p1', hook: 1, replace: true }, context(customer));
  await customer.postRun();
  assert.deepEqual(
    ig.calls
      .filter((c) => c.call === 'numbers' || c.call === 'remove')
      .map((c) => [c.call, ...c.args]),
    [['numbers', 'R1']],
    "R1's numbers can't be read, so it isn't deleted; the one not listed is never deleted",
  );
  const making = await customer.pieceMake('p1');
  assert.deepEqual(
    making.still_up?.map((p) => p.link),
    [reelLink('R1'), reelLink('Gone')],
  );
});
