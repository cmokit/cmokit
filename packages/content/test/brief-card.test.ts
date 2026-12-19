import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  about,
  approvable,
  approval,
  beatHeading,
  beatMedia,
  briefOf,
  changeChat,
  facts,
  hook,
  length,
  script,
  state,
  values,
} from '../apps/brief/view.ts';
import { TOOLS } from '../src/tools.ts';
import { readyCustomer } from './fixtures.ts';

async function drafted() {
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
    beats: [
      {
        beat: 1,
        options: [
          { media: 'IMG_1.mov', source: 'own', state: 'dropped', why: 'Blurry' },
          { media: 'IMG_2.mov', source: 'own', state: 'picked', why: 'Sharp' },
        ],
      },
    ],
  });
  await customer.pieceSave('ada', {
    id: 'p1',
    signal: 'drafted',
    brief: {
      title: 'The quiet table',
      emotion: 'calm',
      seconds: 12,
      promote: false,
      ai: { level: 'L1', check: 'Captions only' },
      beats: [
        { beat: 1, from: 0, to: 2, text: 'Founders, breathe', need: 'Close on coffee' },
        { beat: 2, text: 'Sit with us' },
      ],
    },
    handoff: {
      hooks: [{ text: 'Founders, breathe', frame: 'Steam off a cup' }],
      caption: 'Join us Thursday.',
      alt_text: ['A table'],
      music: { search: 'calm piano' },
    },
  });
  return customer;
}

test('the brief card shows the brief as fields, and waits for Approve until it is approved', async () => {
  const customer = await drafted();
  const shown = briefOf(await customer.pieceShow('p1'))!;
  assert.ok(shown);
  assert.equal(
    briefOf({ piece: { id: 'p1' } }),
    undefined,
    'anything without a brief is not shown',
  );
  assert.equal(about(shown), 'Reel, 12 s, for Supper');
  assert.equal(hook(shown), 'Founders, breathe');
  assert.deepEqual(
    script(shown),
    [{ beat: 2, text: 'Sit with us' }],
    'the script leaves out a beat that only repeats the hook',
  );
  assert.deepEqual(state(shown), { text: 'To approve', variant: 'quiet' });
  assert.equal(approvable(shown), true);
  assert.equal(approval(shown), null);
  assert.deepEqual(facts(shown), [
    { label: 'Emotion', value: 'calm' },
    { label: 'Length', value: '12 seconds' },
    { label: 'Promote', value: 'No' },
    { label: 'AI', value: 'L1: Captions only' },
  ]);
  assert.deepEqual(shown.beats.map(beatHeading), ['Beat 1 · 0 to 2 s', 'Beat 2']);
  assert.deepEqual(shown.beats.map(beatMedia), ['IMG_2.mov', null], 'the pick, not the drop');
  assert.deepEqual(values(shown), [
    { label: 'Caption', value: 'Join us Thursday.' },
    { label: 'Alt text, 1', value: 'A table' },
    { label: 'Music', value: 'Search for calm piano' },
  ]);
  assert.equal(changeChat(shown), 'rework the brief for "The quiet table"');

  const approved = briefOf(await customer.pieceApprove('ada', 'p1', shown.piece.updated_at))!;
  assert.deepEqual(state(approved), { text: 'Approved', variant: 'accent' });
  assert.equal(approvable(approved), false);
  assert.equal(approval(approved), 'Approved by ada on Nov 9, 2026.');
});

test('a brief with no length of its own takes it from where its last beat ends', async () => {
  const shown = briefOf(await (await drafted()).pieceShow('p1'))!;
  const timed = {
    ...shown,
    brief: { ...shown.brief, seconds: null },
    beats: [
      { ...shown.beats[0]!, seconds: { from: 0, to: 2 } },
      { ...shown.beats[1]!, seconds: { from: 2, to: 9 } },
    ],
  };
  assert.equal(length(timed), 9);
  assert.equal(length({ ...timed, beats: [] }), null);
  assert.equal(about({ ...timed, beats: [] }), 'Reel for Supper');
});

test('a card names who approved a brief as the person looking knows them, and never by their account id', async () => {
  const customer = await drafted();
  const shown = briefOf(await customer.pieceShow('p1'))!;
  await customer.pieceApprove('ada', 'p1', shown.piece.updated_at);
  const show = TOOLS.find((t) => t.name === 'piece_show')!;
  const seen = async (person: string, who?: (p: string) => Promise<string | null>) =>
    approval(
      briefOf(
        await show.call(
          { id: 'p1' },
          { person, base: '', customer: customer as any, ...(who ? { who } : {}) },
        ),
      )!,
    );
  assert.equal(await seen('ada'), 'Approved by you on Nov 9, 2026.');
  assert.equal(
    await seen('bob', async (p) => (p === 'ada' ? 'ada@example.com' : null)),
    'Approved by ada@example.com on Nov 9, 2026.',
  );
  assert.equal(
    await seen('bob', async () => null),
    'Approved on Nov 9, 2026.',
    'someone the server cannot name is left out',
  );
  assert.equal(
    await seen('bob'),
    'Approved on Nov 9, 2026.',
    'a server with no accounts names no one',
  );
});
