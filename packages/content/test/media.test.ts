import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readyCustomer } from './fixtures.ts';

async function planned() {
  const made = await readyCustomer();
  await made.customer.pieceSave('ada', {
    signal: 'planned',
    week: '2026-W46',
    offer: 'supper',
    format: 'teaser',
    kind: 'reel',
    destination: 'https://supper.example/',
  });
  return made;
}

const option = (media: string, extra: Record<string, unknown> = {}) => ({
  media,
  source: 'stock',
  state: 'option',
  ...extra,
});

test('a piece keeps every option for each beat, which were watched, the pick and the drops, each with why', async () => {
  const { customer } = await planned();
  assert.deepEqual((await customer.piecesList())[0]!.beats, [], 'a new piece has no beats');
  await customer.pieceSave('ada', {
    id: 'p1',
    signal: 'media',
    beats: [
      { beat: 2, need: 'hands at a laptop', options: [option('https://stock.example/laptop')] },
      {
        beat: 1,
        need: 'a half-full room',
        options: [option('https://stock.example/room'), option('film it', { source: 'film' })],
      },
    ],
  });
  const saved = await customer.pieceSave('ada', {
    id: 'p1',
    signal: 'media',
    beats: [
      {
        beat: 1,
        need: 'a half-full room',
        options: [
          option('https://stock.example/room', {
            watched: true,
            state: 'dropped',
            why: 'Too staged',
          }),
          option('film it', {
            source: 'film',
            state: 'picked',
            why: 'Real chairs from the last event',
          }),
        ],
      },
    ],
  });
  assert.deepEqual(
    saved.beats.map((b) => b.beat),
    [1, 2],
    'beats are in order, and beat 2 is kept when only beat 1 is saved',
  );
  assert.deepEqual(saved.beats[0]!.options, [
    {
      media: 'https://stock.example/room',
      source: 'stock',
      watched: true,
      state: 'dropped',
      why: 'Too staged',
    },
    {
      media: 'film it',
      source: 'film',
      watched: false,
      state: 'picked',
      why: 'Real chairs from the last event',
    },
  ]);
  assert.equal(saved.beats[1]!.options[0]!.media, 'https://stock.example/laptop');
  const signals = (await customer.signals('p1')).filter((s) => s.kind === 'media');
  assert.equal(signals.length, 2, 'every media save is kept as a signal, with who and when');
  assert.equal(signals[1]!.person, 'ada');
});

test("a beat's media is checked: one pick at most, a why on every pick and drop, each beat once", async () => {
  const { customer } = await planned();
  const save = (beats: unknown) =>
    customer.pieceSave('ada', { id: 'p1', signal: 'media', beats: beats as never });
  await assert.rejects(save([]), /Give the beats/);
  await assert.rejects(save([{ beat: 0, options: [] }]), /counting from 1/);
  await assert.rejects(
    save([
      { beat: 1, options: [] },
      { beat: 1, options: [] },
    ]),
    /given twice/,
  );
  await assert.rejects(
    save([
      {
        beat: 1,
        options: [
          option('a', { state: 'picked', why: 'x' }),
          option('b', { state: 'picked', why: 'y' }),
        ],
      },
    ]),
    /more than one pick/,
  );
  await assert.rejects(
    save([{ beat: 1, options: [option('a', { state: 'dropped' })] }]),
    /Say why a was dropped/,
  );
  await assert.rejects(
    save([{ beat: 1, options: [option('a', { source: 'tiktok' })] }]),
    /source must be one of/,
  );
  await assert.rejects(save([{ beat: 1, options: [{ source: 'own', state: 'option' }] }]), /media/);
  const ok = await save([{ beat: 1, options: [] }]);
  assert.deepEqual(ok.beats, [
    { beat: 1, need: null, text: null, line: null, seconds: null, options: [] },
  ]);
});

test('a carousel, Story or photo post keeps its slides, frames or images as beats', async () => {
  const { customer } = await readyCustomer();
  await customer.pieceSave('ada', {
    signal: 'planned',
    week: '2026-W46',
    offer: 'supper',
    format: 'teaser',
    kind: 'carousel',
    destination: 'https://supper.example/',
  });
  const saved = await customer.pieceSave('ada', {
    id: 'p1',
    signal: 'media',
    beats: [
      {
        beat: 1,
        need: 'cover',
        options: [
          option('Text card', { source: 'card', state: 'picked', why: 'The question works alone' }),
        ],
      },
    ],
  });
  assert.equal(saved.beats[0]!.options[0]!.source, 'card');
});
