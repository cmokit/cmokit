// Playing a brand's kept videos on the card that shows them (ADR-0061): the card asks for links signed
// for the brand its call names, and the account page plays them with no sign-in, a range at a time,
// or opens one on a page of its own.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createContentServer, type Tokens } from '../src/index.ts';
import {
  PLAY_SECONDS,
  isPlayPath,
  playKey,
  playLinks,
  playOf,
  rangeBytes,
  rangeOf,
} from '../src/media.ts';
import { KEY, mediaStore, readyCustomer } from './fixtures.ts';
import { hosted } from './hosted.ts';

const APP = 'https://app.example';
const VIDEO = 'acme/p1/render-1-abcd1234.mp4';
const BYTES = new Uint8Array(Array.from({ length: 64 }, (_, i) => i));

test('a play link is signed for one file of the brand it names, and lapses', async () => {
  const key = await playKey(KEY);
  const now = Date.UTC(2026, 11, 7);
  const links = await playLinks(`${APP}/media/${VIDEO}`, 'acme', APP, key, now);
  assert.ok(links);
  assert.equal(links.expires, now / 1000 + PLAY_SECONDS);
  assert.match(
    links.play,
    /^https:\/\/app\.example\/play\/acme\/p1\/render-1-abcd1234\.mp4\?e=\d+&s=[A-Za-z0-9_-]{43}$/,
  );
  assert.equal(links.watch, links.play.replace('/play/', '/watch/'));
  assert.deepEqual(await playOf(new URL(links.play), key, now), { page: 'play', key: VIDEO });
  assert.deepEqual(await playOf(new URL(links.watch), key, now), { page: 'watch', key: VIDEO });
  assert.equal(
    await playOf(new URL(links.play), key, (links.expires + 1) * 1000),
    undefined,
    'a lapsed link plays nothing',
  );
  const moved = new URL(links.play);
  moved.pathname = '/play/acme/p1/render-2-abcd1234.mp4';
  assert.equal(await playOf(moved, key, now), undefined, 'a signature holds for its one file');
  const later = new URL(links.play);
  later.searchParams.set('e', String(links.expires + 3600));
  assert.equal(await playOf(later, key, now), undefined, 'and for its one lapse');
  assert.equal(
    await playOf(
      new URL(links.play),
      await playKey(btoa(String.fromCharCode(...new Uint8Array(32).fill(9)))),
      now,
    ),
    undefined,
    'and for its one key',
  );

  assert.equal(
    await playLinks(`${APP}/media/${VIDEO}`, 'other', APP, key),
    undefined,
    "no link to another brand's file",
  );
  assert.equal(
    await playLinks(`https://elsewhere.example/media/${VIDEO}`, 'acme', APP, key),
    undefined,
    "nor to another origin's",
  );
  assert.equal(
    await playLinks(`${APP}/media/acme/p1/voice-abcd1234.m4a`, 'acme', APP, key),
    undefined,
    'nor to a voiceover',
  );
  assert.ok(
    await playLinks(`${APP}/media/acme/p1/up-2-abcd1234.mov`, 'acme', APP, key),
    'a clip the person uploaded plays',
  );
  assert.ok(
    await playLinks(`${APP}/media/acme/p1/2-brief_p1.mp4`, 'acme', APP, key),
    'and a clip CMOKit recorded',
  );
  assert.equal(isPlayPath('/play/acme/p1/../x.mp4'), false);
});

test('a Range header is read as one range of bytes', () => {
  assert.deepEqual(rangeOf('bytes=0-1'), { offset: 0, length: 2 });
  assert.deepEqual(rangeOf('bytes=10-'), { offset: 10 });
  assert.deepEqual(rangeOf('bytes=-5'), { suffix: 5 });
  assert.equal(rangeOf(null), undefined);
  assert.equal(rangeOf('bytes=0-1, 4-5'), undefined, 'more than one range is answered whole');
  assert.equal(rangeOf('bytes=5-2'), null);
  assert.equal(rangeOf('lines=1-2'), null);
  assert.deepEqual(rangeBytes({ offset: 0, length: 2 }, 64), { first: 0, last: 1 });
  assert.deepEqual(rangeBytes({ offset: 60, length: 10 }, 64), { first: 60, last: 63 });
  assert.deepEqual(rangeBytes({ suffix: 100 }, 64), { first: 0, last: 63 });
  assert.equal(rangeBytes({ offset: 64 }, 64), undefined);
});

