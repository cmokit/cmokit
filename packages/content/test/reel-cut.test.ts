// How a Reel CMOKit makes is cut (ADR-0060, CNT-34): the brief's choice, tight unless it says natural; the
// brief card's section and change form drawing the shots each cut gives the beats; the person's pick on
// the card waiting for their Approve; and the video made the way the brief says.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  CUT_TEXT,
  cutNote,
  cutOf,
  cutSummary,
  draftOf,
  editOf,
  timeline,
} from '../apps/brief/view.ts';
import { MOST_SHOT } from '../src/pace.ts';
import { ffmpegArgs, renderJobs, type Renderer } from '../src/render.ts';
import { TOOLS } from '../src/tools.ts';
import { approvePiece, mediaStore, readyCustomer } from './fixtures.ts';

const renderer: Renderer = {
  async probe() {
    return { lengths: {}, silence: '' };
  },
  async render() {
    return new Response('').body!;
  },
};

// Five timed beats of 4, 5, 6, 6 and 5 seconds: 26 seconds in all.
const LENGTHS = [4, 5, 6, 6, 5];
const timed = () => {
  let at = 0;
  return LENGTHS.map((seconds, i) => {
    const beat = {
      beat: i + 1,
      from: at,
      to: at + seconds,
      text: `Beat ${i + 1} words`,
      line: `Said over beat ${i + 1}`,
    };
    at += seconds;
    return beat;
  });
};

/** A drafted Reel with timed beats, on a server that renders it (so CMOKit makes it), or one that does not. */
async function drafted({ renders = true, brief = {} as Record<string, unknown> } = {}) {
  const made = await readyCustomer({}, renders ? { renderer, media: mediaStore().store } : {});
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
    signal: 'drafted',
    brief: { title: 'The quiet table', seconds: 26, beats: timed(), ...brief } as never,
    handoff: { hooks: [{ text: 'Founders, breathe' }], caption: 'Join us Thursday.' } as never,
  });
  return made;
}

test('tight gives each beat a new shot every 2 to 3 seconds; natural gives each beat one shot', async () => {
  const { customer } = await drafted();
  const shown = await customer.pieceShow('p1');
  assert.equal(shown.piece.maker, 'cmokit');
  assert.equal(cutOf(shown), 'tight', 'a brief that says nothing is tight');

  // Tight: a beat gets as many shots as it takes to keep each at most MOST_SHOT seconds long.
  const tight = timeline(shown, 'tight')!;
  assert.deepEqual(
    tight.map((b) => b.seconds),
    LENGTHS,
  );
  assert.deepEqual(
    tight.map((b) => b.shots),
    LENGTHS.map((s) => Math.ceil(s / MOST_SHOT)),
  );
  assert.ok(
    tight.every((b) => b.seconds / b.shots <= MOST_SHOT && b.seconds / b.shots >= MOST_SHOT / 2),
    'every shot 2 to 3 seconds or so',
  );
  const shots = LENGTHS.reduce((sum, s) => sum + Math.ceil(s / MOST_SHOT), 0);
  const seconds = LENGTHS.reduce((sum, s) => sum + s, 0);
  assert.equal(
    cutSummary(tight, 'tight'),
    `${LENGTHS.length} beats, ${shots} shots, ${seconds} seconds`,
  );
  assert.equal(cutNote(tight, 'tight'), `${shots} shots, ${seconds} seconds`);

  // Natural: one shot a beat, and how much longer it runs is the voice's to say.
  const natural = timeline(shown, 'natural')!;
  assert.deepEqual(
    natural.map((b) => b.shots),
    LENGTHS.map(() => 1),
  );
  assert.equal(
    cutSummary(natural, 'natural'),
    `${LENGTHS.length} beats, ${LENGTHS.length} shots, longer by your pauses`,
  );

  assert.equal(CUT_TEXT.tight.line, 'Long pauses cut, a new shot every 2 to 3 seconds');
  assert.equal(CUT_TEXT.natural.line, 'Your pauses kept, one shot a beat');
});

test('a one-beat Reel says beat, shot and second in the singular', () => {
  const one = [{ beat: 1, seconds: 1, shots: 1 }];
  assert.equal(cutSummary(one, 'tight'), '1 beat, 1 shot, 1 second');
  assert.equal(cutSummary(one, 'natural'), '1 beat, 1 shot, longer by your pauses');
});

test('only a Reel CMOKit makes, with timed beats, shows how it is cut', async () => {
  const edits = await (await drafted({ renders: false })).customer.pieceShow('p1');
  assert.equal(edits.piece.maker, 'edits');
  assert.equal(timeline(edits, 'tight'), null, 'the person cuts it in Edits');
  const untimed = await (
    await drafted({ brief: { beats: [{ beat: 1, text: 'No time yet' }] } })
  ).customer.pieceShow('p1');
  assert.equal(timeline(untimed, 'tight'), null, 'no timed beat, nothing to draw');
});

