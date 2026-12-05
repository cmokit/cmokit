import assert from 'node:assert/strict';
import { test } from 'node:test';
import { about, firstShown, makingOf, progress } from '../apps/make/view.ts';
import { approvePiece, readyCustomer } from './fixtures.ts';

const option = (media: string, extra: Record<string, unknown> = {}) => ({ media, source: 'own', state: 'option', ...extra });

const HANDOFF = {
  hooks: [{ text: 'Your notes are a mess', line: 'Your notes are a mess.' }, { text: 'Stop losing ideas' }],
  script: 'Your notes are a mess. Here is one place for all of it.',
  cover: 'Show the mess',
  caption: 'One place for every idea. Join the waitlist: link in bio.',
  story: 'Join the waitlist',
  comment_word: 'MESS',
  music: { search: 'calm minimal electronic' },
};

/** The brief's beat sheet: each beat's on-screen text. */
const SHEET = [{ beat: 1, text: 'Your notes are a mess' }, { beat: 2, text: 'One place for all of it' }];

async function approvedReel(handoff: Record<string, unknown> = HANDOFF) {
  const made = await readyCustomer();
  const { customer } = made;
  await customer.pieceSave('ada', { signal: 'planned', week: '2026-W46', offer: 'table', format: 'teaser', kind: 'reel', destination: 'https://table.example/' });
  await customer.pieceSave('ada', {
    id: 'p1', signal: 'media', beats: [
      { beat: 1, need: 'the messy notes app', options: [option('film the notes app', { source: 'film', state: 'picked', why: 'It is the real mess' })] },
      { beat: 2, need: 'the brand page', options: [option('https://cmokit.example/', { state: 'picked', why: 'The real page' })] },
    ],
  });
  await customer.pieceSave('ada', { id: 'p1', signal: 'drafted', brief: { title: 'Show the mess', beats: SHEET }, handoff: handoff as never });
  await approvePiece(customer, 'ada', 'p1');
  return made;
}

test('an approved Reel\'s steps come from what was saved on it, in order, each with what to paste', async () => {
  const { customer } = await approvedReel();
  const making = await customer.pieceMake('p1');
  assert.deepEqual(making.steps.map((s) => s.step), ['track', 'film', 'build', 'voice', 'music', 'hooks', 'post', 'story']);
  assert.equal(making.next, 'track');
  const step = (id: string) => making.steps.find((s) => s.step === id)!;
  assert.deepEqual(step('track').items, [{ label: 'Search for', copy: 'calm minimal electronic' }], 'with no track picked, the search words');
  assert.deepEqual(step('film').items, [{ label: 'Beat 1', text: 'the messy notes app' }], 'only what is still to film');
  assert.deepEqual(step('build').items, [
    { label: 'Beat 1, use', text: 'film the notes app' },
    { label: 'Beat 1, text', copy: 'Your notes are a mess' },
    { label: 'Beat 2, use', text: 'https://cmokit.example/', open: 'https://cmokit.example/' },
    { label: 'Beat 2, text', copy: 'One place for all of it' },
    { label: 'Cover text', copy: 'Show the mess' },
  ]);
  assert.equal(step('voice').items[0]!.copy, HANDOFF.script);
  assert.deepEqual(step('hooks').items.map((i) => i.copy), ['Your notes are a mess', 'Stop losing ideas']);
  assert.deepEqual(step('post').items.map((i) => i.label), ['Caption', 'Comment word']);
  const link = step('story').items.find((i) => i.label === 'Link sticker')!.copy!;
  assert.match(link, /^https:\/\/table\.example\/\?.*utm_content=p1/, 'the sticker links the piece\'s tracked link');
  assert.ok(making.steps.every((s) => s.done === null));
});

test('a step with nothing to do is left out, and a picked track is named', async () => {
  const { customer } = await approvedReel({ hooks: [{ text: 'One hook' }], caption: 'A caption', music: { search: 'calm', title: 'Quiet Hours', artist: 'Lumen' } });
  const making = await customer.pieceMake('p1');
  assert.deepEqual(making.steps.map((s) => s.step), ['track', 'film', 'build', 'music', 'post'], 'no script, one hook and no Story sticker');
  assert.deepEqual(making.steps[0]!.items, [{ label: 'Track', copy: 'Quiet Hours' }]);
  assert.match(making.steps[0]!.does, /"Quiet Hours" by Lumen/);
});

test('before anything is picked, a beat\'s planned recording is still a step to film', async () => {
  const { customer } = await readyCustomer();
  await customer.pieceSave('ada', { signal: 'planned', week: '2026-W46', offer: 'table', format: 'teaser', kind: 'reel', destination: 'https://table.example/' });
  await customer.pieceSave('ada', {
    id: 'p1', signal: 'media', beats: [
      { beat: 1, need: 'the question typed in the chat', options: [option('screen recording of the question', { source: 'film' })] },
      { beat: 2, need: 'the stock clips', options: [
        option('screen recording of the clips', { source: 'film', state: 'dropped', why: 'Too slow' }),
        option('Text card: Stock clips', { source: 'card' }),
      ] },
      { beat: 3, need: 'the waitlist page', options: [option('screen recording of the waitlist page', { source: 'film' }), option('a still', { source: 'own' })] },
    ],
  });
  await customer.pieceSave('ada', { id: 'p1', signal: 'drafted', brief: { title: 'Show the mess' }, handoff: { hooks: [{ text: 'One hook' }], caption: 'A caption' } as never });
  await approvePiece(customer, 'ada', 'p1');
  const making = await customer.pieceMake('p1');
  const step = (id: string) => making.steps.find((s) => s.step === id)!;
  assert.deepEqual(step('film').items, [
    { label: 'Beat 1', text: 'the question typed in the chat' },
    { label: 'Beat 3', text: 'the waitlist page' },
  ], 'each beat\'s first option not dropped, so a dropped recording is not filmed');
  assert.deepEqual(step('build').items.map((i) => i.text), [
    'screen recording of the question', 'Text card: Stock clips', 'screen recording of the waitlist page',
  ]);
});

