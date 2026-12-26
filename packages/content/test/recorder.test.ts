// Recording marketing clips (ADR-0058): a beat's screen option names a moment, a copy of the brand
// with none of its people's records goes to CI's local stack, and each clip comes back to the media
// bucket and onto its option, served only to the brand's users.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { askedMoment, clipFile, clipOf, clipPath, eraseClips, linkedClip } from '../src/media.ts';
import { operatorToken } from '../src/operator.ts';
import { KEY, mediaStore, readyCustomer } from './fixtures.ts';
import { hosted } from './hosted.ts';

const MP4 = new Uint8Array([
  0,
  0,
  0,
  24,
  ...new TextEncoder().encode('ftypisom'),
  0,
  0,
  2,
  0,
  1,
  2,
  3,
  4,
  5,
  6,
  7,
  8,
]);

/** A piece whose beat 2 asks for the brief card, beside a filmed option. */
async function asked() {
  const made = await readyCustomer();
  const { customer } = made;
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
        beat: 2,
        need: 'the brief, approved',
        options: [
          {
            media: 'moment: brief p1',
            source: 'screen',
            state: 'picked',
            why: 'Shows the product',
          },
          { media: 'film the laptop', source: 'film', state: 'option' },
        ],
      },
    ],
  });
  return made;
}

