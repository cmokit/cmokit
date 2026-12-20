import assert from 'node:assert/strict';
import { test } from 'node:test';
import { approvePiece, brandSave, postPiece, readyCustomer, startExperiment } from './fixtures.ts';
import { Refusal } from '../src/customer.ts';

const DAY = 86_400_000;
const DESIGN = {
  variable: "the hook: the viewer's tension against the offer",
  held: 'length, music, caption and call to action',
  metric: { count: 'goal', per: 'reach' },
  prediction: '1.5 times the joins per reach of the offer hook',
  vehicle: 'trial_reels',
  detects: 'only a large difference at this reach; a directional read',
  win_bar: { at_least: 3, times: 1.5 },
  tiebreakers: [{ count: 'shares', per: 'reach' }],
  certainty: 'directional',
};

async function withGoal(result = 'joins') {
  const made = await readyCustomer();
  await brandSave(made.customer, 'ada', {
    base_version: 1,
    reason: 'The supper is promoted to build its waitlist',
    offers: [
      {
        id: 'supper',
        name: 'Supper',
        pattern: 'series',
        destination: 'https://supper.example/',
        goal: { result, target: 40, by: '2026-12-15' } as never,
      },
    ],
  });
  return made;
}

/** Plans pieces for an experiment, in week 2026-W46. */
async function plan(
  customer: Awaited<ReturnType<typeof withGoal>>['customer'],
  experiment: string,
  count = 2,
) {
  for (let i = 0; i < count; i += 1) {
    await customer.pieceSave('ada', {
      signal: 'planned',
      week: '2026-W46',
      offer: 'supper',
      format: 'teaser',
      kind: 'reel',
      experiment,
    });
  }
}

test('an offer keeps the goal it is promoted for, and a goal is checked when saved', async () => {
  const { customer } = await withGoal('registrations');
  assert.deepEqual((await customer.brandRead()).context.offers[0]!.goal, {
    result: 'registrations',
    target: 40,
    by: '2026-12-15',
  });
  const offer = (goal: unknown) => [
    { id: 'supper', name: 'Supper', pattern: 'series' as const, goal: goal as never },
  ];
  await assert.rejects(
    customer.brandChange('ada', {
      base_version: 2,
      reason: 'x',
      offers: offer({ result: 'vibes' }),
    }),
    /goal result must be one of joins/,
  );
  await assert.rejects(
    customer.brandChange('ada', {
      base_version: 2,
      reason: 'x',
      offers: offer({ result: 'joins', target: 0 }),
    }),
    /above zero/,
  );
  await assert.rejects(
    customer.brandChange('ada', {
      base_version: 2,
      reason: 'x',
      offers: offer({ result: 'joins', by: 'Friday' }),
    }),
    /YYYY-MM-DD/,
  );
});

