import assert from 'node:assert/strict';
import { test } from 'node:test';
import { counts, next, rest, statusOf } from '../apps/status/view.ts';
import type { Boost, Experiment, ExperimentShown, Piece } from '../src/customer.ts';
import {
  experimentSection,
  pieceLines,
  pieceTitle,
  setupSection,
  workStatus,
} from '../src/status.ts';
import { approvePiece, readyCustomer } from './fixtures.ts';

const HANDOFF = {
  hooks: [{ text: 'Your notes are a mess' }],
  caption: 'One place for every idea.',
  story: 'Join the waitlist',
  music: { search: 'calm' },
};
const plan = {
  signal: 'planned' as const,
  week: '2026-W46',
  offer: 'supper',
  format: 'teaser',
  kind: 'reel',
  destination: 'https://supper.example/',
};

/** A brand with one piece at each stage: planned, drafted, approved with no card values, and approved with them. */
async function piecesAtEachStage() {
  const made = await readyCustomer();
  const { customer } = made;
  const planned = await customer.pieceSave('ada', plan);
  const drafted = await customer.pieceSave('ada', plan);
  await customer.pieceSave('ada', {
    id: drafted.id,
    signal: 'drafted',
    brief: { title: 'Drafted one' },
  });
  const bare = await customer.pieceSave('ada', plan);
  await customer.pieceSave('ada', {
    id: bare.id,
    signal: 'drafted',
    brief: { title: 'No values' },
  });
  await approvePiece(customer, 'ada', bare.id);
  const ready = await customer.pieceSave('ada', plan);
  await customer.pieceSave('ada', {
    id: ready.id,
    signal: 'drafted',
    brief: { title: 'Show the mess' },
    handoff: HANDOFF as never,
  });
  await approvePiece(customer, 'ada', ready.id);
  const ids = { planned: planned.id, drafted: drafted.id, bare: bare.id, ready: ready.id };
  return { ...made, ids };
}

const byId = async (customer: Awaited<ReturnType<typeof readyCustomer>>['customer'], id: string) =>
  (await customer.piecesList()).find((p) => p.id === id)!;

test('each piece says what is done and what is left, with the button that starts the next step', async () => {
  const { customer, ids } = await piecesAtEachStage();
  const lines = async (id: string) => pieceLines(await byId(customer, id), [], false);

  const planned = await lines(ids.planned);
  assert.deepEqual(planned.done, []);
  assert.equal(planned.left[0]!.what, 'Write the brief');
  assert.equal(planned.left[0]!.action, undefined, 'writing a brief needs Claude, so no button');
  assert.match(planned.left[0]!.chat!, /^write the brief for ".+"$/);

  const drafted = await lines(ids.drafted);
  assert.equal(drafted.left[0]!.what, 'Approve the brief');
  assert.equal(drafted.left[0]!.detail, 'Drafted one', "a piece is named by its brief's title");
  assert.deepEqual(
    drafted.left[0]!.action!.show,
    { name: 'piece_show', arguments: { id: ids.drafted } },
    'Open brief opens the brief card in place',
  );

  const bare = await lines(ids.bare);
  assert.deepEqual(
    bare.done.map((l) => l.what),
    ['No values: approved'],
  );
  assert.deepEqual(
    bare.left.map((l) => [l.what, l.detail, l.chat]),
    [['Finish the video plan', 'No values', 'finish the video plan for "No values"']],
    'no make card without its values',
  );

  const ready = await lines(ids.ready);
  const make = ready.left[0]!;
  assert.equal(make.action!.label, 'Make it');
  assert.equal(make.detail, 'Show the mess');
  assert.ok(
    make.steps!.length > 1 && make.steps!.every((s) => !s.done),
    'each make step in a row, none done',
  );
  assert.equal(
    make.what,
    'Post it',
    'the line names the step to do now: this piece has no clips to get',
  );
  assert.deepEqual(
    make.action!.show,
    { name: 'piece_make', arguments: { id: ids.ready } },
    'Make it opens the make card in place',
  );

  await customer.pieceStep('ada', ids.ready, 'music');
  const begun = await lines(ids.ready);
  assert.equal(begun.left[0]!.action!.label, 'Carry on');
  assert.ok(
    !begun.left[0]!.steps!.some((s) => s.label === 'Music'),
    'a step that can be skipped is left out of the row',
  );

  await customer.pieceStep('ada', ids.ready, 'post');
  const posted = await lines(ids.ready);
  assert.ok(posted.done.some((l) => /^Show the mess: posted /.test(l.what)));
  assert.deepEqual(
    posted.left.map((l) => l.what),
    ['Share Show the mess to your Story'],
    'once posted, only the Story step is left',
  );
});

test('a promoted piece is boosted once posted, and a boost waiting, running or failed says so', async () => {
  const { customer, ids } = await piecesAtEachStage();
  await customer.pieceStep('ada', ids.ready, 'post');
  const piece = await byId(customer, ids.ready);
  const boost = (status: Boost['status'], extra: Partial<Boost> = {}) =>
    ({
      piece: piece.id,
      status,
      budget: { amount: 10, per: 'day' },
      ad_account: { currency: 'USD' },
      end: '2026-12-10T00:00:00Z',
      ...extra,
    }) as Boost;

  assert.deepEqual(
    pieceLines(piece, [], true).left.map((l) => l.action?.label ?? l.chat),
    ['Open', 'Boost'],
  );
  assert.ok(
    !pieceLines(piece, [], false).left.some((l) => l.what.startsWith('Boost')),
    'not promoted, no boost asked for',
  );

  const waiting = pieceLines(piece, [boost('proposed')], true).left.at(-1)!;
  assert.equal(waiting.action!.label, 'Open boost');
  assert.equal(waiting.detail, '10 USD a day');
  assert.ok(
    pieceLines(piece, [boost('running')], true).done.some(
      (l) => l.what.endsWith('boost running') && l.detail === '10 USD a day, until Dec 10',
    ),
  );
  const failed = pieceLines(
    piece,
    [boost('failed', { failure: 'Meta refused the ad' })],
    true,
  ).left.at(-1)!;
  assert.equal(failed.detail, 'Meta refused the ad');
  assert.deepEqual(
    failed.action,
    { label: 'Look', show: { name: 'boost_results', arguments: { piece: piece.id } } },
    'Look opens the boost card, which says why',
  );
});