test('a carousel posts with its alt text, and its hand-off values are checked', async () => {
  const { customer } = await readyCustomer();
  await customer.pieceSave('ada', { signal: 'planned', week: '2026-W46', offer: 'table', format: 'teaser', kind: 'carousel', destination: 'https://table.example/' });
  const draft = (handoff: unknown, beats: { beat: number; text: string }[] = []) =>
    customer.pieceSave('ada', { id: 'p1', signal: 'drafted', brief: { title: 'Slides', beats }, handoff: handoff as never });
  await assert.rejects(draft({ alt_text: ['x'.repeat(101)] }), /keep each under 100/);
  await assert.rejects(draft({ hooks: [{ line: 'no text' }] }), /hook 1's on-screen text/);
  await assert.rejects(draft({ music: { title: 'No words' } }), /search words/);
  await assert.rejects(draft({}, [{ beat: 1, text: 'a' }, { beat: 1, text: 'b' }]), /in the brief twice/);
  await assert.rejects(customer.pieceSave('ada', { id: 'p1', signal: 'shown', handoff: {} }), /with the brief/);
  const saved = await draft({ caption: 'Swipe', alt_text: ['A desk', 'A plan'] }, [{ beat: 1, text: 'First slide' }]);
  assert.deepEqual(saved.beats, [{ beat: 1, need: null, text: 'First slide', line: null, seconds: null, options: [] }], 'a line of the sheet for a beat not saved yet adds the beat');
  await assert.rejects(customer.pieceMake('p1'), /only an approved piece/);
  await approvePiece(customer, 'ada', 'p1');
  const making = await customer.pieceMake('p1');
  assert.deepEqual(making.steps.map((s) => s.step), ['build', 'post']);
  assert.equal(making.steps[0]!.title, 'Make the slides');
  assert.deepEqual(making.steps[1]!.items.map((i) => i.label), ['Caption', 'Alt text, 1', 'Alt text, 2']);
});

test('a media save keeps each beat\'s on-screen text, and the next draft replaces every value', async () => {
  const { customer } = await approvedReel();
  const media = await customer.pieceSave('ada', { id: 'p1', signal: 'media', beats: [{ beat: 1, need: 'the notes app', options: [] }] });
  assert.equal(media.beats[0]!.text, 'Your notes are a mess');
  const edited = await customer.pieceSave('ada', { id: 'p1', signal: 'edited', brief: { title: 'Show the mess, again' }, handoff: { caption: 'New caption' } });
  assert.deepEqual(edited.beats.map((b) => b.text), [null, null], 'a sheet left out clears the on-screen text');
  assert.equal(edited.handoff!.caption, 'New caption');
  assert.equal(edited.handoff!.script, null);
});

test('Done marks a step on the piece, once, and Done on the post step records it posted', async () => {
  const { customer } = await approvedReel();
  const after = await customer.pieceStep('ada', 'p1', 'track');
  assert.ok(after.steps[0]!.done, 'the track step is done');
  assert.equal(after.next, 'film');
  const at = after.steps[0]!.done;
  assert.equal((await customer.pieceStep('ada', 'p1', 'track')).steps[0]!.done, at, 'marking it again changes nothing');
  await assert.rejects(customer.pieceStep('ada', 'p1', 'dance'), /step must be one of/);

  const posted = await customer.pieceStep('ada', 'p1', 'post');
  assert.equal(posted.piece.status, 'posted');
  assert.ok(posted.piece.posted);
  const [piece] = await customer.piecesList();
  assert.equal(piece!.posts.length, 1);
  assert.equal(piece!.posts[0]!.platform, 'instagram');
  await customer.pieceStep('ada', 'p1', 'post');
  assert.equal((await customer.piecesList())[0]!.posts.length, 1, 'a second Done posts nothing more');
  const kinds = (await customer.signals('p1')).map((s) => s.kind);
  assert.deepEqual(kinds.slice(-3), ['made', 'posted', 'made'], 'each Done is kept as a signal, with who and when');
});

test('a piece that has no story step cannot have it marked done', async () => {
  const { customer } = await approvedReel({ caption: 'Only a caption' });
  await assert.rejects(customer.pieceStep('ada', 'p1', 'story'), /has no story step/);
});

test('the make card opens at the first step not done, or the last once all are', async () => {
  const { customer } = await approvedReel();
  const making = makingOf(await customer.pieceMake('p1'))!;
  assert.equal(firstShown(making), 0);
  assert.equal(progress(making.steps), '0 of 8 done');
  assert.equal(about(making), 'Reel for table');
  const all = { ...making, steps: making.steps.map((s) => ({ ...s, done: '2026-11-09T12:00:00.000Z' })) };
  assert.equal(firstShown(all), 7);
  assert.equal(makingOf({ people: [] }), undefined, 'any other result is not the make card\'s');
});