test("an experiment's decision record moves from proposal to conclusion, starts only by the person's tap, and is never rewritten after", async () => {
  const { customer, later } = await withGoal();
  await assert.rejects(
    customer.experimentSave('ada', { step: 'proposed', why: 'x' }),
    /hypothesis/,
  );
  const proposed = await customer.experimentSave('ada', {
    step: 'proposed',
    offer: 'supper',
    hypothesis:
      'Because founders reply to the 6am question, we believe opening on their tension will double joins per reach.',
    why: 'Three replies quoted the same tension; it beat a format test because the hook is the biggest lever.',
    options: [{ option: 'Test the caption', reason: 'Too small a change to detect at this reach' }],
  });
  assert.equal(proposed.id, 'EXP-001');
  assert.equal(proposed.status, 'proposed');
  assert.equal(proposed.goal, null, 'the goal is copied when it is designed');

  await assert.rejects(
    customer.experimentSave('ada', { id: 'EXP-001', step: 'started' }),
    /Only the person starts an experiment/,
  );
  await assert.rejects(startExperiment(customer, 'ada', 'EXP-001'), /no design yet/);
  const designWith = (change: object) =>
    customer.experimentSave('ada', {
      id: 'EXP-001',
      step: 'designed',
      design: { ...DESIGN, ...change },
    });
  await assert.rejects(designWith({ vehicle: 'billboard' }), /vehicle must be one of/);
  await assert.rejects(
    designWith({ win_bar: { at_least: 3, times: 1 } }),
    /times must be a number above 1/,
  );
  await assert.rejects(designWith({ win_bar: { at_least: 2.5, times: 1.5 } }), /whole number/);
  await assert.rejects(
    designWith({ metric: 'joins per dollar' }),
    /metric as a count and what it is per/,
  );
  await assert.rejects(
    designWith({ metric: { count: 'vibes', per: 'reach' } }),
    /count must be one of/,
  );
  await assert.rejects(
    designWith({ metric: { count: 'hook_rate', per: 'reach' } }),
    /already a rate/,
  );
  await assert.rejects(
    designWith({ metric: { count: 'shares', per: 'piece' } }),
    /reach or dollar/,
  );
  await assert.rejects(
    designWith({ tiebreakers: [{ count: 'saves' }] }),
    /tiebreaker 1's per must be one of/,
  );
  const designed = await customer.experimentSave('ada', {
    id: 'EXP-001',
    step: 'designed',
    design: DESIGN,
  });
  assert.deepEqual(designed.goal, { result: 'joins', target: 40, by: '2026-12-15' });
  assert.deepEqual(designed.words, {
    metric: 'joins per reach',
    win_bar: "at least 3 joins and 1.5 times the next piece's joins per reach",
    tiebreakers: ['sends per reach'],
    reads: '3 days after its last piece is posted',
  });
  assert.equal(designed.read_on, null, 'not read before it starts');

  await plan(customer, 'EXP-001');
  const shown = await customer.experimentShow('EXP-001');
  assert.deepEqual(shown.waiting, { experiments: ['EXP-001'], briefs: [] });
  await assert.rejects(
    customer.experimentsStart('ada', { ids: ['EXP-001'], seen: '2026-01-01T00:00:00.000Z' }),
    /The plan changed/,
  );
  const started = await customer.experimentsStart('bob', { ids: ['EXP-001'], seen: shown.seen });
  assert.equal(started.experiments[0]!.status, 'running');
  assert.deepEqual(started.waiting, { experiments: [], briefs: [] });
  assert.equal(
    (await startExperiment(customer, 'ada', 'EXP-001')).experiments[0]!.history.filter(
      (h) => h.step === 'started',
    ).length,
    1,
    'starting it again changes nothing',
  );
  await assert.rejects(
    customer.experimentSave('ada', { id: 'EXP-001', step: 'designed', design: DESIGN }),
    /fixed once it starts/,
  );
  await assert.rejects(
    customer.experimentSave('ada', {
      id: 'EXP-001',
      step: 'concluded',
      decision: 'adopt',
      reason: 'x',
    }),
    /Analyze/,
  );
  await assert.rejects(
    customer.experimentSave('ada', { id: 'EXP-001', step: 'analyzed', against_prediction: 'x' }),
    /no read date yet: it is read 3 days after its last piece is posted/,
  );

  await postPiece(customer, 'p1', '2026-11-10');
  await postPiece(customer, 'p2', '2026-11-11');
  assert.equal(
    (await customer.experimentShow('EXP-001')).experiments[0]!.read_on,
    '2026-11-14',
    'three days after the last post',
  );
  await assert.rejects(
    customer.experimentSave('ada', { id: 'EXP-001', step: 'analyzed', against_prediction: 'x' }),
    /read on 2026-11-14, not before/,
  );
  for (const email of ['a', 'b', 'c', 'd'])
    await customer.waitlistJoin(`${email}@example.com`, { source: { utm_content: 'p1' } });
  await customer.waitlistJoin('e@example.com', { source: { utm_content: 'p2' } });
  await customer.pieceSave('ada', { id: 'p1', signal: 'reported', numbers: { reach: 1000 } });
  await customer.pieceSave('ada', { id: 'p2', signal: 'reported', numbers: { reach: 1000 } });
  later(5 * DAY);
  const due = (await customer.experimentShow('EXP-001')).experiments[0]!;
  assert.equal(due.due, true);
  assert.equal(due.read?.label, 'lean');
  assert.equal(due.read?.leader, 'p1');
  await assert.rejects(
    customer.experimentSave('ada', {
      id: 'EXP-001',
      step: 'analyzed',
      against_prediction: 'x',
      label: 'finding',
    }),
    /CMOKit labels it lean/,
  );
  const analyzed = await customer.experimentSave('ada', {
    id: 'EXP-001',
    step: 'analyzed',
    against_prediction: '4 joins against 1 at the same reach',
  });
  assert.deepEqual(analyzed.result, {
    against_prediction: '4 joins against 1 at the same reach',
    label: 'lean',
  });
  const concluded = await customer.experimentSave('bob', {
    id: 'EXP-001',
    step: 'concluded',
    decision: 'refine',
    reason: 'A lean, so test the tension hook again at a bigger reach',
  });
  assert.equal(concluded.status, 'concluded');
  assert.deepEqual(concluded.next, {
    decision: 'refine',
    why: 'A lean, so test the tension hook again at a bigger reach',
  });
  assert.deepEqual(
    concluded.history.map((h) => [h.step, h.by]),
    [
      ['proposed', 'ada'],
      ['designed', 'ada'],
      ['started', 'bob'],
      ['analyzed', 'ada'],
      ['concluded', 'bob'],
    ],
  );

  await assert.rejects(
    customer.experimentSave('ada', {
      id: 'EXP-001',
      step: 'analyzed',
      against_prediction: 'x',
      label: 'finding',
    }),
    /never rewritten/,
  );
  await assert.rejects(
    customer.experimentSave('ada', { id: 'EXP-001', step: 'abandoned', reason: 'x' }),
    /never rewritten/,
  );

  const refined = await customer.experimentSave('ada', {
    step: 'proposed',
    hypothesis: 'h',
    why: 'w',
    supersedes: 'EXP-001',
  });
  assert.equal(refined.id, 'EXP-002');
  assert.equal(refined.supersedes, 'EXP-001');
  await assert.rejects(
    customer.experimentSave('ada', {
      step: 'proposed',
      hypothesis: 'h',
      why: 'w',
      supersedes: 'EXP-009',
    }),
    /no experiment EXP-009/,
  );
  const abandoned = await customer.experimentSave('ada', {
    id: 'EXP-002',
    step: 'abandoned',
    reason: 'The event moved',
  });
  assert.equal(abandoned.abandoned, 'The event moved');
});

