import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readyCustomer } from './fixtures.ts';
import { Refusal } from '../src/customer.ts';

const DAY = 86_400_000;
const DESIGN = {
  variable: 'the hook: the viewer\'s tension against the offer',
  held: 'length, music, caption and call to action',
  metric: 'waitlist joins per dollar',
  prediction: '1.5 times the joins per dollar of the offer hook',
  vehicle: 'paid',
  read_on: '2026-11-16',
  detects: 'only a large difference at $140; a directional read',
  win_bar: 'at least 3 joins and 1.5 times the next piece per dollar',
  tiebreakers: ['hook rate', 'completion rate', 'link taps per dollar'],
  certainty: 'directional',
};

async function withGoal(result = 'joins') {
  const made = await readyCustomer();
  await made.customer.brandChange('ada', {
    approved: true, base_version: 1, reason: 'The table is promoted to build its waitlist',
    offers: [{ id: 'table', name: 'Table', pattern: 'series', destination: 'https://table.example/', goal: { result, target: 40, by: '2026-12-15' } as never }],
  });
  return made;
}

test('an offer keeps the goal it is promoted for, and a goal is checked when saved', async () => {
  const { customer } = await withGoal('registrations');
  assert.deepEqual((await customer.brandRead()).context.offers[0].goal, { result: 'registrations', target: 40, by: '2026-12-15' });
  const offer = (goal: unknown) => [{ id: 'table', name: 'Table', pattern: 'series' as const, goal: goal as never }];
  await assert.rejects(customer.brandChange('ada', { approved: true, base_version: 2, reason: 'x', offers: offer({ result: 'vibes' }) }), /goal result must be one of joins/);
  await assert.rejects(customer.brandChange('ada', { approved: true, base_version: 2, reason: 'x', offers: offer({ result: 'joins', target: 0 }) }), /above zero/);
  await assert.rejects(customer.brandChange('ada', { approved: true, base_version: 2, reason: 'x', offers: offer({ result: 'joins', by: 'Friday' }) }), /YYYY-MM-DD/);
});

test('an experiment\'s decision record moves from proposal to conclusion and is never rewritten after', async () => {
  const { customer } = await withGoal();
  await assert.rejects(customer.experimentSave('ada', { step: 'proposed', why: 'x' }), /hypothesis/);
  const proposed = await customer.experimentSave('ada', {
    step: 'proposed', offer: 'table',
    hypothesis: 'Because founders reply to the 6am question, we believe opening on their tension will double joins per dollar by Nov 16.',
    why: 'Three replies quoted the same tension; it beat a format test because the hook is the biggest lever.',
    options: [{ option: 'Test the caption', reason: 'Too small a change to detect at this budget' }],
  });
  assert.equal(proposed.id, 'EXP-001');
  assert.equal(proposed.status, 'proposed');
  assert.equal(proposed.goal, null, 'the goal is copied when it is designed');

  await assert.rejects(customer.experimentSave('ada', { id: 'EXP-001', step: 'started' }), /design before it starts/);
  await assert.rejects(customer.experimentSave('ada', { id: 'EXP-001', step: 'designed', design: { ...DESIGN, vehicle: 'billboard' } }), /vehicle must be one of/);
  await assert.rejects(customer.experimentSave('ada', { id: 'EXP-001', step: 'designed', design: { ...DESIGN, win_bar: ' ' } }), /win_bar/);
  const designed = await customer.experimentSave('ada', { id: 'EXP-001', step: 'designed', design: DESIGN });
  assert.deepEqual(designed.goal, { result: 'joins', target: 40, by: '2026-12-15' });
  assert.equal(designed.design?.certainty, 'directional');

  await customer.experimentSave('ada', { id: 'EXP-001', step: 'started' });
  await assert.rejects(customer.experimentSave('ada', { id: 'EXP-001', step: 'designed', design: DESIGN }), /fixed once it starts/);
  await assert.rejects(customer.experimentSave('ada', { id: 'EXP-001', step: 'concluded', decision: 'adopt', reason: 'x' }), /Analyze/);
  await customer.experimentSave('ada', { id: 'EXP-001', step: 'analyzed', against_prediction: '4 joins against 1, 2.1 times per dollar', label: 'lean' });
  const concluded = await customer.experimentSave('bob', { id: 'EXP-001', step: 'concluded', decision: 'refine', reason: 'A lean, so test the tension hook again at a bigger budget' });
  assert.equal(concluded.status, 'concluded');
  assert.deepEqual(concluded.next, { decision: 'refine', why: 'A lean, so test the tension hook again at a bigger budget' });
  assert.deepEqual(concluded.history.map((h) => [h.step, h.by]), [['proposed', 'ada'], ['designed', 'ada'], ['started', 'ada'], ['analyzed', 'ada'], ['concluded', 'bob']]);

  await assert.rejects(customer.experimentSave('ada', { id: 'EXP-001', step: 'analyzed', against_prediction: 'x', label: 'finding' }), /never rewritten/);
  await assert.rejects(customer.experimentSave('ada', { id: 'EXP-001', step: 'abandoned', reason: 'x' }), /never rewritten/);

  const refined = await customer.experimentSave('ada', { step: 'proposed', hypothesis: 'h', why: 'w', supersedes: 'EXP-001' });
  assert.equal(refined.id, 'EXP-002');
  assert.equal(refined.supersedes, 'EXP-001');
  await assert.rejects(customer.experimentSave('ada', { step: 'proposed', hypothesis: 'h', why: 'w', supersedes: 'EXP-009' }), /no experiment EXP-009/);
  const abandoned = await customer.experimentSave('ada', { id: 'EXP-002', step: 'abandoned', reason: 'The event moved' });
  assert.equal(abandoned.abandoned, 'The event moved');
});

