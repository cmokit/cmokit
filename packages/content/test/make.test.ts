import assert from 'node:assert/strict';
import { test } from 'node:test';
import { about, firstShown, makingOf, markOf, readyOf } from '../apps/make/view.ts';
import { approvePiece, readyCustomer } from './fixtures.ts';

const option = (media: string, extra: Record<string, unknown> = {}) => ({
  media,
  source: 'own',
  state: 'option',
  ...extra,
});

const HANDOFF = {
  hooks: [
    { text: 'Your notes are a mess', line: 'Your notes are a mess.' },
    { text: 'Stop losing ideas' },
  ],
  script: 'Your notes are a mess. Here is one place for all of it.',
  cover: 'Show the mess',
  caption: 'One place for every idea. Join the waitlist: link in bio.',
  story: 'Join the waitlist',
  comment_word: 'MESS',
  music: { search: 'calm minimal electronic' },
};

/** The brief's beat sheet: each beat's on-screen text. */
const SHEET = [
  { beat: 1, text: 'Your notes are a mess' },
  { beat: 2, text: 'One place for all of it' },
];

async function approvedReel(handoff: Record<string, unknown> = HANDOFF) {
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
          option('film the notes app', {
            source: 'film',
            state: 'picked',
            why: 'It is the real mess',
          }),
        ],
      },
      {
        beat: 2,
        need: 'the brand page',
        options: [option('https://cmokit.example/', { state: 'picked', why: 'The real page' })],
      },
    ],
  });
  await customer.pieceSave('ada', {
    id: 'p1',
    signal: 'drafted',
    brief: { title: 'Show the mess', beats: SHEET },
    handoff: handoff as never,
  });
  await approvePiece(customer, 'ada', 'p1');
  return made;
}

test("an approved Reel's steps come from what was saved on it, in order, each with what to paste", async () => {
  const { customer } = await approvedReel();
  const making = await customer.pieceMake('p1');
  assert.deepEqual(
    making.steps.map((s) => s.step),
    ['clips', 'build', 'voice', 'music', 'hooks', 'post', 'story'],
  );
  assert.equal(making.next, 'clips');
  const step = (id: string) => making.steps.find((s) => s.step === id)!;
  assert.equal(step('clips').title, 'Get your clips');
  assert.deepEqual(
    step('clips').beats,
    [
      {
        beat: 1,
        need: 'the messy notes app',
        how: 'film',
        does: 'Film it on your phone, held upright.',
        ready: false,
      },
      {
        beat: 2,
        need: 'the brand page',
        how: 'own',
        does: 'Open it and save it to your phone.',
        open: 'https://cmokit.example/',
        ready: false,
      },
    ],
    'every beat, with how its clip is got and whether it is ready',
  );
  assert.deepEqual(
    step('music').items,
    [{ label: 'Search for', copy: 'calm minimal electronic' }],
    'with no track picked, the search words',
  );
  assert.equal(step('music').title, 'Add a track (optional)');
  assert.equal(step('music').optional, true, 'the track can be skipped');
  assert.match(step('music').does, /10 to 20 percent.*Skip it if your voice carries the Reel/);
  assert.ok(
    making.steps.filter((s) => s.step !== 'music').every((s) => !s.optional),
    'only the track is optional',
  );
  assert.deepEqual(step('build').items, [
    { label: 'Beat 1, use', text: 'film the notes app' },
    { label: 'Beat 1, text', copy: 'Your notes are a mess' },
    { label: 'Beat 2, use', text: 'https://cmokit.example/', open: 'https://cmokit.example/' },
    { label: 'Beat 2, text', copy: 'One place for all of it' },
    { label: 'Cover text', copy: 'Show the mess' },
  ]);
  assert.equal(step('voice').items[0]!.copy, HANDOFF.script);
  assert.deepEqual(
    step('hooks').items.map((i) => i.copy),
    ['Your notes are a mess', 'Stop losing ideas'],
  );
  assert.deepEqual(
    step('post').items.map((i) => i.label),
    ['Caption', 'Comment word'],
  );
  const link = step('story').items.find((i) => i.label === 'Link sticker')!.copy!;
  assert.match(
    link,
    /^https:\/\/supper\.example\/\?.*utm_content=p1/,
    "the sticker links the piece's tracked link",
  );
  assert.ok(making.steps.every((s) => s.done === null));
});