test('an experiment for an offer with no goal is not designed until the goal is saved, and one with nothing to sell is not judged by a goal', async () => {
  const { customer } = await readyCustomer();
  await customer.experimentSave('ada', {
    step: 'proposed',
    offer: 'supper',
    hypothesis: 'h',
    why: 'w',
  });
  await assert.rejects(
    customer.experimentSave('ada', { id: 'EXP-001', step: 'designed', design: DESIGN }),
    (error: unknown) =>
      error instanceof Refusal && /Offer supper has no goal yet/.test(error.message),
  );
  await assert.rejects(
    customer.experimentSave('ada', { step: 'proposed', offer: 'nope', hypothesis: 'h', why: 'w' }),
    /No offer nope/,
  );
  const reach = await customer.experimentSave('ada', {
    step: 'proposed',
    hypothesis: 'h',
    why: 'w',
  });
  await assert.rejects(
    customer.experimentSave('ada', { id: reach.id, step: 'designed', design: DESIGN }),
    /counts the goal, but the experiment's offer has no goal/,
  );
  const designed = await customer.experimentSave('ada', {
    id: reach.id,
    step: 'designed',
    design: { ...DESIGN, metric: { count: 'shares', per: 'reach' } },
  });
  assert.equal(designed.goal, null, 'a test with nothing to sell is judged by its metric alone');
  assert.equal(designed.words?.metric, 'sends per reach');
});