test('the person picks the cut on the card, and it waits for their Approve as a change', async () => {
  const { customer } = await drafted();
  await approvePiece(customer, 'ada', 'p1');
  let shown = await customer.pieceShow('p1');

  // The change form starts on the brief's cut, and sends only a cut the person changed.
  const draft = draftOf(shown);
  assert.equal(draft.cut, 'tight');
  assert.equal(editOf(shown, draft), null);
  assert.deepEqual(editOf(shown, { ...draft, cut: 'natural' }), { cut: 'natural' });

  shown = await customer.pieceEdit('ada', 'p1', shown.piece.updated_at, { cut: 'natural' });
  assert.equal(shown.brief.cut, 'natural');
  assert.deepEqual(shown.changes, [
    {
      id: 'cut',
      beat: null,
      label: 'How this Reel is cut',
      part: 'How this Reel is cut',
      before: CUT_TEXT.tight.name,
      after: CUT_TEXT.natural.name,
      with: [],
    },
  ]);

  // Picking the cut it already has changes nothing.
  const same = await customer.pieceEdit('ada', 'p1', shown.piece.updated_at, { cut: 'natural' });
  assert.equal(same.piece.updated_at, shown.piece.updated_at);

  shown = await customer.pieceApprove('ada', 'p1', shown.piece.updated_at);
  assert.equal(shown.piece.status, 'approved');
  assert.deepEqual(shown.changes, []);

  // Claude reworking the brief without saying how it is cut keeps the person's pick, and the approval stands.
  await customer.pieceSave('ada', {
    id: 'p1',
    signal: 'edited',
    brief: { title: 'The quiet table', seconds: 26, beats: timed() } as never,
  });
  shown = await customer.pieceShow('p1');
  assert.equal(shown.brief.cut, 'natural');
  assert.deepEqual(shown.changes, []);
});

test('a cut that is not tight or natural, or one for a piece that is not a Reel, is refused', async () => {
  const { customer } = await drafted();
  const shown = await customer.pieceShow('p1');
  await assert.rejects(
    customer.pieceEdit('ada', 'p1', shown.piece.updated_at, { cut: 'snappy' as never }),
    /cut must be one of tight, natural/,
  );
  await assert.rejects(
    customer.pieceSave('ada', {
      id: 'p1',
      signal: 'edited',
      brief: { title: 'The quiet table', cut: 'snappy' } as never,
    }),
    /cut must be one of tight, natural/,
  );

  await customer.pieceSave('ada', {
    signal: 'planned',
    week: '2026-W46',
    offer: 'supper',
    format: 'teaser',
    kind: 'carousel',
    destination: 'https://supper.example/',
  });
  await customer.pieceSave('ada', {
    id: 'p2',
    signal: 'drafted',
    brief: { title: 'Slides', beats: [{ beat: 1, text: 'One' }] } as never,
  });
  const carousel = await customer.pieceShow('p2');
  await assert.rejects(
    customer.pieceEdit('ada', 'p2', carousel.piece.updated_at, { cut: 'natural' }),
    /only a Reel has cuts/,
  );
});

test('piece_save and piece_edit take the cut, as tight or natural', () => {
  const save = TOOLS.find((t) => t.name === 'piece_save')!;
  const edit = TOOLS.find((t) => t.name === 'piece_edit')!;
  const briefCut = (
    save.inputSchema as { properties: { brief: { properties: { cut: { enum: string[] } } } } }
  ).properties.brief.properties.cut;
  assert.deepEqual(briefCut.enum, ['tight', 'natural']);
  assert.deepEqual(
    (edit.inputSchema as { properties: { cut: { enum: string[] } } }).properties.cut.enum,
    ['tight', 'natural'],
  );
});

test('the video is made the way the brief says it is cut', () => {
  const card = (beat: number, from: number, to: number) => ({
    beat,
    seconds: { from, to },
    need: null,
    text: `Card ${beat}`,
    line: null,
    options: [{ media: `Card ${beat}`, source: 'card', state: 'picked' }],
  });
  const piece = (cut?: string) =>
    ({
      id: 'p1',
      kind: 'reel',
      handoff: null,
      voice: null,
      beats: [card(1, 0, 5), card(2, 5, 11)],
      brief: { title: 'Cards', seconds: 11, ...(cut ? { cut } : {}) },
    }) as never;
  for (const [given, cut] of [
    [undefined, 'tight'],
    ['tight', 'tight'],
    ['natural', 'natural'],
  ] as const) {
    const jobs = renderJobs(piece(given));
    assert.ok(Array.isArray(jobs));
    assert.equal(jobs[0]!.plan.cut, cut, `a brief saying ${given ?? 'nothing'} is made ${cut}`);
    assert.deepEqual(jobs[0]!.args, ffmpegArgs(jobs[0]!.plan.beats, null, cut));
  }
});
