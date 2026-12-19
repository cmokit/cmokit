import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  about,
  action,
  approveArguments,
  approveLine,
  changeChat,
  facts,
  heading,
  pieceLine,
  plainPieces,
  planOf,
  readLine,
  readOf,
  startArguments,
  started,
  state,
} from '../apps/plan/view.ts';
import { brandSave, readyCustomer } from './fixtures.ts';

const DESIGN = {
  variable: 'the hook',
  held: 'length and music',
  metric: { count: 'goal', per: 'reach' },
  prediction: '1.5 times the joins per reach',
  vehicle: 'trial_reels',
  detects: 'a large difference',
  win_bar: { at_least: 3, times: 1.5 },
  tiebreakers: [{ count: 'shares', per: 'reach' }],
  certainty: 'directional',
};

async function planned() {
  const made = await readyCustomer();
  const { customer } = made;
  await brandSave(customer, 'ada', {
    base_version: 1,
    reason: 'A goal',
    offers: [
      {
        id: 'supper',
        name: 'Supper',
        pattern: 'series',
        destination: 'https://supper.example/',
        goal: { result: 'joins' } as never,
      },
    ],
  });
  await customer.experimentSave('ada', {
    step: 'proposed',
    offer: 'supper',
    hypothesis: 'Tension beats the offer',
    why: 'w',
  });
  await customer.experimentSave('ada', { id: 'EXP-001', step: 'designed', design: DESIGN });
  const piece = { signal: 'planned' as const, offer: 'supper', format: 'teaser', kind: 'reel' };
  await customer.pieceSave('ada', { ...piece, experiment: 'EXP-001' });
  await customer.pieceSave('ada', { ...piece, experiment: 'EXP-001' });
  await customer.pieceSave('ada', { ...piece, kind: 'carousel', week: 'this' });
  return made;
}

test("a piece is planned for next week unless a week is given, and the week's plan shows its pieces and experiments", async () => {
  const { customer } = await planned();
  assert.deepEqual(
    (await customer.piecesList()).map((p) => [p.id, p.week]),
    [
      ['p1', '2026-W47'],
      ['p2', '2026-W47'],
      ['p3', '2026-W46'],
    ],
  );
  assert.deepEqual(
    (await customer.piecesList({ week: 'next' })).map((p) => p.id),
    ['p1', 'p2'],
  );
  await assert.rejects(customer.planShow('someday'), /this, next, or an ISO week/);

  const plan = planOf(await customer.planShow('next'))!;
  assert.ok(plan);
  assert.equal(planOf({ experiments: [] }), undefined, 'anything else is not shown');
  assert.deepEqual(plan.week, { id: '2026-W47', from: '2026-11-16', to: '2026-11-22' });
  assert.equal(heading(plan), 'Plan for Nov 16 to Nov 22');
  assert.equal(about(plan), '2 pieces, 1 experiment, week 47');
  assert.deepEqual(plan.waiting, { experiments: ['EXP-001'], briefs: [] });
  assert.deepEqual(action(plan), { label: 'Approve the week', busy: 'Approving…' });
  assert.deepEqual(approveArguments(plan), { week: '2026-W47', seen: plan.seen });
  assert.equal(
    approveLine(plan),
    'Approve the week starts EXP-001. 2 pieces have no brief yet, to approve once drafted.',
  );
  assert.equal(plan.pieces[0]!.brief, null, 'no brief before it is drafted');
  assert.deepEqual(plainPieces(plan), []);
  assert.equal(pieceLine(plan.pieces[0]!), 'Reel p1 · Reel for Supper · planned');

  const [experiment] = plan.experiments;
  assert.deepEqual(state(experiment!), { text: 'To start', variant: 'quiet' });
  assert.equal(readLine(experiment!), '3 days after its last piece is posted');
  assert.deepEqual(facts(experiment!), [
    { label: 'Changes', value: 'the hook' },
    { label: 'Holds', value: 'length and music' },
    { label: 'Judged by', value: 'joins per reach' },
    { label: 'Predicts', value: '1.5 times the joins per reach' },
    {
      label: 'Wins with',
      value: "at least 3 joins and 1.5 times the next piece's joins per reach",
    },
    { label: 'Then by', value: 'sends per reach' },
    { label: 'Read', value: '3 days after its last piece is posted' },
    { label: 'Can detect', value: 'a large difference' },
    { label: 'Certainty', value: 'Directional: a win is a lean' },
  ]);
  assert.equal(changeChat(plan), 'change the plan for week 2026-W47');

  const thisWeek = planOf(await customer.planShow('this'))!;
  assert.deepEqual(
    [thisWeek.experiments.length, plainPieces(thisWeek).map((p) => p.id), action(thisWeek)],
    [0, ['p3'], null],
    'nothing to start',
  );
});