test('an experiment for an offer with no goal is not designed until the goal is saved', async () => {
  const { customer } = await readyCustomer();
  await customer.experimentSave('ada', { step: 'proposed', offer: 'table', hypothesis: 'h', why: 'w' });
  await assert.rejects(customer.experimentSave('ada', { id: 'EXP-001', step: 'designed', design: DESIGN }), (error: unknown) =>
    error instanceof Refusal && /Offer table has no goal yet/.test(error.message));
  await assert.rejects(customer.experimentSave('ada', { step: 'proposed', offer: 'nope', hypothesis: 'h', why: 'w' }), /No offer nope/);
  const reach = await customer.experimentSave('ada', { step: 'proposed', hypothesis: 'h', why: 'w' });
  assert.equal((await customer.experimentSave('ada', { id: reach.id, step: 'designed', design: { ...DESIGN, vehicle: 'trial_reels' } })).goal, null,
    'a test with nothing to sell is judged by its metric alone');
});

test('experiments list by status, offer, variable and metric, with their pieces, and come due on their read date', async () => {
  const { customer, later } = await withGoal();
  await customer.experimentSave('ada', { step: 'proposed', offer: 'table', hypothesis: 'Tension hook', why: 'w' });
  await customer.experimentSave('ada', { id: 'EXP-001', step: 'designed', design: DESIGN });
  await customer.experimentSave('ada', { id: 'EXP-001', step: 'started' });
  await customer.experimentSave('ada', { step: 'proposed', hypothesis: 'Format', why: 'w' });
  await customer.experimentSave('ada', { id: 'EXP-002', step: 'designed', design: { ...DESIGN, variable: 'carousel against Reel', metric: 'sends per reach', read_on: '2026-12-30' } });

  const plan = { signal: 'planned' as const, week: '2026-W46', offer: 'table', format: 'teaser', kind: 'reel', experiment: 'EXP-001' };
  await customer.pieceSave('ada', plan);
  await customer.pieceSave('ada', plan);
  await customer.pieceSave('ada', { ...plan, experiment: undefined });
  await assert.rejects(customer.pieceSave('ada', { ...plan, experiment: 'EXP-404' }), /no experiment EXP-404/);
  assert.deepEqual((await customer.piecesList({ experiment: 'EXP-001' })).map((p) => p.id), ['p1', 'p2']);

  const all = (await customer.experimentsList()).experiments;
  assert.deepEqual(all.map((e) => [e.id, e.status, e.pieces, e.due]), [['EXP-001', 'running', ['p1', 'p2'], false], ['EXP-002', 'proposed', [], false]]);
  assert.deepEqual((await customer.experimentsList({ status: 'running' })).experiments.map((e) => e.id), ['EXP-001']);
  assert.deepEqual((await customer.experimentsList({ variable: 'HOOK' })).experiments.map((e) => e.id), ['EXP-001']);
  assert.deepEqual((await customer.experimentsList({ metric: 'sends' })).experiments.map((e) => e.id), ['EXP-002']);
  assert.deepEqual((await customer.experimentsList({ offer: 'table' })).experiments.map((e) => e.id), ['EXP-001']);

  await customer.waitlistJoin('a@example.com', { source: { utm_content: 'p1' } });
  await customer.waitlistJoin('b@example.com', { source: { utm_content: 'p1' } });
  await customer.waitlistJoin('c@example.com', { source: { utm_content: 'p3' } });
  assert.deepEqual((await customer.resultsRead({ from: '2026-11-09', to: '2026-11-15' })).experiments_due, [], 'not before its read date');

  later(7 * DAY);
  assert.equal((await customer.experimentsList({ status: 'running' })).experiments[0].due, true);
  const due = (await customer.resultsRead({ from: '2026-11-09', to: '2026-11-15' })).experiments_due;
  assert.deepEqual(due.map((e) => [e.id, e.counted_from, e.pieces]), [['EXP-001', 'waitlist', [{ id: 'p1', result: 2 }, { id: 'p2', result: 0 }]]]);
  assert.equal(due[0].win_bar, DESIGN.win_bar);

  await customer.experimentSave('ada', { id: 'EXP-001', step: 'analyzed', against_prediction: '2 joins against 0', label: 'too_early' });
  assert.deepEqual((await customer.resultsRead({ from: '2026-11-09', to: '2026-11-15' })).experiments_due, [], 'analyzed is no longer due');
  await customer.experimentSave('ada', { id: 'EXP-001', step: 'concluded', decision: 'refine', reason: 'Too few joins' });
  await assert.rejects(customer.pieceSave('ada', plan), /EXP-001 is closed/);
});