test('an experiment is started when proposed and read when its read is due', () => {
  const experiment = (status: Experiment['status'], read_on?: string, due = false) =>
    ({
      id: 'EXP-001',
      status,
      hypothesis: 'Tension hook',
      design: read_on ? { vehicle: 'trial_reels' } : null,
      result: null,
      read_on: read_on ?? null,
      due,
      words: null,
      read: null,
    }) as unknown as ExperimentShown;

  const proposed = experimentSection(experiment('proposed'), [], [], '2026-12-04');
  assert.equal(proposed.title, 'EXP-001: Tension hook');
  assert.deepEqual(
    proposed.left.map((l) => l.action!.show),
    [{ name: 'experiment_show', arguments: { id: 'EXP-001' } }],
  );

  const early = experimentSection(experiment('running', '2026-12-10'), [], [], '2026-12-04');
  assert.equal(early.about, 'Read on Dec 10');
  assert.deepEqual(early.left, []);

  const due = experimentSection(experiment('running', '2026-12-01', true), [], [], '2026-12-04');
  assert.equal(due.about, 'Read due since Dec 1');
  assert.deepEqual(
    due.left.map((l) => [l.action, l.chat]),
    [[undefined, "read EXP-001's results"]],
  );
});

test('the Meta setup a boost needs is done or left, and the spend limit waits for the first boost', () => {
  assert.equal(setupSection(null), null, 'no boost in view, no setup section');
  const failed = setupSection({ error: 'Meta is not connected.' })!;
  assert.deepEqual(
    failed.left.map((l) => [l.detail, l.action]),
    [['Meta is not connected.', { label: 'Check again', refresh: true }]],
  );

  const section = setupSection({
    pieces: [
      { piece: 'ad account', ready: true, detail: 'CMOKit ads, in USD.' },
      {
        piece: 'connection',
        ready: false,
        detail: 'Meta is not connected.',
        link: 'https://app.cmokit.example/connect/meta',
      },
      { piece: 'page', ready: false, detail: 'No Page is linked to the Instagram account.' },
      { piece: 'spend limit', ready: false, detail: 'The ad account has no spend limit.' },
    ],
  })!;
  assert.deepEqual(
    section.done.map((l) => l.what),
    ['Ad account'],
  );
  assert.deepEqual(
    section.left.map((l) => [l.action, l.chat]),
    [
      [{ label: 'Set up', open: 'https://app.cmokit.example/connect/meta' }, undefined],
      [undefined, 'help you fix the Meta page'],
      [undefined, undefined],
    ],
    'the spend limit is set on the boost card, so it has no button of its own',
  );
});

test('the status puts each experiment first, then the other pieces in flight', async () => {
  const { customer, ids } = await piecesAtEachStage();
  await customer.experimentSave('ada', { step: 'proposed', hypothesis: 'Tension hook', why: 'w' });
  const tested = await customer.pieceSave('ada', { ...plan, experiment: 'EXP-001' });

  const status = await customer.workStatus();
  assert.deepEqual(
    status.sections.map((s) => s.title),
    ['EXP-001: Tension hook', 'Other pieces in progress'],
  );
  const [experiment, others] = status.sections;
  assert.deepEqual(
    experiment!.left.map((l) => l.action?.label ?? l.chat),
    ['Open plan', `write the brief for "${pieceTitle(tested)}"`],
  );
  assert.equal(status.experiment, undefined, 'none named, none kept');
  assert.equal(others!.left.length, 4, 'the four pieces outside it');
  assert.ok(
    !status.sections.some((s) => s.title === 'Meta setup for boosts'),
    'nothing promoted, Meta is not read',
  );

  const named = await customer.workStatus({ experiment: 'EXP-001' });
  assert.deepEqual(
    named.sections.map((s) => s.title),
    ['EXP-001: Tension hook'],
    'one experiment named, only it',
  );
  assert.equal(named.experiment, 'EXP-001', 'Check again reads the same experiment');
  assert.equal(pieceTitle(await byId(customer, ids.ready)), 'Show the mess');

  const read = statusOf(JSON.parse(JSON.stringify(status)))!;
  assert.deepEqual(counts(read), { done: 2, left: 6 });
  assert.equal(
    next(read)!.line.what,
    'Start EXP-001',
    'the first thing left with a button is next',
  );
  assert.equal(
    rest(read, next(read)!.line).length,
    5,
    'the rest is everything else left, in order',
  );
  assert.equal(statusOf({ piece: {} }), undefined);
});

test('a section with nothing left still counts what is done, and nothing in flight has no next', () => {
  const status = workStatus({
    experiments: [],
    pieces: [] as Piece[],
    boosts: [],
    setup: null,
    today: '2026-12-04',
    now: '2026-12-04T12:00:00Z',
    named: false,
  });
  assert.deepEqual(status, { sections: [], checked_at: '2026-12-04T12:00:00Z' });
  assert.equal(next(status), undefined);
});
