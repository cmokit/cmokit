import assert from 'node:assert/strict';
import { test } from 'node:test';
import { about, action, changeMessage, facts, heading, pieceLine, plainPieces, planOf, readLine, startArguments, started, state } from '../apps/plan/view.ts';
import { brandSave, readyCustomer } from './fixtures.ts';

const DESIGN = {
  variable: 'the hook', held: 'length and music', metric: { count: 'goal', per: 'reach' }, prediction: '1.5 times the joins per reach',
  vehicle: 'trial_reels', detects: 'a large difference', win_bar: { at_least: 3, times: 1.5 }, tiebreakers: [{ count: 'shares', per: 'reach' }], certainty: 'directional',
};

async function planned() {
  const made = await readyCustomer();
  const { customer } = made;
  await brandSave(customer, 'ada', {
    base_version: 1, reason: 'A goal', offers: [{ id: 'table', name: 'Table', pattern: 'series', destination: 'https://table.example/', goal: { result: 'joins' } as never }],
  });
  await customer.experimentSave('ada', { step: 'proposed', offer: 'table', hypothesis: 'Tension beats the offer', why: 'w' });
  await customer.experimentSave('ada', { id: 'EXP-001', step: 'designed', design: DESIGN });
  const piece = { signal: 'planned' as const, offer: 'table', format: 'teaser', kind: 'reel' };
  await customer.pieceSave('ada', { ...piece, experiment: 'EXP-001' });
  await customer.pieceSave('ada', { ...piece, experiment: 'EXP-001' });
  await customer.pieceSave('ada', { ...piece, kind: 'carousel', week: 'this' });
  return made;
}

test('a piece is planned for next week unless a week is given, and the week\'s plan shows its pieces and experiments', async () => {
  const { customer } = await planned();
  assert.deepEqual((await customer.piecesList()).map((p) => [p.id, p.week]), [['p1', '2026-W47'], ['p2', '2026-W47'], ['p3', '2026-W46']]);
  assert.deepEqual((await customer.piecesList({ week: 'next' })).map((p) => p.id), ['p1', 'p2']);
  await assert.rejects(customer.planShow('someday'), /this, next, or an ISO week/);

  const plan = planOf(await customer.planShow('next'))!;
  assert.ok(plan);
  assert.equal(planOf({ experiments: [] }), undefined, 'anything else is not shown');
  assert.deepEqual(plan.week, { id: '2026-W47', from: '2026-11-16', to: '2026-11-22' });
  assert.equal(heading(plan), 'Plan for Nov 16 to Nov 22');
  assert.equal(about(plan), '2 pieces, 1 experiment, week 47');
  assert.deepEqual(plan.waiting, ['EXP-001']);
  assert.deepEqual(action(plan), { label: 'Approve', busy: 'Approving…' });
  assert.deepEqual(startArguments(plan), { ids: ['EXP-001'], seen: plan.seen, week: '2026-W47' });
  assert.deepEqual(plainPieces(plan), []);
  assert.equal(pieceLine(plan.pieces[0]!), 'Reel p1 · Reel for Table · planned');

  const [experiment] = plan.experiments;
  assert.deepEqual(state(experiment!), { text: 'To start', variant: 'quiet' });
  assert.equal(readLine(experiment!), '3 days after its last piece is posted');
  assert.deepEqual(facts(experiment!), [
    { label: 'Changes', value: 'the hook' },
    { label: 'Holds', value: 'length and music' },
    { label: 'Judged by', value: 'joins per reach' },
    { label: 'Predicts', value: '1.5 times the joins per reach' },
    { label: 'Wins with', value: 'at least 3 joins and 1.5 times the next piece\'s joins per reach' },
    { label: 'Then by', value: 'sends per reach' },
    { label: 'Read', value: '3 days after its last piece is posted' },
    { label: 'Can detect', value: 'a large difference' },
    { label: 'Certainty', value: 'Directional: a win is a lean' },
  ]);
  assert.equal(changeMessage(plan, ' one Reel only '), 'Change the plan for week 2026-W47: one Reel only');

  const thisWeek = planOf(await customer.planShow('this'))!;
  assert.deepEqual([thisWeek.experiments.length, plainPieces(thisWeek).map((p) => p.id), action(thisWeek)], [0, ['p3'], null], 'nothing to start');
});

test('Approve starts the experiments the plan card showed, and only those, as the person who tapped it', async () => {
  const { customer } = await planned();
  const plan = await customer.planShow('next');
  await assert.rejects(customer.experimentsStart('ada', { ids: ['EXP-001'], seen: plan.seen, week: 'this' }), /only the experiments the card shows/);
  await customer.pieceSave('ada', { id: 'p1', signal: 'drafted', brief: { title: 'The quiet table' } });
  await assert.rejects(customer.experimentsStart('ada', { ...startArguments(plan) }), /The plan changed after this card showed it/);

  const fresh = await customer.planShow('next');
  const after = planOf(await customer.experimentsStart('bob', startArguments(fresh)))!;
  assert.deepEqual(state(after.experiments[0]!), { text: 'Running', variant: 'accent' });
  assert.equal(action(after), null, 'nothing left to start');
  assert.equal(started(after), 'Started by bob on Nov 9, 2026.');
  assert.equal(pieceLine(after.pieces[0]!), 'The quiet table · Reel for Table · drafted');

  const one = planOf(await customer.experimentShow('EXP-001'))!;
  assert.equal(one.week, null);
  assert.equal(heading(one), 'Experiment EXP-001');
  assert.equal(about(one), '2 pieces');
  assert.equal(changeMessage(one, 'x'), 'Change experiment EXP-001: x');
});