test('a step with nothing to do is left out, and a picked track is named', async () => {
  const { customer } = await approvedReel({
    hooks: [{ text: 'One hook' }],
    caption: 'A caption',
    music: { search: 'calm', title: 'Quiet Hours', artist: 'Lumen' },
  });
  const making = await customer.pieceMake('p1');
  assert.deepEqual(
    making.steps.map((s) => s.step),
    ['clips', 'build', 'music', 'post'],
    'no script, one hook and no Story sticker',
  );
  const track = making.steps.find((s) => s.step === 'music')!;
  assert.deepEqual(track.items, [{ label: 'Track', copy: 'Quiet Hours' }]);
  assert.match(track.does, /"Quiet Hours" by Lumen/);
});

test('each beat says how its clip is got, and a clip CMOKit recorded is ready and wins before anything is picked', async () => {
  const { customer } = await readyCustomer();
  await customer.pieceSave('ada', {
    signal: 'planned',
    week: '2026-W46',
    offer: 'supper',
    format: 'teaser',
    kind: 'reel',
    destination: 'https://supper.example/',
  });
  const clip = 'https://app.cmokit.example/media/b1/p1/3-plan.mp4';
  await customer.pieceSave('ada', {
    id: 'p1',
    signal: 'media',
    beats: [
      {
        beat: 1,
        need: 'the question typed in the chat',
        options: [option('screen recording of the question', { source: 'screen' })],
      },
      {
        beat: 2,
        need: 'the stock clips',
        options: [
          option('screen recording of the clips', {
            source: 'film',
            state: 'dropped',
            why: 'Too slow',
          }),
          option('Text card: Stock clips', { source: 'card' }),
        ],
      },
      {
        beat: 3,
        need: 'the plan card',
        options: [option('moment: plan', { source: 'screen' }), option(clip, { source: 'screen' })],
      },
      {
        beat: 4,
        need: 'the waitlist page',
        options: [option('moment: waitlist', { source: 'screen' })],
      },
      { beat: 5, need: 'a coffee cup', options: [option('a cup on a desk', { source: 'film' })] },
    ],
  });
  await customer.pieceSave('ada', {
    id: 'p1',
    signal: 'drafted',
    brief: { title: 'Show the mess' },
    handoff: { hooks: [{ text: 'One hook' }], caption: 'A caption' } as never,
  });
  await approvePiece(customer, 'ada', 'p1');
  const making = await customer.pieceMake('p1');
  const step = (id: string) => making.steps.find((s) => s.step === id)!;
  assert.deepEqual(
    step('clips').beats!.map((b) => [b.beat, b.how, b.ready]),
    [
      [1, 'screen', false],
      [2, 'card', true],
      [3, 'recorded', true],
      [4, 'waiting', false],
      [5, 'film', false],
    ],
    'a dropped option is passed over, and a recorded clip comes before a moment still to record',
  );
  assert.equal(step('clips').beats![2]!.open, clip);
  assert.deepEqual(
    step('build')
      .items.filter((i) => i.label.endsWith('use'))
      .map((i) => [i.text, i.open]),
    [
      ['screen recording of the question', undefined],
      ['Text card: Stock clips', undefined],
      ['The clip CMOKit recorded', clip],
      ['moment: waitlist', undefined],
      ['a cup on a desk', undefined],
    ],
    'the build step opens the recorded clip',
  );
});

test('a piece whose beats are all text cards has no clips step', async () => {
  const { customer } = await readyCustomer();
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
    beats: [{ beat: 1, need: 'a card', options: [option('Text card: Hi', { source: 'card' })] }],
  });
  await customer.pieceSave('ada', {
    id: 'p1',
    signal: 'drafted',
    brief: { title: 'Cards' },
    handoff: { caption: 'A caption' } as never,
  });
  await approvePiece(customer, 'ada', 'p1');
  assert.deepEqual(
    (await customer.pieceMake('p1')).steps.map((s) => s.step),
    ['build', 'post'],
  );
});