test('a moment is named on a screen option, and its clip has one file, key and address', () => {
  assert.equal(askedMoment('moment: brief p1'), 'brief p1');
  assert.equal(askedMoment('moment: status'), 'status');
  assert.equal(askedMoment('the brief card'), undefined);
  assert.equal(askedMoment('moment: brief ../x'), undefined);
  assert.equal(clipFile(3, 'brief pd7w0pgrci'), '3-brief_pd7w0pgrci.mp4');
  assert.equal(clipFile(1, 'status'), '1-status.mp4');
  assert.equal(clipFile(3, 'brief pd7w0pgrci', 'k2f9x0aa'), '3-brief_pd7w0pgrci.k2f9x0aa.mp4');
  assert.equal(clipFile(1, 'status', 'k2f9x0aa'), '1-status.k2f9x0aa.mp4');
  assert.throws(() => clipFile(0, 'status'));
  assert.throws(() => clipFile(1, 'status', 'Short'), /not a recording's name/);
  assert.deepEqual(clipOf('3-brief_pd7w0pgrci.mp4'), { beat: 3, moment: 'brief pd7w0pgrci' });
  // A recording's own name names neither its beat nor its moment.
  assert.deepEqual(clipOf('3-brief_pd7w0pgrci.k2f9x0aa.mp4'), {
    beat: 3,
    moment: 'brief pd7w0pgrci',
  });
  assert.equal(clipOf('3-brief.k2f9.mp4'), undefined);
  assert.equal(clipOf('3-brief.mov'), undefined);
  assert.deepEqual(clipPath('/media/cmokit/p1/2-brief_p1.mp4'), {
    brand: 'cmokit',
    key: 'cmokit/p1/2-brief_p1.mp4',
  });
  assert.equal(clipPath('/media/cmokit/p1/../2-brief_p1.mp4'), undefined);
  assert.deepEqual(
    linkedClip('https://app.example/media/cmokit/p1/2-brief_p1.mp4', 'https://app.example'),
    { piece: 'p1', file: '2-brief_p1.mp4' },
  );
  assert.equal(
    linkedClip('https://stock.example/media/cmokit/p1/2-brief_p1.mp4', 'https://app.example'),
    undefined,
  );
});

test("a screen recording is a source of a beat's media", async () => {
  const { customer } = await asked();
  const [piece] = await customer.piecesList();
  assert.deepEqual(piece!.beats[0]!.options[0], {
    media: 'moment: brief p1',
    source: 'screen',
    watched: false,
    state: 'picked',
    why: 'Shows the product',
  });
});

test("a copy for the recorder keeps the brand, its pieces and its results, and none of its people's records", async () => {
  const { customer } = await asked();
  const first = await customer.waitlistJoin('ada@example.com', {
    source: { utm_content: 'p1' },
    page: 'https://cmokit.example/?email=ada@example.com',
  });
  await customer.waitlistJoin('bob@example.com', { ref: first.code });
  await customer.inviteCreate('ada', 'Acme');
  const copy = await customer.snapshot();
  assert.deepEqual(Object.keys(copy.tables).sort(), [
    'boosts',
    'brand',
    'brand_proposals',
    'experiments',
    'pieces',
    'settings',
    'signals',
    'visits',
    'waitlist',
  ]);
  assert.equal(copy.tables.pieces!.length, 1);
  assert.deepEqual(
    copy.tables.waitlist!.map((row) => [row.email, row.code, row.referred_by, row.source]),
    [
      ['joined1@example.com', 'joined1', null, '{"utm_content":"p1"}'],
      ['joined2@example.com', 'joined2', 'joined1', null],
    ],
    'entries keep their sources and referrals under made-up addresses',
  );
  assert.ok(!JSON.stringify(copy).includes('example.com/?email'), 'no page an entry joined on');
  assert.ok(!/ada@|bob@/.test(JSON.stringify(copy)), 'no address');
  assert.deepEqual(
    copy.connected.map((c) => Object.keys(c).sort()),
    [['name', 'vendor']],
    'a connection is its service and name alone',
  );
  assert.ok(!JSON.stringify(copy).includes('sealed'));
});

test("a copy loads into another store, as CI's local stack loads it", async () => {
  const { customer } = await asked();
  await customer.waitlistJoin('ada@example.com');
  const copy = await customer.snapshot();
  const { customer: local } = await readyCustomer();
  await local.restore(copy);
  assert.equal((await local.piecesList())[0]!.beats[0]!.options[0]!.media, 'moment: brief p1');
  assert.equal((await local.waitlistList()).length, 1);
  assert.equal(await local.isUser('ada'), false, 'the copy brings no users');
});

test('a clip replaces the option that asked for it, as a media signal by the run, and only that option', async () => {
  const { customer } = await asked();
  const link = 'https://app.example/media/acme/p1/2-brief_p1.mp4';
  const { piece: saved, replaced } = await customer.pieceClip(
    'recorder, owner run 7',
    'p1',
    2,
    'brief p1',
    link,
  );
  assert.equal(replaced, null, 'a moment asked for replaces no file');
  assert.deepEqual(
    saved.beats[0]!.options.map((o) => [o.media, o.source, o.state]),
    [
      [link, 'screen', 'picked'],
      ['film the laptop', 'film', 'option'],
    ],
  );
  assert.equal(saved.beats[0]!.need, 'the brief, approved');
  const signals = (await customer.signals('p1')).filter((s) => s.kind === 'media');
  assert.equal(signals.at(-1)!.person, 'recorder, owner run 7');
  const again = await customer.pieceClip('recorder, owner run 8', 'p1', 2, 'brief p1', link);
  assert.equal(again.piece.beats[0]!.options[0]!.media, link, 'the same link is kept as it is');
  assert.equal(
    (await customer.signals('p1')).filter((s) => s.kind === 'media').length,
    signals.length,
    'and saves nothing new',
  );
  await assert.rejects(
    customer.pieceClip('recorder', 'p1', 1, 'brief p1', link),
    /no screen option/,
  );
  await assert.rejects(
    customer.pieceClip(
      'recorder',
      'p1',
      2,
      'status',
      'https://app.example/media/acme/p1/2-status.mp4',
    ),
    /no screen option/,
  );
});

test("recording a beat again points only this piece's beat at the new file, and the earlier one goes once no piece links it", async () => {
  const { customer } = await asked();
  const first = 'https://app.example/media/acme/p1/2-brief_p1.aaaaaaaa.mp4';
  const second = 'https://app.example/media/acme/p1/2-brief_p1.bbbbbbbb.mp4';
  const third = 'https://app.example/media/acme/p1/2-brief_p1.cccccccc.mp4';
  await customer.pieceClip('recorder', 'p1', 2, 'brief p1', first);
  // A second piece shares the first recording, as an experiment's Reels share a beat.
  await customer.pieceSave('ada', {
    signal: 'planned',
    week: '2026-W46',
    offer: 'supper',
    format: 'teaser',
    kind: 'reel',
    destination: 'https://supper.example/',
  });
  const other = (await customer.piecesList()).find((p) => p.id !== 'p1')!.id;
  await customer.pieceSave('ada', {
    id: other,
    signal: 'media',
    beats: [
      { beat: 2, options: [{ media: first, source: 'screen', state: 'picked', why: 'Shared' }] },
    ],
  });
  const shared = await customer.pieceClip('recorder', 'p1', 2, 'brief p1', second);
  assert.equal(shared.piece.beats[0]!.options[0]!.media, second);
  assert.equal(shared.replaced, null, 'the other piece still links the first recording');
  const otherNow = (await customer.piecesList()).find((p) => p.id === other)!;
  assert.equal(otherNow.beats[0]!.options[0]!.media, first, 'and keeps playing it');
  const alone = await customer.pieceClip('recorder', 'p1', 2, 'brief p1', third);
  assert.equal(alone.piece.beats[0]!.options[0]!.media, third);
  assert.equal(alone.replaced, second, 'no piece links the second recording, so it can go');
  assert.equal(alone.piece.beats[0]!.options[1]!.media, 'film the laptop');
  // A clip of another piece, beat or moment is not this beat's recording.
  for (const media of [
    'https://app.example/media/acme/p9/2-brief_p1.dddddddd.mp4',
    'https://app.example/media/acme/p1/3-brief_p1.dddddddd.mp4',
    'https://app.example/media/acme/p1/2-status.dddddddd.mp4',
    'not a link',
  ]) {
    await customer.pieceSave('ada', {
      id: 'p1',
      signal: 'media',
      beats: [{ beat: 2, options: [{ media, source: 'screen', state: 'picked', why: 'Other' }] }],
    });
    await assert.rejects(
      customer.pieceClip('recorder', 'p1', 2, 'brief p1', third),
      /no screen option/,
      media,
    );
  }
});

test('a dropped option is never given a clip', async () => {
  const { customer } = await asked();
  await customer.pieceSave('ada', {
    id: 'p1',
    signal: 'media',
    beats: [
      {
        beat: 2,
        options: [{ media: 'moment: brief p1', source: 'screen', state: 'dropped', why: 'No' }],
      },
    ],
  });
  await assert.rejects(
    customer.pieceClip(
      'recorder',
      'p1',
      2,
      'brief p1',
      'https://app.example/media/acme/p1/2-brief_p1.aaaaaaaa.mp4',
    ),
    /no screen option/,
  );
});

test('a beat keeps the chat its replay moments play, through media saves and its clip, and needs the question asked', async () => {
  const { customer } = await asked();
  const chat = {
    title: 'studio-marketing',
    asked: 'How do I get the pots seen?',
    answer: 'Show the wheel.\n\nThen the kiln.',
    tap: 'Draft it',
  };
  const saved = await customer.pieceSave('ada', {
    id: 'p1',
    signal: 'media',
    beats: [
      {
        beat: 3,
        need: 'the question asked',
        chat,
        options: [{ media: 'moment: ask', source: 'screen', state: 'picked', why: 'Real chat' }],
      },
    ],
  });
  assert.deepEqual(saved.beats.find((b) => b.beat === 3)!.chat, chat);
  const kept = await customer.pieceSave('ada', {
    id: 'p1',
    signal: 'media',
    beats: [
      {
        beat: 3,
        options: [{ media: 'moment: ask', source: 'screen', state: 'picked', why: 'Real chat' }],
      },
    ],
  });
  assert.deepEqual(
    kept.beats.find((b) => b.beat === 3)!.chat,
    chat,
    'a save without a chat keeps the one the beat has',
  );
  const clipped = await customer.pieceClip(
    'recorder',
    'p1',
    3,
    'ask',
    'https://app.example/media/acme/p1/3-ask.mp4',
  );
  assert.deepEqual(
    clipped.piece.beats.find((b) => b.beat === 3)!.chat,
    chat,
    'and so does its clip',
  );
  await assert.rejects(
    customer.pieceSave('ada', {
      id: 'p1',
      signal: 'media',
      beats: [{ beat: 3, chat: { title: 'x', answer: 'y' }, options: [] }],
    }),
    /asked/,
  );
});

test("a beat keeps the example its boosts moment shows, through media saves and its clip, and refuses one it can't show", async () => {
  const { customer } = await asked();
  const example = {
    boosts: [
      {
        status: 'running',
        budget: 5,
        days: 7,
        caption: 'A Reel',
        results: { spend: 20, reach: 300, impressions: 400, link_clicks: 2 },
        change: 8,
        ring: true,
      },
      { status: 'proposed', budget: 10, days: 7 },
    ],
  };
  const option = {
    media: 'moment: boosts p1',
    source: 'screen',
    state: 'picked',
    why: 'Shows a boost',
  };
  const saved = await customer.pieceSave('ada', {
    id: 'p1',
    signal: 'media',
    beats: [{ beat: 3, need: 'boosts', example, options: [option] }],
  });
  assert.deepEqual(saved.beats.find((b) => b.beat === 3)!.example, {
    boosts: [
      { ...example.boosts[0], caption: 'A Reel' },
      {
        status: 'proposed',
        budget: 10,
        days: 7,
        caption: null,
        results: null,
        change: null,
        ring: false,
      },
    ],
  });
  const kept = await customer.pieceSave('ada', {
    id: 'p1',
    signal: 'media',
    beats: [{ beat: 3, options: [option] }],
  });
  assert.ok(
    kept.beats.find((b) => b.beat === 3)!.example,
    'a save without an example keeps the one the beat has',
  );
  const clipped = await customer.pieceClip(
    'recorder',
    'p1',
    3,
    'boosts p1',
    'https://app.example/media/acme/p1/3-boosts_p1.mp4',
  );
  assert.ok(clipped.piece.beats.find((b) => b.beat === 3)!.example, 'and so does its clip');
  const refused = (given: unknown) =>
    customer.pieceSave('ada', {
      id: 'p1',
      signal: 'media',
      beats: [{ beat: 3, example: given, options: [] }],
    });
  await assert.rejects(refused({ boosts: [] }), /one to four/);
  await assert.rejects(
    refused({ boosts: [{ status: 'running', budget: 5, days: 7 }] }),
    /needs its results/,
  );
  await assert.rejects(
    refused({ boosts: [{ status: 'proposed', budget: 5, days: 7, change: 9 }] }),
    /no results or change/,
  );
  await assert.rejects(
    refused({
      boosts: [
        {
          status: 'running',
          budget: 5,
          days: 7,
          results: { spend: 1, reach: 1, impressions: 1, link_clicks: 1 },
          change: 4,
        },
      ],
    }),
    /higher budget/,
  );
  await assert.rejects(refused({ boosts: [{ status: 'paused', budget: 5, days: 7 }] }), /status/);
});

test("erasing a brand's clips deletes every clip under it and no other brand's", async () => {
  const { kept, store } = mediaStore();
  for (const key of ['acme/p1/1-status.mp4', 'acme/p2/2-brief_p2.mp4', 'acmeco/p1/1-status.mp4'])
    await store.put(key, MP4.buffer);
  assert.equal(await eraseClips(store, 'acme'), 2);
  assert.deepEqual([...kept.keys()], ['acmeco/p1/1-status.mp4']);
});

test("the recorder's actions answer only a Cloudflare token that can manage the account, and keep a clip on its option", async () => {
  const { worker, env, media, call } = await hosted();
  // A piece with a screen option, made through the object as the tools make it.
  const { proposal } = (await call('acme', 'brandChange', 'ada', {
    base_version: 0,
    reason: 'First',
    sections: { positioning: 'A breakfast.' },
    offers: [{ id: 'supper', name: 'Supper', pattern: 'series' }],
  })) as { proposal: { id: string } };
  await call('acme', 'brandApprove', 'ada', proposal.id);
  const { id } = (await call('acme', 'pieceSave', 'ada', {
    signal: 'planned',
    week: '2026-W46',
    offer: 'supper',
    format: 'teaser',
    kind: 'reel',
    destination: 'https://supper.example/',
  })) as { id: string };
  {
    // The operator token, as the workflows derive it from the credential key the server holds.
    const good = await operatorToken(KEY);
    const operate = (path: string, token: string | null, body?: BodyInit) =>
      worker.fetch(
        new Request(`https://mcp.example/operator/${path}`, {
          method: 'POST',
          body: body ?? '{}',
          headers: {
            ...(token ? { authorization: `Bearer ${token}` } : {}),
            'x-operator': 'owner run 9',
          },
        }),
        env,
      );
    assert.equal((await operate('snapshot', null)).status, 404);
    assert.equal((await operate('snapshot', 'bad')).status, 404);
    assert.equal((await operate('clip?piece=p1&beat=2&moment=brief%20p1', 'bad', MP4)).status, 404);
    assert.equal(media.kept.size, 0, 'nothing is kept for a token other than the operator token');

    const copy = (await (await operate('snapshot', good)).json()) as {
      tables: Record<string, unknown[]>;
      connected: unknown[];
    };
    assert.ok(
      'pieces' in copy.tables,
      "the copy is of WAITLIST_CUSTOMER's brand when none is named",
    );
    assert.ok(!('users' in copy.tables));

    const clip = (moment: string, body: BodyInit = MP4) =>
      operate(`clip?piece=${id}&beat=2&moment=${encodeURIComponent(moment)}`, good, body);
    const unasked = await clip(`brief ${id}`);
    assert.equal(unasked.status, 500);
    assert.match(((await unasked.json()) as { error: string }).error, /no screen option/);
    assert.equal(media.kept.size, 0, 'a clip no option asked for is not kept');

    await call('acme', 'pieceSave', 'ada', {
      id,
      signal: 'media',
      beats: [
        { beat: 2, options: [{ media: `moment: brief ${id}`, source: 'screen', state: 'option' }] },
      ],
    });
    assert.equal((await clip(`brief ${id}`, 'not a video')).status, 400);
    assert.equal((await clip('../x')).status, 400);
    const kept = await clip(`brief ${id}`);
    assert.equal(kept.status, 200);
    const first: { link: string; bytes: number } = await kept.json();
    const { link } = first;
    assert.equal(first.bytes, MP4.byteLength);
    const file = link.split('/').at(-1);
    assert.match(file ?? '', new RegExp(`^2-brief_${id}\\.[a-z0-9]{8}\\.mp4$`));
    assert.equal(link, `https://app.example/media/acme/${id}/${file}`);
    assert.deepEqual([...media.kept.keys()], [`acme/${id}/${file}`]);
    const picked = async () => {
      const [piece] = (await call('acme', 'piecesList')) as {
        beats: { options: { media: string }[] }[];
      }[];
      return piece?.beats[0]?.options[0]?.media;
    };
    assert.equal(await picked(), link);
    const again = await clip(`brief ${id}`);
    assert.equal(again.status, 200);
    const second: { link: string } = await again.json();
    const next = second.link;
    assert.notEqual(next, link, 'recording it again makes a new file');
    assert.deepEqual(
      [...media.kept.keys()],
      [`acme/${id}/${next.split('/').at(-1)}`],
      'and the one it replaced goes, since no piece links it',
    );
    assert.equal(await picked(), next);

    // The clip read back for the stack's cards to play, and only a clip, upload or render of the brand.
    const read = await operate(`media?path=${id}/${next.split('/').at(-1)}`, good);
    assert.equal(read.status, 200);
    assert.deepEqual(new Uint8Array(await read.arrayBuffer()), MP4);
    assert.equal((await operate(`media?path=${id}/2-brief_${id}.mp4`, 'bad')).status, 404);
    assert.equal(
      (await operate(`media?path=${id}/9-status.mp4`, good)).status,
      500,
      "a clip the brand doesn't have",
    );
    assert.equal((await operate('media?path=../acmeco/x/1-status.mp4', good)).status, 400);
    assert.equal((await operate(`media?path=${id}/notes.txt`, good)).status, 400);
  }
});

test('the account page serves a clip only to a signed-in user of its brand, as a download', async () => {
  const { worker, env, media } = await hosted();
  await media.store.put('acme/p1/2-brief_p1.mp4', MP4.buffer);
  const get = (token: string | null, path = '/media/acme/p1/2-brief_p1.mp4', range?: string) =>
    worker.fetch(
      new Request(`https://app.example${path}`, {
        headers: {
          ...(token ? { cookie: `__Host-cmokit-session=${token}` } : {}),
          ...(range ? { range } : {}),
        },
      }),
      env,
    );
  const served = await get('ta');
  assert.equal(served.status, 200);
  assert.equal(served.headers.get('content-type'), 'video/mp4');
  assert.match(
    served.headers.get('content-disposition')!,
    /^attachment; filename="p1-2-brief_p1.mp4"$/,
  );
  assert.deepEqual(new Uint8Array(await served.arrayBuffer()), MP4);
  assert.equal((await get('tb')).status, 404, 'not to a user of another brand');
  assert.equal((await get(null)).status, 302, 'not to someone signed out');
  assert.equal((await get('ta', '/media/acme/p1/9-status.mp4')).status, 404);
  assert.equal(served.headers.get('cache-control'), 'private, no-store');
  assert.equal(served.headers.get('cross-origin-resource-policy'), null, "no other site's page");

  // Asked to play, as the upload page does, it answers inline and a range at a time, as a phone asks.
  const played = await get('ta', '/media/acme/p1/2-brief_p1.mp4?play=1', 'bytes=1-2');
  assert.equal(played.status, 206);
  assert.match(played.headers.get('content-disposition')!, /^inline; /);
  assert.equal(played.headers.get('content-range'), `bytes 1-2/${MP4.byteLength}`);
  assert.deepEqual(new Uint8Array(await played.arrayBuffer()), MP4.slice(1, 3));
  assert.equal(
    (await get('tb', '/media/acme/p1/2-brief_p1.mp4?play=1')).status,
    404,
    'and to no user of another brand',
  );
});

test("deleting the account of a brand's only user deletes the brand's clips too", async () => {
  const { worker, env, media } = await hosted();
  await media.store.put('acme/p1/1-status.mp4', MP4.buffer);
  await media.store.put('other/p1/1-status.mp4', MP4.buffer);
  const done = await worker.fetch(
    new Request('https://app.example/account/delete', {
      method: 'POST',
      body: new URLSearchParams({ confirm: 'delete', from: 'account' }),
      headers: {
        cookie: '__Host-cmokit-session=tb',
        origin: 'https://app.example',
        'content-type': 'application/x-www-form-urlencoded',
      },
    }),
    env,
  );
  assert.equal(done.status, 200);
  assert.deepEqual([...media.kept.keys()], ['acme/p1/1-status.mp4']);
});