test('a goal\'s result is counted where it is kept: the event platform, or what the person reports', async () => {
  const { customer, later } = await withGoal('conversions');
  await customer.experimentSave('ada', { step: 'proposed', offer: 'table', hypothesis: 'h', why: 'w' });
  await customer.experimentSave('ada', { id: 'EXP-001', step: 'designed', design: DESIGN });
  await customer.experimentSave('ada', { id: 'EXP-001', step: 'started' });
  await customer.pieceSave('ada', { signal: 'planned', week: '2026-W46', offer: 'table', format: 'teaser', kind: 'reel', experiment: 'EXP-001' });
  await customer.pieceSave('ada', { signal: 'planned', week: '2026-W46', offer: 'table', format: 'teaser', kind: 'reel', experiment: 'EXP-001' });
  await customer.pieceSave('ada', { id: 'p1', signal: 'reported', numbers: { conversions: 5 } });
  later(7 * DAY);
  const due = (await customer.resultsRead({ from: '2026-11-09', to: '2026-11-15' })).experiments_due;
  assert.equal(due[0].counted_from, 'reported');
  assert.deepEqual(due[0].pieces, [{ id: 'p1', result: 5 }, { id: 'p2', result: null }], 'null where nothing is reported yet');
});

test('a trial reel is marked as one, and sends per reach comes from the shares and reach reported', async () => {
  const { customer } = await withGoal();
  await customer.pieceSave('ada', { signal: 'planned', week: '2026-W46', offer: 'table', format: 'teaser', kind: 'reel' });
  await customer.pieceSave('ada', { id: 'p1', signal: 'drafted', brief: 'b' });
  await customer.pieceSave('ada', { id: 'p1', signal: 'approved' });
  const posted = await customer.pieceSave('ada', { id: 'p1', signal: 'posted', posted_at: '2026-11-10', trial: true });
  assert.deepEqual(posted.posts[0], { platform: 'instagram', at: '2026-11-10', url: null, trial: true });
  await customer.pieceSave('ada', { id: 'p1', signal: 'reported', numbers: { reach: 2000, shares: 30, non_follower_reach: 1700 } });
  const [row] = (await customer.resultsRead({ from: '2026-11-09', to: '2026-11-15' })).pieces;
  assert.equal(row.trial, true);
  assert.equal(row.sends_per_reach, 0.015);
  assert.equal(row.reported.non_follower_reach, 1700);
});