test('experiments list by status, offer, variable and metric, with their pieces, and come due on their read date', async () => {
  const { customer, later } = await withGoal();
  await customer.experimentSave('ada', {
    step: 'proposed',
    offer: 'supper',
    hypothesis: 'Tension hook',
    why: 'w',
  });
  await customer.experimentSave('ada', { id: 'EXP-001', step: 'designed', design: DESIGN });
  await customer.experimentSave('ada', { step: 'proposed', hypothesis: 'Format', why: 'w' });
  await customer.experimentSave('ada', {
    id: 'EXP-002',
    step: 'designed',
    design: {
      ...DESIGN,
      variable: 'carousel against Reel',
      metric: { count: 'shares', per: 'reach' },
    },
  });

  const planned = {
    signal: 'planned' as const,
    week: '2026-W46',
    offer: 'supper',
    format: 'teaser',
    kind: 'reel',
    experiment: 'EXP-001',
  };
  await customer.pieceSave('ada', planned);
  await customer.pieceSave('ada', planned);
  const { experiment: _experiment, ...unlinked } = planned;
  await customer.pieceSave('ada', unlinked);
  await assert.rejects(
    customer.pieceSave('ada', { ...planned, experiment: 'EXP-404' }),
    /no experiment EXP-404/,
  );
  assert.deepEqual(
    (await customer.piecesList({ experiment: 'EXP-001' })).map((p) => p.id),
    ['p1', 'p2'],
  );
  await startExperiment(customer, 'ada', 'EXP-001');

  const all = (await customer.experimentsList()).experiments;
  assert.deepEqual(
    all.map((e) => [e.id, e.status, e.pieces, e.due]),
    [
      ['EXP-001', 'running', ['p1', 'p2'], false],
      ['EXP-002', 'proposed', [], false],
    ],
  );
  assert.deepEqual(
    (await customer.experimentsList({ status: 'running' })).experiments.map((e) => e.id),
    ['EXP-001'],
  );
  assert.deepEqual(
    (await customer.experimentsList({ variable: 'HOOK' })).experiments.map((e) => e.id),
    ['EXP-001'],
  );
  assert.deepEqual(
    (await customer.experimentsList({ metric: 'sends' })).experiments.map((e) => e.id),
    ['EXP-002'],
  );
  assert.deepEqual(
    (await customer.experimentsList({ offer: 'supper' })).experiments.map((e) => e.id),
    ['EXP-001'],
  );

  await postPiece(customer, 'p1', '2026-11-10');
  await postPiece(customer, 'p2', '2026-11-10');
  await customer.waitlistJoin('a@example.com', { source: { utm_content: 'p1' } });
  await customer.waitlistJoin('b@example.com', { source: { utm_content: 'p1' } });
  await customer.waitlistJoin('c@example.com', { source: { utm_content: 'p3' } });
  assert.deepEqual(
    (await customer.resultsRead({ from: '2026-11-09', to: '2026-11-15' })).experiments_due,
    [],
    'not before its read date',
  );

  later(7 * DAY);
  assert.equal((await customer.experimentsList({ status: 'running' })).experiments[0]!.due, true);
  const due = (await customer.resultsRead({ from: '2026-11-09', to: '2026-11-15' }))
    .experiments_due;
  assert.deepEqual(
    due.map((e) => [e.id, e.read_on, e.counted_from, e.pieces]),
    [
      [
        'EXP-001',
        '2026-11-13',
        'waitlist',
        [
          { id: 'p1', result: 2 },
          { id: 'p2', result: 0 },
        ],
      ],
    ],
  );
  assert.equal(due[0]!.win_bar, "at least 3 joins and 1.5 times the next piece's joins per reach");
  assert.equal(due[0]!.read?.label, 'too_early');
  assert.equal(due[0]!.read?.why, "Too early: no piece's reach is in yet.");

  await customer.experimentSave('ada', {
    id: 'EXP-001',
    step: 'analyzed',
    against_prediction: '2 joins against 0',
  });
  assert.deepEqual(
    (await customer.resultsRead({ from: '2026-11-09', to: '2026-11-15' })).experiments_due,
    [],
    'analyzed is no longer due',
  );
  await customer.experimentSave('ada', {
    id: 'EXP-001',
    step: 'concluded',
    decision: 'refine',
    reason: 'Too few joins',
  });
  await assert.rejects(customer.pieceSave('ada', planned), /EXP-001 is closed/);
});

test("a goal's result is counted where it is kept: the event platform, or what the person reports", async () => {
  const { customer, later } = await withGoal('conversions');
  await customer.experimentSave('ada', {
    step: 'proposed',
    offer: 'supper',
    hypothesis: 'h',
    why: 'w',
  });
  await customer.experimentSave('ada', {
    id: 'EXP-001',
    step: 'designed',
    design: { ...DESIGN, metric: { count: 'goal', per: 'piece' } },
  });
  await plan(customer, 'EXP-001');
  await startExperiment(customer, 'ada', 'EXP-001');
  await postPiece(customer, 'p1', '2026-11-10');
  await postPiece(customer, 'p2', '2026-11-10');
  await customer.pieceSave('ada', { id: 'p1', signal: 'reported', numbers: { conversions: 5 } });
  later(7 * DAY);
  const due = (await customer.resultsRead({ from: '2026-11-09', to: '2026-11-15' }))
    .experiments_due;
  assert.equal(due[0]!.counted_from, 'reported');
  assert.deepEqual(
    due[0]!.pieces,
    [
      { id: 'p1', result: 5 },
      { id: 'p2', result: null },
    ],
    'null where nothing is reported yet',
  );
});

