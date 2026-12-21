import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Boost, Design, Experiment, Piece } from '../src/customer.ts';
import { isoWeek, judge, readOn, resolveWeek, weekDays } from '../src/experiments.ts';
import { fromWritten7 as fromWritten } from '../src/frozen.ts';

const design = (change: Partial<Design> = {}): Design => ({
  variable: 'v',
  held: 'h',
  prediction: 'p',
  detects: 'd',
  certainty: 'directional',
  vehicle: 'trial_reels',
  metric: { count: 'goal', per: 'reach' },
  win_bar: { at_least: 3, times: 1.5 },
  tiebreakers: [{ count: 'shares', per: 'reach' }],
  ...change,
});
const experiment = (change: Partial<Experiment> = {}): Experiment => ({
  id: 'EXP-001',
  status: 'running',
  hypothesis: 'h',
  why: 'w',
  options: [],
  supersedes: null,
  offer: 'supper',
  goal: { result: 'joins' },
  design: design(),
  pieces: [],
  result: null,
  next: null,
  abandoned: null,
  history: [{ step: 'started', at: '2026-11-10T09:00:00.000Z', by: 'ada' }],
  created_at: '',
  updated_at: '',
  ...change,
});
const piece = (id: string, change: Partial<Piece> = {}) =>
  ({ id, posts: [], reported: {}, results: null, brief: null, ...change }) as unknown as Piece;
const posted = (id: string, at: string, reported: Piece['reported'] = {}) =>
  piece(id, { posts: [{ platform: 'instagram', at, url: null }], reported } as Partial<Piece>);
const boost = (pieceId: string, end: string, made = true, results?: object) =>
  ({ piece: pieceId, end, made: made ? { ad: 'a1' } : {}, results }) as unknown as Boost;

test('ISO weeks run Monday to Sunday, and this or next resolve from today', () => {
  assert.equal(isoWeek('2026-12-05'), '2026-W49');
  assert.equal(
    isoWeek('2027-01-01'),
    '2026-W53',
    "a Friday before the year's first Thursday belongs to the last week",
  );
  assert.equal(isoWeek('2026-01-01'), '2026-W01');
  assert.deepEqual(weekDays('2026-W49'), { from: '2026-11-30', to: '2026-12-06' });
  assert.equal(resolveWeek('this', '2026-12-05'), '2026-W49');
  assert.equal(resolveWeek('next', '2026-12-05'), '2026-W50');
  assert.equal(resolveWeek('2026-W46', '2026-12-05'), '2026-W46');
  assert.equal(resolveWeek('2026-W54', '2026-12-05'), null);
  assert.equal(resolveWeek('soon', '2026-12-05'), null);
});

test('the read date follows what happened: posts, boost ends, or the start', () => {
  const two = [posted('p1', '2026-11-10'), posted('p2', '2026-11-12')];
  assert.equal(readOn(experiment({ status: 'proposed' }), two, []), null, 'not before it starts');
  assert.equal(
    readOn(experiment(), two, []),
    '2026-11-15',
    'trial Reels: 3 days after the last post',
  );
  assert.equal(
    readOn(experiment({ design: design({ vehicle: 'tracked_link' }) }), two, []),
    '2026-11-19',
    'a tracked link: 7 days',
  );
  assert.equal(
    readOn(experiment(), [two[0]!, piece('p2')], []),
    null,
    'not while a piece is unposted',
  );
  assert.equal(readOn(experiment(), [], []), null, 'not with no pieces');

  const paid = experiment({ design: design({ vehicle: 'paid' }) });
  assert.equal(
    readOn(paid, two, [boost('p1', '2026-11-14T00:00:00Z')]),
    null,
    'not while a piece has no boost',
  );
  assert.equal(
    readOn(paid, two, [
      boost('p1', '2026-11-14T00:00:00Z'),
      boost('p2', '2026-11-20T00:00:00Z', false),
    ]),
    null,
    'a boost not made at Meta does not count',
  );
  assert.equal(
    readOn(paid, two, [boost('p1', '2026-11-14T00:00:00Z'), boost('p2', '2026-11-16T00:00:00Z')]),
    '2026-11-17',
    'the day after the last boost ends',
  );

  assert.equal(
    readOn(experiment({ design: design({ vehicle: 'page_change' }) }), [], []),
    '2026-11-17',
    'a page change: 7 days after it starts',
  );
});