test('Start starts the one experiment its plan card showed, as the person who tapped it', async () => {
  const { customer } = await planned();
  const shown = await customer.experimentShow('EXP-001');
  await customer.pieceSave('ada', {
    id: 'p1',
    signal: 'drafted',
    brief: { title: 'The quiet table' },
  });
  await assert.rejects(
    customer.experimentsStart('ada', startArguments(shown)),
    /The plan changed after this card showed it/,
  );

  const one = planOf(await customer.experimentShow('EXP-001'))!;
  assert.equal(one.week, null);
  assert.equal(heading(one), 'Experiment EXP-001');
  assert.equal(about(one), '2 pieces');
  assert.deepEqual(
    one.waiting,
    { experiments: ['EXP-001'], briefs: [] },
    'Start approves no brief',
  );
  assert.deepEqual(startArguments(one), { ids: ['EXP-001'], seen: one.seen });
  assert.deepEqual(action(one), { label: 'Start', busy: 'Starting…' });
  assert.equal(approveLine(one), null);
  assert.equal(one.pieces[0]!.brief, null, "one experiment's card shows no briefs");
  assert.equal(changeChat(one), 'change experiment EXP-001');

  const after = planOf(await customer.experimentsStart('bob', startArguments(one)))!;
  assert.deepEqual(state(after.experiments[0]!), { text: 'Running', variant: 'accent' });
  assert.equal(action(after), null, 'nothing left to start');
  assert.equal(started(after), 'Started by bob on Nov 9, 2026.');
  assert.equal(
    (await customer.pieceShow('p1')).piece.status,
    'drafted',
    'its brief still waits for its own approval',
  );
});

test('Approve the week starts the experiments and approves the briefs the plan card showed, together, as the person who tapped it', async () => {
  const { customer } = await planned();
  await customer.pieceSave('ada', {
    id: 'p1',
    signal: 'drafted',
    brief: { title: 'The quiet table', seconds: 15 },
    handoff: { hooks: [{ text: 'Nobody checked their phone' }] },
  });
  await customer.pieceSave('ada', {
    id: 'p2',
    signal: 'drafted',
    brief: { title: 'Bring a friend' },
  });
  const plan = await customer.planShow('next');
  assert.deepEqual(plan.waiting, { experiments: ['EXP-001'], briefs: ['p1', 'p2'] });
  assert.equal(
    approveLine(plan),
    'Approve the week starts EXP-001 and approves all 2 briefs shown.',
  );
  const brief = plan.pieces[0]!.brief!;
  assert.equal(brief.brief.title, 'The quiet table');
  assert.equal(
    brief.handoff?.hooks[0]?.text,
    'Nobody checked their phone',
    'the card shows each brief as the brief card does',
  );
  assert.equal(pieceLine(plan.pieces[0]!), 'The quiet table · Reel for Supper · drafted');

  await customer.pieceSave('ada', {
    id: 'p2',
    signal: 'drafted',
    brief: { title: 'Bring two friends' },
  });
  await assert.rejects(
    customer.planApprove('ada', approveArguments(plan)),
    /The plan changed after this card showed it/,
  );
  assert.equal(
    (await customer.experimentShow('EXP-001')).experiments[0]!.status,
    'proposed',
    'nothing is started when it is refused',
  );
  assert.equal(
    (await customer.pieceShow('p1')).piece.status,
    'drafted',
    'nothing is approved when it is refused',
  );

  const fresh = await customer.planShow('next');
  const after = planOf(await customer.planApprove('bob', approveArguments(fresh)))!;
  assert.deepEqual(state(after.experiments[0]!), { text: 'Running', variant: 'accent' });
  assert.deepEqual(
    after.pieces.map((p) => [p.id, p.status, p.brief?.approved?.by]),
    [
      ['p1', 'approved', 'bob'],
      ['p2', 'approved', 'bob'],
    ],
  );
  assert.equal(
    (await customer.pieceShow('p2')).brief.title,
    'Bring two friends',
    'the brief approved is the one shown',
  );
  assert.deepEqual(after.waiting, { experiments: [], briefs: [] });
  assert.equal(action(after), null, 'nothing left to approve');
  assert.equal(started(after), 'Approved by bob on Nov 9, 2026.');
  const again = await customer.planApprove('bob', approveArguments(fresh));
  assert.deepEqual(again.waiting, { experiments: [], briefs: [] }, 'a second tap records nothing');

  const thisWeek = await customer.planShow('this');
  await customer.pieceSave('ada', {
    id: 'p3',
    signal: 'drafted',
    brief: { title: 'The table, set' },
  });
  const briefsOnly = await customer.planShow('this');
  assert.deepEqual(
    [thisWeek.waiting, briefsOnly.waiting],
    [
      { experiments: [], briefs: [] },
      { experiments: [], briefs: ['p3'] },
    ],
  );
  assert.equal(approveLine(briefsOnly), 'Approve the week approves the brief shown.');
});

test('a read shows its label once, ahead of why', () => {
  const read = (label: 'too_early' | 'lean', why: string) =>
    readOf({
      read: { label, why, leader: null, met: false, by: null, missing: [], pieces: [] },
    } as never);
  assert.equal(
    read('too_early', "Too early: no piece's spend is in yet.")?.why,
    "No piece's spend is in yet.",
  );
  assert.equal(
    read('lean', 'Every piece has fewer than 3 joins.')?.why,
    'Every piece has fewer than 3 joins.',
  );
});
