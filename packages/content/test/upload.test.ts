// Uploading clips and a voiceover from the phone (ADR-0059): each beat's clip and a Reel's voiceover go
// up in parts to the brand's media, land on the piece as the person's own picks, and are served back
// only to the brand's users; the make card links the page.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  MAX_CLIP,
  UPLOAD_PART,
  clipPath,
  isUploadLink,
  mediaType,
  uploadFile,
  uploadName,
  uploadOf,
} from '../src/media.ts';
import { spokenBeats } from '../src/make.ts';
import { pieceLines } from '../src/status.ts';
import { approvePiece, readyCustomer } from './fixtures.ts';
import { hosted } from './hosted.ts';

const option = (media: string, extra: Record<string, unknown> = {}) => ({
  media,
  source: 'own',
  state: 'option',
  ...extra,
});
const ORIGIN = 'https://app.example';

/** An approved Reel: beat 1 to film, beat 2 a text card, beat 3 a screen recording; with a script. */
async function reel() {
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
      {
        beat: 3,
        need: 'the plan card',
        options: [
          option('screen recording of the plan', {
            source: 'screen',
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
    brief: { title: 'Show the mess' },
    handoff: {
      hooks: [{ text: 'One hook' }],
      caption: 'A caption',
      script: 'Your notes are a mess.',
    } as never,
  });
  await approvePiece(customer, 'ada', 'p1');
  return made;
}

test('an upload is kept under a name of its own, by the type the phone gives it', () => {
  assert.equal(uploadFile({ beat: 3 }, 'video/quicktime', 'k2f9x0aa'), 'up-3-k2f9x0aa.mov');
  assert.equal(
    uploadFile({ beat: 1 }, 'video/mp4; codecs="avc1"', 'k2f9x0aa'),
    'up-1-k2f9x0aa.mp4',
  );
  assert.equal(uploadFile({ voice: true }, 'audio/mp4', 'k2f9x0aa'), 'voice-k2f9x0aa.m4a');
  assert.equal(
    uploadFile({ voice: true }, 'audio/webm;codecs=opus', 'k2f9x0aa'),
    'voice-k2f9x0aa.weba',
  );
  assert.equal(uploadFile({ beat: 1 }, 'audio/mp4', 'k2f9x0aa'), undefined, 'a beat takes a video');
  assert.equal(uploadFile({ voice: true }, 'image/png', 'k2f9x0aa'), undefined);
  assert.equal(uploadFile({ beat: 0 }, 'video/mp4', 'k2f9x0aa'), undefined);
  assert.equal(uploadFile({ beat: 1 }, 'video/mp4', '../x'), undefined);
  assert.match(uploadName(), /^[a-z0-9]{8}$/);
  assert.deepEqual(uploadOf('up-3-k2f9x0aa.mov'), { beat: 3 });
  assert.deepEqual(uploadOf('voice-k2f9x0aa.m4a'), { voice: true });
  assert.equal(uploadOf('up-3.mov'), undefined);
  assert.deepEqual(clipPath('/media/acme/p1/up-3-k2f9x0aa.mov'), {
    brand: 'acme',
    key: 'acme/p1/up-3-k2f9x0aa.mov',
  });
  assert.equal(mediaType('acme/p1/up-3-k2f9x0aa.mov'), 'video/quicktime');
  assert.equal(mediaType('acme/p1/voice-k2f9x0aa.m4a'), 'audio/mp4');
  assert.equal(isUploadLink(`${ORIGIN}/media/acme/p1/up-3-k2f9x0aa.mov`), true);
  assert.equal(
    isUploadLink(`${ORIGIN}/media/acme/p1/voice-k2f9x0aa.m4a`),
    false,
    "a voiceover is no beat's clip",
  );
  assert.equal(
    isUploadLink(`${ORIGIN}/media/acme/p1/3-plan.mp4`),
    false,
    'a clip CMOKit recorded is not an upload',
  );
  assert.equal(
    isUploadLink('http://localhost:4311/media/acme/p1/up-3-k2f9x0aa.mov'),
    true,
    "a local stack's account page is on http",
  );
});

test("an uploaded clip is the beat's pick, ready on the make card, and a new one replaces it", async () => {
  const { customer } = await reel();
  assert.deepEqual(
    (await customer.pieceUploads('p1')).beats,
    [
      {
        beat: 1,
        need: 'the messy notes app',
        text: null,
        does: 'Film it on your phone, held upright, then upload it.',
        screen: false,
        how: null,
        open: null,
      },
      {
        beat: 3,
        need: 'the plan card',
        text: null,
        does: null,
        screen: true,
        how: null,
        open: null,
      },
    ],
    'every beat but a text card takes a clip',
  );
  const first = `${ORIGIN}/media/acme/p1/up-1-aaaaaaaa.mov`;
  const saved = await customer.pieceUpload('ada', 'p1', 1, first);
  assert.equal(saved.replaced, null);
  assert.deepEqual(saved.uploads.beats[0], {
    beat: 1,
    need: 'the messy notes app',
    text: null,
    does: 'Uploaded.',
    screen: false,
    how: 'uploaded',
    open: first,
  });
  const [piece] = await customer.piecesList();
  assert.equal(piece!.status, 'approved', 'an upload keeps the approval');
  assert.deepEqual(
    piece!.beats[0]!.options.map((o) => [o.media, o.source, o.state]),
    [
      ['film the notes app', 'film', 'option'],
      [first, 'own', 'picked'],
    ],
  );

  const making = await customer.pieceMake('p1', `${ORIGIN}/upload?b=acme&p=p1`);
  const step = (id: string) => making.steps.find((s) => s.step === id)!;
  assert.deepEqual(step('clips').items, [
    {
      label: 'Upload page',
      text: 'Upload clips from your phone, any size',
      open: `${ORIGIN}/upload?b=acme&p=p1`,
    },
  ]);
  assert.deepEqual(
    step('clips').beats!.map((b) => [b.beat, b.how, b.ready]),
    [
      [1, 'uploaded', true],
      [2, 'card', true],
      [3, 'screen', false],
    ],
  );
  assert.deepEqual(
    step('build').items.find((i) => i.label === 'Beat 1, use'),
    { label: 'Beat 1, use', text: 'The clip you uploaded', open: first },
  );
  assert.deepEqual(step('voice').items.at(-1), {
    label: 'Upload page',
    text: 'Record it while you read the script',
    open: `${ORIGIN}/upload?b=acme&p=p1&step=voice`,
  });
  assert.equal(
    (await customer.pieceMake('p1')).steps.find((s) => s.step === 'clips')!.items.length,
    0,
    'no link without the page',
  );

  const second = `${ORIGIN}/media/acme/p1/up-1-bbbbbbbb.mp4`;
  const again = await customer.pieceUpload('ada', 'p1', 1, second);
  assert.equal(again.replaced, first);
  const [now] = await customer.piecesList();
  assert.deepEqual(
    now!.beats[0]!.options.map((o) => [o.media, o.state]),
    [
      ['film the notes app', 'option'],
      [second, 'picked'],
    ],
    'the earlier upload is gone',
  );
  await assert.rejects(customer.pieceUpload('ada', 'p1', 9, second), /no beat 9/);
});

test("a beat's recording steps are saved with its media, keep the approval, and are the upload page's instruction", async () => {
  const { customer } = await reel();
  const shot = 'Type this, then hold on the cursor: my notes are a mess';
  await customer.pieceSave('ada', {
    id: 'p1',
    signal: 'media',
    beats: [
      {
        beat: 3,
        shot,
        options: [
          option('screen recording of the plan', {
            source: 'screen',
            state: 'picked',
            why: 'The real thing',
          }),
        ],
      },
    ],
  });
  const [piece] = await customer.piecesList();
  assert.equal(piece!.status, 'approved', 'recording steps need no new approval');
  assert.equal(piece!.beats[2]!.need, 'the plan card', 'the shot need is kept');
  assert.deepEqual((await customer.pieceUploads('p1')).beats.at(-1), {
    beat: 3,
    need: 'the plan card',
    text: null,
    does: shot,
    screen: true,
    how: null,
    open: null,
  });
  await assert.rejects(
    customer.pieceSave('ada', {
      id: 'p1',
      signal: 'media',
      beats: [{ beat: 3, shot: 3, options: [] }],
    } as never),
    /recording steps must be text/,
  );
});

test('a file another piece still links is kept when one piece replaces it, and goes once none does', async () => {
  const { customer } = await reel();
  const shared = `${ORIGIN}/media/acme/p1/up-1-aaaaaaaa.mp4`;
  await customer.pieceUpload('ada', 'p1', 1, shared);
  // A second piece takes the first's clip for its beat 1, as an experiment's Reels share theirs.
  await customer.pieceSave('ada', {
    signal: 'planned',
    week: '2026-W46',
    offer: 'supper',
    format: 'teaser',
    kind: 'reel',
    destination: 'https://supper.example/',
  });
  const [, second] = await customer.piecesList();
  await customer.pieceSave('ada', {
    id: second!.id,
    signal: 'media',
    beats: [
      {
        beat: 1,
        need: 'the messy notes app',
        options: [option(shared, { state: 'picked', why: 'The same clip' })],
      },
    ],
  });

  const own = `${ORIGIN}/media/acme/p1/up-1-bbbbbbbb.mp4`;
  assert.equal(
    (await customer.pieceUpload('ada', 'p1', 1, own)).replaced,
    null,
    'the first piece replaces the clip, but the second still links it, so it stays',
  );
  const theirs = `${ORIGIN}/media/acme/${second!.id}/up-1-cccccccc.mp4`;
  assert.equal(
    (await customer.pieceUpload('ada', second!.id, 1, theirs)).replaced,
    shared,
    'once the second piece replaces it too, no piece links it, so it goes',
  );

  // A voiceover's file is kept the same way while another piece has it as its own voiceover.
  const voice = `${ORIGIN}/media/acme/p1/voice-aaaaaaaa.m4a`;
  await customer.pieceVoice('ada', 'p1', voice);
  await customer.pieceVoice('ada', second!.id, voice);
  assert.deepEqual(
    (await customer.pieceVoice('ada', 'p1', `${ORIGIN}/media/acme/p1/voice-bbbbbbbb.m4a`)).replaced,
    [],
    "a voiceover that is another piece's voiceover stays",
  );
  assert.deepEqual(
    (await customer.pieceVoice('ada', second!.id, `${ORIGIN}/media/acme/p1/voice-cccccccc.m4a`))
      .replaced,
    [voice],
    'once neither has it, it goes',
  );
});

test('a Reel keeps a voiceover from the upload page, and the voice step opens it', async () => {
  const { customer } = await reel();
  const link = `${ORIGIN}/media/acme/p1/voice-aaaaaaaa.m4a`;
  const saved = await customer.pieceVoice('ada', 'p1', link);
  assert.deepEqual(saved.replaced, []);
  // Its beats have no spoken lines, so the teleprompter scrolls the script.
  assert.deepEqual(saved.uploads.voice, {
    script: 'Your notes are a mess.',
    link,
    at: saved.uploads.voice!.at,
    beats: null,
  });
  const voice = (await customer.pieceMake('p1')).steps.find((s) => s.step === 'voice')!;
  assert.deepEqual(voice.items.at(-1), {
    label: 'Your recording',
    text: 'Recorded on the upload page',
    open: link,
  });
  assert.match(voice.does, /save it to your phone, then in Edits add it/);
  assert.deepEqual(
    (await customer.pieceVoice('ada', 'p1', `${ORIGIN}/media/acme/p1/voice-bbbbbbbb.m4a`)).replaced,
    [link],
  );
  const media = (await customer.signals('p1')).filter((s) => s.kind === 'media');
  assert.equal(media.at(-1)!.person, 'ada');
});

test('a question left on the upload page waits on the piece for Claude, with a link back to its card, until answered', async () => {
  const { customer } = await reel();
  const shown = await customer.pieceLeave(
    'ada',
    'p1',
    3,
    '  Should I show the whole plan or just the top?  ',
  );
  assert.deepEqual(shown.left, {
    step: 3,
    text: 'Should I show the whole plan or just the top?',
    at: shown.left!.at,
  });
  const making = await customer.pieceMake('p1', `${ORIGIN}/upload?b=acme&p=p1`);
  assert.deepEqual(making.left, {
    step: 3,
    text: 'Should I show the whole plan or just the top?',
    at: shown.left!.at,
    back: `${ORIGIN}/upload?b=acme&p=p1&beat=3`,
  });
  const [piece] = await customer.piecesList();
  assert.equal(piece!.left!.by, 'ada');
  assert.equal(piece!.status, 'approved', 'asking changes nothing else');
  assert.deepEqual(
    pieceLines(piece!, [], false).left[0],
    {
      what: 'Answer your question on Show the mess',
      detail: 'Should I show the whole plan or just the top?',
      chat: 'answer your question on "Show the mess"',
    },
    'the status card puts it first',
  );
  assert.equal(
    (await customer.pieceLeave('ada', 'p1', 'voice', 'Too long?')).left!.step,
    'voice',
    'a later question replaces it',
  );
  await customer.pieceSave('ada', { id: 'p1', signal: 'answered' } as never);
  assert.equal((await customer.pieceMake('p1')).left, undefined);
  assert.equal((await customer.pieceUploads('p1')).left, null);
  await assert.rejects(
    customer.pieceSave('ada', { id: 'p1', signal: 'answered' } as never),
    /no question waiting/,
  );
  await assert.rejects(
    customer.pieceLeave('ada', 'p1', 2, 'A card?'),
    /not on this piece's upload page/,
    'a text card has no card on the page',
  );
  await assert.rejects(customer.pieceLeave('ada', 'p1', 1, '   '), /what is on your mind/);
  await assert.rejects(customer.pieceLeave('ada', 'p1', 1, 'x'.repeat(1001)), /under 1000/);
});

test("text edited and saved on the upload page changes the piece, and the save is the person's approval", async () => {
  const { customer } = await reel();
  const shown = await customer.pieceText('bob', 'p1', 1, '  My notes are a mess  ');
  assert.equal(shown.beats[0]!.text, 'My notes are a mess');
  let [piece] = await customer.piecesList();
  assert.equal(piece!.beats[0]!.text, 'My notes are a mess');
  assert.equal(piece!.status, 'approved', 'the save approves it as it now reads');
  assert.equal(piece!.approved!.by, 'bob');
  const signals = await customer.signals('p1');
  assert.deepEqual(
    signals.slice(-2).map((s) => [s.kind, s.person]),
    [
      ['edited', 'bob'],
      ['approved', 'bob'],
    ],
  );
  assert.deepEqual(signals.at(-2)!.data, { on: 'upload', beat: 1, text: 'My notes are a mess' });

  const again = (await customer.signals('p1')).length;
  await customer.pieceText('ada', 'p1', 1, 'My notes are a mess');
  assert.equal((await customer.signals('p1')).length, again, 'text left as it was changes nothing');
  assert.equal((await customer.piecesList())[0]!.approved!.by, 'bob');

  assert.equal(
    (await customer.pieceText('ada', 'p1', 'voice', 'Your notes are chaos.')).voice!.script,
    'Your notes are chaos.',
  );
  [piece] = await customer.piecesList();
  assert.equal(piece!.handoff!.script, 'Your notes are chaos.');
  assert.equal(
    (await customer.pieceText('ada', 'p1', 1, '  ')).beats[0]!.text,
    null,
    'empty text takes the on-screen text away',
  );

  await assert.rejects(customer.pieceText('ada', 'p1', 'voice', '   '), /Write the script/);
  await assert.rejects(
    customer.pieceText('ada', 'p1', 2, 'A card?'),
    /not on this piece's upload page/,
  );
  await assert.rejects(customer.pieceText('ada', 'p1', 1, 'x'.repeat(301)), /under 300/);
  await assert.rejects(customer.pieceText('ada', 'p1', 'voice', 'x'.repeat(3001)), /under 3000/);

  await customer.pieceSave('ada', {
    id: 'p1',
    signal: 'edited',
    brief: { title: 'Wheel night', beats: [{ beat: 1, text: 'A new first line' }] },
  });
  await assert.rejects(
    customer.pieceText('ada', 'p1', 1, 'Hi'),
    /isn't approved yet/,
    'a brief waiting on its card is approved there',
  );
});

test('only a Reel takes a voiceover, and a rejected piece takes nothing', async () => {
  const { customer } = await readyCustomer();
  await customer.pieceSave('ada', {
    signal: 'planned',
    week: '2026-W46',
    offer: 'supper',
    format: 'teaser',
    kind: 'carousel',
    destination: 'https://supper.example/',
  });
  assert.equal((await customer.pieceUploads('p1')).voice, null);
  await assert.rejects(
    customer.pieceVoice('ada', 'p1', `${ORIGIN}/media/acme/p1/voice-aaaaaaaa.m4a`),
    /only a Reel has a voiceover/,
  );
  await customer.pieceSave('ada', { id: 'p1', signal: 'rejected', reason: 'other' } as never);
  await assert.rejects(customer.pieceUploads('p1'), /rejected/);
});

/** The hosted Worker with an approved Reel on acme, and the account page's calls as ada makes them from the page. */
async function page(renders = false) {
  const made = await hosted(renders);
  const { call } = made;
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
  await call('acme', 'pieceSave', 'ada', {
    id,
    signal: 'media',
    beats: [
      {
        beat: 1,
        need: 'the messy notes app',
        options: [
          option('film the notes app', { source: 'film', state: 'picked', why: 'The real thing' }),
        ],
      },
    ],
  });
  const as =
    (token: string | null, origin: string | null = ORIGIN) =>
    (method: string, path: string, body?: BodyInit, type?: string) =>
      made.worker.fetch(
        new Request(`${ORIGIN}${path}`, {
          method,
          ...(body !== undefined ? { body } : {}),
          headers: {
            ...(token ? { cookie: `__Host-cmokit-session=${token}` } : {}),
            ...(origin ? { origin } : {}),
            ...(type ? { 'content-type': type } : {}),
          },
        }),
        made.env,
      );
  const json = (send: ReturnType<typeof as>) => (path: string, body: unknown) =>
    send('POST', path, JSON.stringify(body), 'application/json');
  return {
    ...made,
    id,
    ada: as('ta'),
    elsewhere: as('ta', 'https://evil.example'),
    bob: as('tb'),
    out: as(null),
    json,
  };
}

test("the upload page is a user's alone, and signing in comes back to it", async () => {
  const { id, ada, bob, out } = await page();
  const shown = await ada('GET', `/upload?b=acme&p=${id}`);
  assert.equal(shown.status, 200);
  assert.match(
    shown.headers.get('content-security-policy')!,
    /connect-src 'self'; media-src blob:/,
  );
  const html = await shown.text();
  assert.match(html, /Beat 1 of 1/);
  assert.match(html, /Upload the recording/);
  assert.match(html, /the messy notes app/);
  assert.match(html, /Film it on your phone, held upright, then upload it\./);
  assert.match(html, /Read it through/);
  assert.match(
    await (await ada('GET', `/upload?b=acme&p=${id}&step=voice`)).text(),
    /<p[^>]*>Voiceover<\/p>/,
    'a link can open on the voiceover',
  );
  assert.match(
    await (await ada('GET', `/upload?b=acme&p=${id}&beat=1`)).text(),
    /Beat 1 of 1/,
    'or on a beat',
  );
  assert.equal(
    (await bob('GET', `/upload?b=acme&p=${id}`)).status,
    303,
    "another brand's user goes to their own account",
  );
  assert.equal(
    (await ada('GET', '/upload?b=acme&p=nope')).headers.get('location') ?? '',
    '',
    'a piece not found shows a notice',
  );
  const signedOut = await out('GET', `/upload?b=acme&p=${id}`);
  assert.equal(signedOut.status, 302);
  assert.match(
    signedOut.headers.getSetCookie().join('\n'),
    new RegExp(`upload\\.acme\\.${id}`),
    'the page is kept to come back to',
  );
});

test('a clip goes up in parts, lands on its beat, is served with its type, and a new one deletes it', async () => {
  const { id, ada, json, media, call } = await page();
  const big = new Uint8Array(UPLOAD_PART + 5).map((_, i) => i % 251);
  const started = await json(ada)('/upload/start', {
    b: 'acme',
    p: id,
    beat: 1,
    type: 'video/quicktime',
    size: big.byteLength,
  });
  assert.equal(started.status, 200);
  const { key, upload, part } = (await started.json()) as {
    key: string;
    upload: string;
    part: number;
  };
  assert.match(key, new RegExp(`^acme/${id}/up-1-[a-z0-9]{8}\\.mov$`));
  assert.equal(part, UPLOAD_PART);
  const parts = [];
  for (let n = 1, at = 0; at < big.byteLength; n++, at += part) {
    const sent = await ada(
      'PUT',
      `/upload/part?k=${encodeURIComponent(key)}&u=${upload}&n=${n}`,
      big.slice(at, at + part),
    );
    assert.equal(sent.status, 200);
    parts.push(await sent.json());
  }
  assert.equal(parts.length, 2);
  assert.equal(
    (await json(ada)('/upload/done', { k: key, u: upload, parts: [...parts].reverse() })).status,
    400,
    'parts out of order are refused',
  );
  const done = await json(ada)('/upload/done', { k: key, u: upload, parts });
  assert.equal(done.status, 200);
  const link = `${ORIGIN}/media/${key}`;
  assert.deepEqual(((await done.json()) as { uploads: { beats: unknown[] } }).uploads.beats, [
    {
      beat: 1,
      need: 'the messy notes app',
      text: null,
      does: 'Uploaded.',
      screen: false,
      how: 'uploaded',
      open: link,
    },
  ]);
  const [piece] = (await call('acme', 'piecesList')) as {
    beats: { options: { media: string; state: string }[] }[];
  }[];
  assert.deepEqual(
    piece!.beats[0]!.options.map((o) => [o.media, o.state]),
    [
      ['film the notes app', 'option'],
      [link, 'picked'],
    ],
  );

  const served = await ada('GET', `/media/${key}`);
  assert.equal(served.headers.get('content-type'), 'video/quicktime');
  assert.deepEqual(new Uint8Array(await served.arrayBuffer()), big);

  // A new clip for the beat replaces it, and the earlier file goes.
  const next = (await (
    await json(ada)('/upload/start', { b: 'acme', p: id, beat: 1, type: 'video/mp4', size: 3 })
  ).json()) as { key: string; upload: string };
  const one = await (
    await ada(
      'PUT',
      `/upload/part?k=${encodeURIComponent(next.key)}&u=${next.upload}&n=1`,
      new Uint8Array([1, 2, 3]),
    )
  ).json();
  assert.equal(
    (await json(ada)('/upload/done', { k: next.key, u: next.upload, parts: [one] })).status,
    200,
  );
  assert.deepEqual([...media.kept.keys()], [next.key]);
  assert.equal(media.uploads.size, 0);
});

test('the voiceover goes up the same way, and an upload left unfinished is dropped', async () => {
  const { id, ada, json, media, call } = await page();
  const started = (await (
    await json(ada)('/upload/start', { b: 'acme', p: id, voice: true, type: 'audio/mp4', size: 4 })
  ).json()) as { key: string; upload: string };
  assert.match(started.key, /\/voice-[a-z0-9]{8}\.m4a$/);
  const one = await (
    await ada(
      'PUT',
      `/upload/part?k=${encodeURIComponent(started.key)}&u=${started.upload}&n=1`,
      new Uint8Array([1, 2, 3, 4]),
    )
  ).json();
  // A take read to the beats sends when each beat's line came to the teleprompter's band.
  const done = await json(ada)('/upload/done', {
    k: started.key,
    u: started.upload,
    parts: [one],
    starts: [0, 4.5, 7],
  });
  assert.equal(
    ((await done.json()) as { uploads: { voice: { link: string } } }).uploads.voice.link,
    `${ORIGIN}/media/${started.key}`,
  );
  assert.equal(media.types.get(started.key), 'audio/mp4');
  const [piece] = (await call('acme', 'piecesList')) as {
    voice: { takes: { link: string; by: string; starts?: number[] }[] };
  }[];
  assert.equal(piece!.voice.takes.at(-1)!.by, 'ada');
  assert.deepEqual(piece!.voice.takes.at(-1)!.starts, [0, 4.5, 7]);

  const left = (await (
    await json(ada)('/upload/start', { b: 'acme', p: id, beat: 1, type: 'video/mp4', size: 4 })
  ).json()) as { key: string; upload: string };
  assert.equal(media.uploads.size, 1);
  assert.equal((await json(ada)('/upload/abort', { k: left.key, u: left.upload })).status, 200);
  assert.equal(media.uploads.size, 0);
});

test("the page keeps a question for Claude and shows the piece again on coming back, for the brand's users alone", async () => {
  const { id, ada, bob, elsewhere, json, call } = await page();
  const asked = await json(ada)('/upload/ask', {
    b: 'acme',
    p: id,
    beat: 1,
    text: 'Is a screenshot enough?',
  });
  assert.equal(asked.status, 200);
  assert.equal(
    ((await asked.json()) as { uploads: { left: { step: number } } }).uploads.left.step,
    1,
  );
  const [piece] = (await call('acme', 'piecesList')) as { left: { text: string; by: string } }[];
  assert.deepEqual([piece!.left.text, piece!.left.by], ['Is a screenshot enough?', 'ada']);
  assert.equal(
    (await json(ada)('/upload/ask', { b: 'acme', p: id, text: 'Where?' })).status,
    400,
    'it names its card',
  );
  assert.equal(
    (await json(bob)('/upload/ask', { b: 'acme', p: id, beat: 1, text: 'Hi' })).status,
    403,
  );
  assert.equal(
    (await json(elsewhere)('/upload/ask', { b: 'acme', p: id, beat: 1, text: 'Hi' })).status,
    403,
    'a question comes from the page alone',
  );
  const view = await ada('GET', `/upload/view?b=acme&p=${id}`);
  assert.equal(view.status, 200);
  assert.equal(
    ((await view.json()) as { uploads: { left: { text: string } } }).uploads.left.text,
    'Is a screenshot enough?',
  );
  assert.equal((await bob('GET', `/upload/view?b=acme&p=${id}`)).status, 403);
});

test("the page saves edited text as the person's approval, for the brand's users alone", async () => {
  const { id, ada, bob, elsewhere, json, call } = await page();
  await call('acme', 'pieceSave', 'ada', {
    id,
    signal: 'drafted',
    brief: { title: 'Show the mess' },
    handoff: {
      hooks: [{ text: 'One hook' }],
      caption: 'A caption',
      script: 'Your notes are a mess.',
    },
  });
  const shown = (await call('acme', 'pieceShow', id)) as { piece: { updated_at: string } };
  await call('acme', 'pieceApprove', 'ada', id, shown.piece.updated_at);
  const saved = await json(ada)('/upload/text', {
    b: 'acme',
    p: id,
    beat: 1,
    text: 'My notes are a mess',
  });
  assert.equal(saved.status, 200);
  assert.equal(
    ((await saved.json()) as { uploads: { beats: { text: string }[] } }).uploads.beats[0]!.text,
    'My notes are a mess',
  );
  const [piece] = (await call('acme', 'piecesList')) as {
    status: string;
    approved: { by: string };
    beats: { text: string }[];
  }[];
  assert.deepEqual(
    [piece!.status, piece!.approved.by, piece!.beats[0]!.text],
    ['approved', 'ada', 'My notes are a mess'],
  );
  assert.equal(
    (await json(ada)('/upload/text', { b: 'acme', p: id, text: 'Hi' })).status,
    400,
    'it names its card',
  );
  assert.equal(
    (await json(ada)('/upload/text', { b: 'acme', p: id, beat: 1 })).status,
    400,
    'it sends the text',
  );
  assert.equal(
    (await json(bob)('/upload/text', { b: 'acme', p: id, beat: 1, text: 'Hi' })).status,
    403,
  );
  assert.equal(
    (await json(elsewhere)('/upload/text', { b: 'acme', p: id, beat: 1, text: 'Hi' })).status,
    403,
    'an edit comes from the page alone',
  );
});

test("an upload is refused to anyone but the brand's users, from anywhere but the page, and past its limits", async () => {
  const { id, ada, elsewhere, bob, out, json } = await page();
  const start = (send: Parameters<typeof json>[0], body: Record<string, unknown>) =>
    json(send)('/upload/start', {
      b: 'acme',
      p: id,
      beat: 1,
      type: 'video/mp4',
      size: 10,
      ...body,
    });
  const error = async (answer: Response) => [
    answer.status,
    ((await answer.json()) as { error: string }).error,
  ];
  assert.deepEqual(await error(await start(out, {})), [
    401,
    'You were signed out. Reload this page to sign in again.',
  ]);
  assert.equal((await start(bob, {})).status, 403);
  assert.equal((await start(elsewhere, {})).status, 403, "a call needs the page's own origin");
  assert.equal((await start(ada, { type: 'image/png' })).status, 400);
  assert.equal((await start(ada, { beat: 7 })).status, 400, 'a beat the piece has not got');
  assert.match((await error(await start(ada, { size: MAX_CLIP + 1 })))[1] as string, /over 1 GB/);
  const started = (await (await start(ada, {})).json()) as { key: string; upload: string };
  assert.equal(
    (
      await bob(
        'PUT',
        `/upload/part?k=${encodeURIComponent(started.key)}&u=${started.upload}&n=1`,
        new Uint8Array([1]),
      )
    ).status,
    403,
    "another brand's user can't send a part",
  );
  assert.equal(
    (
      await ada(
        'PUT',
        `/upload/part?k=${encodeURIComponent('acme/x/3-plan.mp4')}&u=${started.upload}&n=1`,
        new Uint8Array([1]),
      )
    ).status,
    403,
    'nor anyone write over a recorded clip',
  );
  assert.equal(
    (
      await ada(
        'PUT',
        `/upload/part?k=${encodeURIComponent(started.key)}&u=${started.upload}&n=1`,
        new Uint8Array(UPLOAD_PART + 1),
      )
    ).status,
    400,
  );
});

test("the teleprompter keeps to the beats only when every beat has a spoken line and seconds, in the beats' order", () => {
  const beat = (n: number, line: string | undefined, from: number, to: number) => ({
    beat: n,
    ...(line === undefined ? {} : { line }),
    seconds: { from, to },
  });
  const beats = [
    beat(2, 'Second line', 4, 9),
    beat(1, '  First line ', 0, 4),
    beat(3, 'Last line', 9, 12),
  ];
  assert.deepEqual(spokenBeats({ beats } as never), [
    { beat: 1, line: 'First line', from: 0, to: 4 },
    { beat: 2, line: 'Second line', from: 4, to: 9 },
    { beat: 3, line: 'Last line', from: 9, to: 12 },
  ]);
  for (const [i, broken] of [
    beat(2, undefined, 4, 9),
    beat(2, '   ', 4, 9),
    beat(2, 'Second line', 9, 9),
    { beat: 2, line: 'Second line' },
  ].entries()) {
    assert.equal(
      spokenBeats({ beats: [beats[1], broken, beats[2]] } as never),
      null,
      `case ${i + 1}: one beat without both is no pacing`,
    );
  }
  assert.equal(spokenBeats({ beats: [] } as never), null);
});

/** What an answer holds at a path of fields; undefined where it holds nothing there. */
const valueAt = (value: unknown, ...path: string[]): unknown =>
  path.reduce<unknown>(
    (at, name) => (at && typeof at === 'object' ? Reflect.get(at, name) : undefined),
    value,
  );
/** The text an answer holds at a path of fields. */
function textAt(value: unknown, ...path: string[]): string {
  const found = valueAt(value, ...path);
  if (typeof found !== 'string') throw new Error(`No text at ${path.join('.')}`);
  return found;
}

test("the page takes another Reel's newer recording of the shared lines, for the brand's users alone, and the old file goes", async () => {
  // CMOKit renders the brand's Reels, so it can join takes.
  const { ada, bob, json, media, call } = await page(true);
  // Two Reels of one experiment saying the same but their first line, each beat a text card.
  const trial = textAt(
    await call('acme', 'experimentSave', 'ada', {
      step: 'proposed',
      hypothesis: 'Because the hook is what people stop for, we believe a question hook wins.',
      why: 'Replies quote the hook.',
    }),
    'id',
  );
  const shared = ['One place for every plan.', 'Find it in a tap.'];
  const saying = async (hook: string) => {
    const id = textAt(
      await call('acme', 'pieceSave', 'ada', {
        signal: 'planned',
        week: '2026-W46',
        offer: 'supper',
        format: 'teaser',
        kind: 'reel',
        destination: 'https://supper.example/',
        experiment: trial,
      }),
      'id',
    );
    const lines = [hook, ...shared];
    await call('acme', 'pieceSave', 'ada', {
      id,
      signal: 'drafted',
      brief: {
        title: hook,
        seconds: 12,
        beats: lines.map((line, i) => ({ beat: i + 1, from: i * 4, to: i * 4 + 4, line })),
      },
      handoff: { hooks: [], caption: 'A caption', script: lines.join(' ') },
    });
    const seen = textAt(await call('acme', 'pieceShow', id), 'piece', 'updated_at');
    await call('acme', 'pieceApprove', 'ada', id, seen);
    return id;
  };
  const one = await saying('Your notes are a mess.');
  const two = await saying('Where did that plan go?');
  const file = async (piece: string, name: string) => {
    const key = `acme/${piece}/voice-${name}.m4a`;
    await media.store.put(key, new Uint8Array([1]).buffer);
    return { key, link: `${ORIGIN}/media/${key}` };
  };
  // The first Reel is recorded whole; the second takes its shared lines and records beat 1.
  const old = await file(one, 'aaaaaaaa');
  await call('acme', 'pieceVoice', 'ada', one, old.link, [0, 4, 8]);
  const own = await file(two, 'bbbbbbbb');
  await call('acme', 'pieceVoice', 'ada', two, own.link, [0.1], [1]);
  // The first records again; its old file stays while the second still takes from it.
  const again = await file(one, 'cccccccc');
  await call('acme', 'pieceVoice', 'ada', one, again.link, [0, 4, 8]);
  assert.ok(await media.store.get(old.key));

  assert.equal((await json(bob)('/upload/use', { b: 'acme', p: two })).status, 403);
  assert.equal((await json(ada)('/upload/use', { b: 'Acme!', p: two })).status, 403);
  assert.equal((await json(ada)('/upload/use', { b: 'acme', p: 'not a piece' })).status, 403);
  const used = await json(ada)('/upload/use', { b: 'acme', p: two });
  assert.equal(used.status, 200);
  const body: unknown = await used.json();
  assert.equal(valueAt(body, 'uploads', 'voice', 'byBeat', 'newer'), null);
  const heard = valueAt(body, 'uploads', 'voice', 'byBeat', 'heard');
  assert.ok(Array.isArray(heard));
  assert.deepEqual(
    heard.map((h: unknown) => textAt(h, 'play').startsWith(again.link)),
    [false, true, true],
    'beats 2 and 3 play the new recording',
  );
  // No piece uses the old file now, so it goes; the new one and the second's own stay.
  assert.equal(await media.store.get(old.key), null);
  assert.ok(await media.store.get(again.key));
  assert.ok(await media.store.get(own.key));
  // Taken already, there is no newer recording to take.
  assert.equal((await json(ada)('/upload/use', { b: 'acme', p: two })).status, 400);
});