test('the win bar decides the label: a lean or finding when met, a tiebreaker when results are few, too early otherwise', () => {
  const counted = (joins: Record<string, number>) => ({
    goal: { result: 'joins' as const },
    joins: new Map(Object.entries(joins)),
    boosts: [],
  });
  const pieces = [
    posted('p1', '2026-11-10', { reach: 1000, shares: 10 }),
    posted('p2', '2026-11-10', { reach: 1000, shares: 30 }),
  ];

  assert.equal(
    judge(design(), pieces.slice(0, 1), counted({})),
    null,
    'nothing to compare with one piece',
  );
  const met = judge(design(), pieces, counted({ p1: 4, p2: 1 }))!;
  assert.deepEqual([met.label, met.met, met.leader], ['lean', true, 'p1']);
  assert.equal(
    met.why,
    'p1 met the win bar on joins per reach, so it is a lean, since the read is directional.',
  );
  assert.equal(
    judge(design({ certainty: 'finding' }), pieces, counted({ p1: 4, p2: 1 }))!.label,
    'finding',
  );

  const close = judge(design(), pieces, counted({ p1: 4, p2: 3 }))!;
  assert.deepEqual(
    [close.label, close.met],
    ['too_early', false],
    'enough joins, but not 1.5 times ahead',
  );

  const few = judge(design(), pieces, counted({ p1: 1, p2: 0 }))!;
  assert.deepEqual(
    [few.label, few.leader, few.by],
    ['lean', 'p2', { count: 'shares', per: 'reach' }],
    'too few joins, so sends per reach chose',
  );
  assert.deepEqual(
    few.pieces.map((p) => p.tiebreakers),
    [[0.01], [0.03]],
  );

  const unreported = [
    posted('p1', '2026-11-10', { reach: 1000 }),
    posted('p2', '2026-11-10', { reach: 1000 }),
  ];
  const gap = judge(design(), unreported, counted({}))!;
  assert.equal(gap.label, 'too_early');
  assert.deepEqual(gap.missing, ["p1's sends", "p2's sends"]);

  const rate = design({
    metric: { count: 'hook_rate', per: 'piece' },
    win_bar: { at_least: 0, times: 1.2 },
  });
  const hooks = [
    posted('p1', '2026-11-10', { skip_rate: 40 }),
    posted('p2', '2026-11-10', { skip_rate: 0.7 }),
  ];
  const read = judge(rate, hooks, counted({}))!;
  assert.deepEqual(
    [read.label, read.leader, read.pieces.map((p) => p.value)],
    ['lean', 'p1', [0.6, 0.3]],
    'a skip rate as a percent or a share',
  );
});

test('a written design is read into fields, with the defaults where the words say nothing', () => {
  assert.deepEqual(
    fromWritten(
      { metric: 'sends per reach', win_bar: 'clearly better', tiebreakers: ['saves'] },
      'trial_reels',
      null,
    ),
    {
      metric: { count: 'shares', per: 'reach' },
      win_bar: { at_least: 3, times: 1.5 },
      tiebreakers: [{ count: 'saves', per: 'reach' }],
    },
  );
  assert.deepEqual(
    fromWritten(
      { metric: 'something new', win_bar: 'at least 5 and 2x', tiebreakers: [] },
      'paid',
      { result: 'joins' },
    ),
    {
      metric: { count: 'goal', per: 'dollar' },
      win_bar: { at_least: 5, times: 2 },
      tiebreakers: [],
    },
  );
});