test('the account page plays a signed link with no sign-in, a range at a time, inline', async () => {
  const { worker, env, media } = await hosted();
  await media.store.put(VIDEO, BYTES.buffer, { httpMetadata: { contentType: 'video/mp4' } });
  const links = (await playLinks(`${APP}/media/${VIDEO}`, 'acme', APP, await playKey(KEY)))!;
  const get = (url: string, headers: Record<string, string> = {}, method = 'GET') =>
    worker.fetch(new Request(url, { method, headers }), env);

  const whole = await get(links.play);
  assert.equal(whole.status, 200);
  assert.equal(whole.headers.get('content-type'), 'video/mp4');
  assert.equal(
    whole.headers.get('content-disposition'),
    'inline; filename="p1-render-1-abcd1234.mp4"',
  );
  assert.equal(whole.headers.get('accept-ranges'), 'bytes');
  assert.equal(
    whole.headers.get('cross-origin-resource-policy'),
    'cross-origin',
    "Claude's card, on another site, plays it",
  );
  assert.equal(whole.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(whole.headers.get('set-cookie'), null);
  assert.deepEqual(new Uint8Array(await whole.arrayBuffer()), BYTES);

  // Safari asks for the first two bytes before it plays anything.
  const first = await get(links.play, { range: 'bytes=0-1' });
  assert.equal(first.status, 206);
  assert.equal(first.headers.get('content-range'), 'bytes 0-1/64');
  assert.equal(first.headers.get('content-length'), '2');
  assert.deepEqual(new Uint8Array(await first.arrayBuffer()), BYTES.slice(0, 2));
  const tail = await get(links.play, { range: 'bytes=-4' });
  assert.equal(tail.headers.get('content-range'), 'bytes 60-63/64');
  assert.deepEqual(new Uint8Array(await tail.arrayBuffer()), BYTES.slice(60));
  const past = await get(links.play, { range: 'bytes=64-' });
  assert.equal(past.status, 416);
  assert.equal(past.headers.get('content-range'), 'bytes */64');
  assert.equal(
    (await get(links.play, { range: 'bytes=9-2' })).status,
    200,
    'a range that cannot be read is answered whole',
  );
  const head = await get(links.play, { range: 'bytes=0-9' }, 'HEAD');
  assert.equal(head.status, 206);
  assert.equal(head.headers.get('content-length'), '10');

  const saved = await get(`${links.play}&dl=1`);
  assert.match(
    saved.headers.get('content-disposition')!,
    /^attachment; /,
    'Save video downloads it',
  );

  const forged = new URL(links.play);
  forged.searchParams.set('s', 'A'.repeat(43));
  assert.equal((await get(forged.toString())).status, 404);
  assert.equal(
    (await get(links.play.replace('/acme/', '/other/'))).status,
    404,
    'a link signed for one brand plays nothing of another',
  );
  assert.equal((await get(`${APP}/play/${VIDEO}`)).status, 404, 'nor does an unsigned one');
  await media.store.delete(VIDEO);
  assert.equal((await get(links.play)).status, 404, 'nor a file no longer kept');
});

test('a signed link opens on a page of its own that plays it, with Save video', async () => {
  const { worker, env, media } = await hosted();
  await media.store.put(VIDEO, BYTES.buffer, { httpMetadata: { contentType: 'video/mp4' } });
  const key = await playKey(KEY);
  const links = (await playLinks(`${APP}/media/${VIDEO}`, 'acme', APP, key))!;
  const page = await worker.fetch(new Request(links.watch), env);
  assert.equal(page.status, 200);
  assert.match(page.headers.get('content-security-policy')!, /media-src 'self'/);
  const html = await page.text();
  const play = links.play.replace(/&/g, '&#38;');
  assert.ok(
    html.includes(`<video src="${play}" controls playsinline autoplay muted`),
    'it plays at once',
  );
  assert.ok(html.includes(`href="${play}&#38;dl=1" download>Save video</a>`));
  assert.doesNotMatch(html, /<script/);

  const lapsed = (await playLinks(
    `${APP}/media/${VIDEO}`,
    'acme',
    APP,
    key,
    Date.now() - (PLAY_SECONDS + 60) * 1000,
  ))!;
  const gone = await worker.fetch(new Request(lapsed.watch), env);
  assert.equal(gone.status, 410);
  assert.match(await gone.text(), /Open the card in Claude again/);

  // A link that holds, to a video no longer kept, says so too, rather than a player with nothing to play,
  // whatever else is kept under a name that starts the same.
  await media.store.delete(VIDEO);
  await media.store.put(`${VIDEO}.old`, BYTES.buffer);
  const deleted = await worker.fetch(new Request(links.watch), env);
  assert.equal(deleted.status, 410);
  const said = await deleted.text();
  assert.match(said, /Open the card in Claude again/);
  assert.doesNotMatch(said, /<video/);
});

test("a card gets play links only for its brand's kept videos, in each answer that names them, and loads them from the account page", async () => {
  const acme = await readyCustomer();
  const tokens: Tokens = {
    check: async (token) =>
      token === 'ada-token' ? { person: 'ada', audience: 'https://content.example' } : undefined,
  };
  const page = '<!doctype html><html><head><title>card</title></head><body>card</body></html>';
  const handle = createContentServer({
    issuer: 'https://auth.example',
    audience: 'https://content.example',
    tokens,
    customer: () => acme.customer,
    account: {
      origin: APP,
      playSecret: KEY,
      exchange: async () => undefined,
      email: async () => null,
    },
    media: mediaStore().store,
    apps: {
      waitlist: page,
      setup: page,
      boost: page,
      make: page,
      status: page,
      brief: page,
      brand: page,
      plan: page,
      messages: page,
    },
  });
  const rpc = async (method: string, params: object) =>
    (
      (await (
        await handle(
          new Request('https://content.example/customers/acme/mcp', {
            method: 'POST',
            headers: { 'content-type': 'application/json', authorization: 'Bearer ada-token' },
            body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
          }),
        )
      ).json()) as any
    ).result;

  const tools = (await rpc('tools/list', {})).tools as { name: string; _meta?: any }[];
  assert.deepEqual(
    tools.find((t) => t.name === 'media_play')!._meta.ui,
    { resourceUri: 'ui://cmokit/make.html', visibility: ['app'] },
    'only a card asks',
  );

  const mine = `${APP}/media/${VIDEO}`;
  const theirs = `${APP}/media/other/p1/render-1-abcd1234.mp4`;
  const called = await rpc('tools/call', {
    name: 'media_play',
    arguments: { links: [mine, theirs, 'https://stock.example/clip', mine] },
  });
  assert.deepEqual(Object.keys(called.structuredContent.plays), [mine]);
  assert.match(called.structuredContent.plays[mine].play, /^https:\/\/app\.example\/play\/acme\//);

  // A brief whose beat uses a kept clip carries its signed links, for the card and the person.
  const clip = `${APP}/media/acme/p1/5-plan.mp4`;
  await acme.customer.pieceSave('ada', {
    signal: 'planned',
    week: '2026-W46',
    offer: 'supper',
    format: 'teaser',
    kind: 'reel',
    destination: 'https://supper.example/',
  });
  await acme.customer.pieceSave('ada', {
    id: 'p1',
    signal: 'media',
    beats: [
      {
        beat: 5,
        need: 'the plan',
        options: [
          { media: clip, source: 'film', state: 'picked', why: 'It shows the plan' },
          { media: 'https://stock.example/clip', source: 'stock', state: 'option' },
        ],
      },
    ],
  });
  await acme.customer.pieceSave('ada', {
    id: 'p1',
    signal: 'drafted',
    brief: { title: 'The plan' },
  });
  const shown = await rpc('tools/call', { name: 'piece_show', arguments: { id: 'p1' } });
  assert.deepEqual(
    Object.keys(shown.structuredContent.plays),
    [clip],
    'only the kept clip is signed',
  );
  assert.match(
    shown.structuredContent.plays[clip].watch,
    /^https:\/\/app\.example\/watch\/acme\/p1\/5-plan\.mp4\?e=\d+&s=/,
  );
  assert.match(
    shown.content[0].text,
    /give them its watch link, never the link it is kept at/,
    'the model hands out the watch link',
  );
  assert.equal(
    shown.structuredContent.beats[0].options[0].media,
    clip,
    'the brief still names the clip where it is kept',
  );
  const plain = await rpc('tools/call', { name: 'offers_list', arguments: {} });
  assert.equal(
    'plays' in plain.structuredContent,
    false,
    'an answer with no kept video carries no links',
  );
  assert.doesNotMatch(plain.content[0].text, /watch link/);

  for (const card of ['make', 'brief', 'plan']) {
    const read = await rpc('resources/read', { uri: `ui://cmokit/${card}.html` });
    assert.ok(
      read.contents[0]._meta.ui.csp.resourceDomains.includes(APP),
      `the ${card} card loads videos from the account page`,
    );
  }
  const status = await rpc('resources/read', { uri: 'ui://cmokit/status.html' });
  assert.equal(
    status.contents[0]._meta.ui.csp.resourceDomains.includes(APP),
    false,
    'a card that plays nothing does not',
  );
});