test('a trial reel is marked as one, and sends per reach comes from the shares and reach reported', async () => {
  const { customer } = await withGoal();
  await customer.pieceSave('ada', {
    signal: 'planned',
    week: '2026-W46',
    offer: 'supper',
    format: 'teaser',
    kind: 'reel',
  });
  await customer.pieceSave('ada', { id: 'p1', signal: 'drafted', brief: { title: 'b' } });
  await approvePiece(customer, 'ada', 'p1');
  const posted = await customer.pieceSave('ada', {
    id: 'p1',
    signal: 'posted',
    posted_at: '2026-11-10',
    trial: true,
  });
  assert.deepEqual(posted.posts[0], {
    platform: 'instagram',
    at: '2026-11-10',
    url: null,
    trial: true,
  });
  await customer.pieceSave('ada', {
    id: 'p1',
    signal: 'reported',
    numbers: { reach: 2000, shares: 30, non_follower_reach: 1700 },
  });
  const [row] = (await customer.resultsRead({ from: '2026-11-09', to: '2026-11-15' })).pieces;
  assert.equal(row!.trial, true);
  assert.equal(row!.sends_per_reach, 0.015);
  assert.equal(row!.reported.non_follower_reach, 1700);
});

test('a piece planned before its experiment links to it later, until the experiment is analyzed', async () => {
  const { customer, later } = await withGoal();
  await customer.pieceSave('ada', {
    signal: 'planned',
    week: '2026-W46',
    offer: 'supper',
    format: 'teaser',
    kind: 'reel',
  });
  await customer.pieceSave('ada', {
    signal: 'planned',
    week: '2026-W46',
    offer: 'supper',
    format: 'teaser',
    kind: 'reel',
  });
  await customer.experimentSave('ada', {
    step: 'proposed',
    offer: 'supper',
    hypothesis: 'h',
    why: 'w',
  });
  await assert.rejects(
    customer.pieceSave('ada', { id: 'p1', signal: 'linked', experiment: 'EXP-009' }),
    /no experiment EXP-009/,
  );
  const linked = await customer.pieceSave('ada', {
    id: 'p1',
    signal: 'linked',
    experiment: 'EXP-001',
  });
  assert.equal(linked.experiment, 'EXP-001');
  assert.deepEqual((await customer.experimentsList()).experiments[0]!.pieces, ['p1']);
  assert.deepEqual(
    (await customer.piecesList({ experiment: 'EXP-001' })).map((p) => p.id),
    ['p1'],
  );

  await customer.experimentSave('ada', { id: 'EXP-001', step: 'designed', design: DESIGN });
  await startExperiment(customer, 'ada', 'EXP-001');
  await customer.pieceSave('ada', { id: 'p2', signal: 'drafted', brief: { title: 'b' } });
  await approvePiece(customer, 'ada', 'p2');
  await customer.pieceSave('ada', { id: 'p2', signal: 'posted', posted_at: '2026-11-10' });
  await customer.pieceSave('ada', { id: 'p2', signal: 'linked', experiment: 'EXP-001' });
  assert.deepEqual(
    (await customer.experimentsList()).experiments[0]!.pieces,
    ['p1', 'p2'],
    'a running experiment still takes a piece posted before it was linked',
  );

  await postPiece(customer, 'p1', '2026-11-10');
  later(4 * DAY);
  await customer.experimentSave('ada', {
    id: 'EXP-001',
    step: 'analyzed',
    against_prediction: '2 joins against 0',
  });
  await customer.pieceSave('ada', {
    signal: 'planned',
    week: '2026-W46',
    offer: 'supper',
    format: 'teaser',
    kind: 'reel',
  });
  await assert.rejects(
    customer.pieceSave('ada', { id: 'p3', signal: 'linked', experiment: 'EXP-001' }),
    /analyzed or closed/,
  );
  await customer.experimentSave('ada', {
    step: 'proposed',
    offer: 'supper',
    hypothesis: 'h2',
    why: 'w2',
  });
  await assert.rejects(
    customer.pieceSave('ada', { id: 'p1', signal: 'linked', experiment: 'EXP-002' }),
    /stays there/,
  );
  assert.ok(
    (await customer.signals('p1')).some((s) => s.kind === 'linked'),
    'the link is kept as a signal',
  );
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