test('a carousel posts with its alt text, and its hand-off values are checked', async () => {
  const { customer } = await readyCustomer();
  await customer.pieceSave('ada', {
    signal: 'planned',
    week: '2026-W46',
    offer: 'supper',
    format: 'teaser',
    kind: 'carousel',
    destination: 'https://supper.example/',
  });
  const draft = (handoff: unknown, beats: { beat: number; text: string }[] = []) =>
    customer.pieceSave('ada', {
      id: 'p1',
      signal: 'drafted',
      brief: { title: 'Slides', beats },
      handoff: handoff as never,
    });
  await assert.rejects(draft({ alt_text: ['x'.repeat(101)] }), /keep each under 100/);
  await assert.rejects(draft({ hooks: [{ line: 'no text' }] }), /hook 1's on-screen text/);
  await assert.rejects(draft({ music: { title: 'No words' } }), /search words/);
  await assert.rejects(
    draft({}, [
      { beat: 1, text: 'a' },
      { beat: 1, text: 'b' },
    ]),
    /in the brief twice/,
  );
  await assert.rejects(
    customer.pieceSave('ada', { id: 'p1', signal: 'shown', handoff: {} }),
    /with the brief/,
  );
  const saved = await draft({ caption: 'Swipe', alt_text: ['A desk', 'A plan'] }, [
    { beat: 1, text: 'First slide' },
  ]);
  assert.deepEqual(
    saved.beats,
    [{ beat: 1, need: null, text: 'First slide', line: null, seconds: null, options: [] }],
    'a line of the sheet for a beat not saved yet adds the beat',
  );
  await assert.rejects(customer.pieceMake('p1'), /only an approved piece/);
  await approvePiece(customer, 'ada', 'p1');
  const making = await customer.pieceMake('p1');
  assert.deepEqual(
    making.steps.map((s) => s.step),
    ['build', 'post'],
  );
  assert.equal(making.steps[0]!.title, 'Make the slides');
  assert.deepEqual(
    making.steps[1]!.items.map((i) => i.label),
    ['Caption', 'Alt text, 1', 'Alt text, 2'],
  );
});

test("a media save keeps each beat's on-screen text, and the next draft replaces every value", async () => {
  const { customer } = await approvedReel();
  const media = await customer.pieceSave('ada', {
    id: 'p1',
    signal: 'media',
    beats: [{ beat: 1, need: 'the notes app', options: [] }],
  });
  assert.equal(media.beats[0]!.text, 'Your notes are a mess');
  const edited = await customer.pieceSave('ada', {
    id: 'p1',
    signal: 'edited',
    brief: { title: 'Show the mess, again' },
    handoff: { caption: 'New caption' },
  });
  assert.deepEqual(
    edited.beats.map((b) => b.text),
    [null, null],
    'a sheet left out clears the on-screen text',
  );
  assert.equal(edited.handoff!.caption, 'New caption');
  assert.equal(edited.handoff!.script, null);
});

test("Got it marks one beat's clip, and the clips step is done once every beat is ready", async () => {
  const { customer } = await approvedReel();
  await assert.rejects(customer.pieceStep('ada', 'p1', 'clips'), /the beat whose clip/);
  await assert.rejects(customer.pieceStep('ada', 'p1', 'clips', 9), /no clip to get for beat 9/);
  const one = await customer.pieceStep('ada', 'p1', 'clips', 1);
  const clips = () => one.steps.find((s) => s.step === 'clips')!;
  assert.deepEqual(
    clips().beats!.map((b) => b.ready),
    [true, false],
  );
  assert.equal(clips().done, null, 'one beat still to get');
  assert.equal(one.next, 'clips');
  const both = await customer.pieceStep('ada', 'p1', 'clips', 2);
  assert.ok(both.steps[0]!.done, 'every beat ready');
  assert.equal(both.next, 'build');
  const again = await customer.pieceStep('ada', 'p1', 'clips', 2);
  assert.equal(again.steps[0]!.done, both.steps[0]!.done, 'marking it again changes nothing');
  const made = (await customer.signals('p1')).filter((s) => s.kind === 'made');
  assert.equal(made.length, 2, 'each Got it is kept as a signal');
  await customer.pieceSave('ada', {
    id: 'p1',
    signal: 'media',
    beats: [
      {
        beat: 2,
        need: 'the brand page',
        options: [option('https://cmokit.example/new', { state: 'picked', why: 'The new page' })],
      },
    ],
  });
  const changed = await customer.pieceMake('p1');
  assert.deepEqual(
    changed.steps[0]!.beats!.map((b) => b.ready),
    [true, false],
    'new media for a beat is to get again',
  );
});

test('Done marks a step on the piece, once, and Done on the post step records it posted', async () => {
  const { customer } = await approvedReel();
  const after = await customer.pieceStep('ada', 'p1', 'build');
  const build = () => after.steps.find((s) => s.step === 'build')!;
  assert.ok(build().done, 'the build step is done');
  assert.equal(after.next, 'clips', 'the first step not done');
  const at = build().done;
  assert.equal(
    (await customer.pieceStep('ada', 'p1', 'build')).steps.find((s) => s.step === 'build')!.done,
    at,
    'marking it again changes nothing',
  );
  await assert.rejects(customer.pieceStep('ada', 'p1', 'dance'), /step must be one of/);

  const posted = await customer.pieceStep('ada', 'p1', 'post');
  assert.equal(posted.piece.status, 'posted');
  assert.ok(posted.piece.posted);
  const [piece] = await customer.piecesList();
  assert.equal(piece!.posts.length, 1);
  assert.equal(piece!.posts[0]!.platform, 'instagram');
  await customer.pieceStep('ada', 'p1', 'post');
  assert.equal(
    (await customer.piecesList())[0]!.posts.length,
    1,
    'a second Done posts nothing more',
  );
  const kinds = (await customer.signals('p1')).map((s) => s.kind);
  assert.deepEqual(
    kinds.slice(-3),
    ['made', 'posted', 'made'],
    'each Done is kept as a signal, with who and when',
  );
});

test('the track is skipped as it is marked done, and the old find-the-track step is refused', async () => {
  const { customer } = await approvedReel();
  const after = await customer.pieceStep('ada', 'p1', 'music');
  assert.ok(after.steps.find((s) => s.step === 'music')!.done);
  await assert.rejects(customer.pieceStep('ada', 'p1', 'track'), /step must be one of/);
});

test('a piece with no music has no track step', async () => {
  const { customer } = await approvedReel({ caption: 'A caption', script: 'Read this.' });
  assert.ok(!(await customer.pieceMake('p1')).steps.some((s) => s.step === 'music'));
});

test('a piece that has no story step cannot have it marked done', async () => {
  const { customer } = await approvedReel({ caption: 'Only a caption' });
  await assert.rejects(customer.pieceStep('ada', 'p1', 'story'), /has no story step/);
});

test('the make card opens at the first step not done, or the last once all are', async () => {
  const { customer } = await approvedReel();
  const making = makingOf(await customer.pieceMake('p1'))!;
  assert.equal(firstShown(making), 0);
  assert.equal(about(making), 'Reel for supper');
  assert.equal(readyOf(making.steps[0]!.beats!), '0 of 2 ready');
  assert.deepEqual(making.steps.map((_, i) => markOf(making, i)).slice(0, 3), [
    'next',
    'todo',
    'todo',
  ]);
  const all = {
    ...making,
    steps: making.steps.map((s) => ({ ...s, done: '2026-11-09T12:00:00.000Z' })),
  };
  assert.equal(firstShown(all), 6);
  assert.equal(makingOf({ people: [] }), undefined, "any other result is not the make card's");
});

test("a posted Reel's Story step opens the post in Instagram first, since the API adds no link sticker", async () => {
  const { customer } = await approvedReel();
  const before = (await customer.pieceMake('p1')).steps.find((s) => s.step === 'story')!;
  assert.deepEqual(
    before.items.map((i) => i.label),
    ['Link sticker', 'Sticker text'],
    'nothing to open before the post is on record',
  );
  assert.match(before.does, /^Share the post to your Story/);

  const url = 'https://www.instagram.com/reel/abc/';
  await customer.pieceSave('ada', { id: 'p1', signal: 'posted', url });
  const story = (await customer.pieceMake('p1')).steps.find((s) => s.step === 'story')!;
  assert.deepEqual(
    story.items[0],
    { label: 'Open your Reel in Instagram', open: url },
    'the button opens the post itself',
  );
  assert.deepEqual(
    story.items.slice(1).map((i) => i.label),
    ['Link sticker', 'Sticker text'],
    'the values to paste stay, after it',
  );
  assert.match(
    story.does,
    /^Open your Reel in Instagram, tap Share, then Add to story\. Add a link sticker/,
  );
});