test('a piece planned before its experiment links to it later, until the experiment is analyzed', async () => {
  const { customer } = await withGoal();
  await customer.pieceSave('ada', { signal: 'planned', week: '2026-W46', offer: 'table', format: 'teaser', kind: 'reel' });
  await customer.pieceSave('ada', { signal: 'planned', week: '2026-W46', offer: 'table', format: 'teaser', kind: 'reel' });
  await customer.experimentSave('ada', { step: 'proposed', offer: 'table', hypothesis: 'h', why: 'w' });
  await assert.rejects(customer.pieceSave('ada', { id: 'p1', signal: 'linked', experiment: 'EXP-009' }), /no experiment EXP-009/);
  const linked = await customer.pieceSave('ada', { id: 'p1', signal: 'linked', experiment: 'EXP-001' });
  assert.equal(linked.experiment, 'EXP-001');
  assert.deepEqual((await customer.experimentsList()).experiments[0].pieces, ['p1']);
  assert.deepEqual((await customer.piecesList({ experiment: 'EXP-001' })).map((p) => p.id), ['p1']);

  await customer.experimentSave('ada', { id: 'EXP-001', step: 'designed', design: DESIGN });
  await customer.experimentSave('ada', { id: 'EXP-001', step: 'started' });
  await customer.pieceSave('ada', { id: 'p2', signal: 'drafted', brief: 'b' });
  await customer.pieceSave('ada', { id: 'p2', signal: 'approved' });
  await customer.pieceSave('ada', { id: 'p2', signal: 'posted' });
  await customer.pieceSave('ada', { id: 'p2', signal: 'linked', experiment: 'EXP-001' });
  assert.deepEqual((await customer.experimentsList()).experiments[0].pieces, ['p1', 'p2'], 'a running experiment still takes a piece posted before it was linked');

  await customer.experimentSave('ada', { id: 'EXP-001', step: 'analyzed', against_prediction: '2 joins against 0', label: 'too_early' });
  await customer.pieceSave('ada', { signal: 'planned', week: '2026-W46', offer: 'table', format: 'teaser', kind: 'reel' });
  await assert.rejects(customer.pieceSave('ada', { id: 'p3', signal: 'linked', experiment: 'EXP-001' }), /analyzed or closed/);
  await customer.experimentSave('ada', { step: 'proposed', offer: 'table', hypothesis: 'h2', why: 'w2' });
  await assert.rejects(customer.pieceSave('ada', { id: 'p1', signal: 'linked', experiment: 'EXP-002' }), /stays there/);
  assert.equal((await customer.signals('p1')).at(-1)?.kind, 'linked', 'the link is kept as a signal');
});

test('experiments are exported and erased with the rest', async () => {
  const { customer, sql } = await withGoal();
  await customer.experimentSave('ada', { step: 'proposed', hypothesis: 'Tension hook', why: 'w' });
  const exported = await customer.exportAll();
  assert.equal(JSON.parse(exported.json).experiments[0].id, 'EXP-001');
  assert.match(exported.markdown, /# Experiments\n\n- EXP-001 \(proposed\): Tension hook/);
  await customer.erase();
  assert.deepEqual(sql.all('SELECT * FROM experiments'), []);
});
