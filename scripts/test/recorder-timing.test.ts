// How a recorded moment spends its beat's seconds (ADR-0058, e2e/recorder/timing.ts). Every case is
// generated across beat lengths, paces, pan distances and what the card shows, and each expectation is
// worked out from those, never from one recording: the moves add up to the beat exactly, none gets less
// than it needs, a pan moves at its steady speed as far as the beat allows, what is left goes by shares,
// and a beat too short for its moves is a problem, not a clip that runs over.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  boostMoves,
  briefMoves,
  MIN_PAN,
  PAN_SPEED,
  panTime,
  timeline,
  type Move,
  type Pace,
} from '../../e2e/recorder/timing.ts';

const PACES: Pace[] = [0, 400, 1200, 2000].map((settle) => ({ settle, glide: 900 }));
const SECONDS = [1, 2.5, 3, 4, 5, 5.5, 7, 8, 10, 11, 12.25, 20, 30];

/** Every shape of card the two timed moments meet. */
const SHAPES: { name: string; moves: (pace: Pace) => Move<string>[] }[] = [
  { name: 'an approved brief', moves: (pace) => briefMoves({ last: 'beat 6' }, pace) },
  {
    name: 'an approved brief with a short way to pan',
    moves: (pace) => briefMoves({ last: 'beat 6', px: 300 }, pace),
  },
  {
    name: 'an approved brief with a long way to pan',
    moves: (pace) => briefMoves({ last: 'beat 6', px: 2600 }, pace),
  },
  { name: 'an approved brief with no beats to pan to', moves: (pace) => briefMoves({}, pace) },
  {
    name: 'a drafted brief',
    moves: (pace) => briefMoves({ approve: 'Approve', beats: 'Beats' }, pace),
  },
  {
    name: 'a drafted brief with no beats heading',
    moves: (pace) => briefMoves({ approve: 'Approve' }, pace),
  },
  { name: 'a running boost', moves: (pace) => boostMoves('boost', undefined, pace) },
  {
    name: 'a proposed boost',
    moves: (pace) =>
      boostMoves('boost', { tracked: 'Tracked link', approve: 'Approve and run' }, pace),
  },
  {
    name: 'a boost with a change',
    moves: (pace) => boostMoves('boost', { change: 'Approve change' }, pace),
  },
];

/** The least a move takes, worked out from the move and the pace. */
function least(move: Move<string>, pace: Pace): number {
  if (move.kind === 'settle') return pace.settle;
  if (move.kind === 'glide') return pace.glide;
  if (move.kind === 'pan') return MIN_PAN;
  if (move.kind === 'read') return move.min ?? 0;
  return 0;
}

for (const shape of SHAPES) {
  test(`${shape.name}: its moves add up to the beat whenever they fit, and say why when they don't`, () => {
    for (const pace of PACES) {
      const moves = shape.moves(pace);
      const needed = moves.reduce((sum, move) => sum + least(move, pace), 0);
      const shares = moves.reduce((sum, move) => sum + ('share' in move ? move.share : 0), 0);
      for (const seconds of SECONDS) {
        const line = timeline(seconds, moves, pace);
        const at = `${seconds} s at a ${pace.settle} ms pace`;
        if (seconds * 1000 < needed) {
          assert.ok('problem' in line, `${at} should be too short`);
          assert.match(line.problem, new RegExp(`^${seconds} s is too short`), at);
          continue;
        }
        assert.ok('moves' in line, `${at}: ${'problem' in line ? line.problem : ''}`);
        assert.equal(line.ms, seconds * 1000, at);
        assert.equal(
          line.moves.reduce((sum, move) => sum + move.ms, 0),
          seconds * 1000,
          `${at}: the moves add up to the beat`,
        );
        assert.deepEqual(
          line.moves.map(({ ms: _, ...move }) => move),
          moves,
          `${at}: the moves stay in order`,
        );
        // A pan takes the time its distance needs at the pan speed, as far as the beat allows; the reads share the rest.
        let left = seconds * 1000 - needed;
        const panned = moves.map((move) => {
          if (move.kind !== 'pan') return 0;
          const steady = Math.round(((move.px ?? 0) / PAN_SPEED) * 1000);
          const more = Math.min(left, Math.max(0, steady - MIN_PAN));
          left -= more;
          return more;
        });
        for (const [i, move] of line.moves.entries()) {
          assert.ok(Number.isInteger(move.ms), `${at}: whole milliseconds`);
          const extra = panned[i]! + ('share' in move ? (left * move.share) / shares : 0);
          assert.ok(
            Math.abs(move.ms - least(move, pace) - extra) < 1,
            `${at}: ${move.kind} gets the least it needs and its share of the rest`,
          );
        }
      }
    }
  });

  test(`${shape.name}: with no seconds, it lasts the least its moves need`, () => {
    for (const pace of PACES) {
      const moves = shape.moves(pace);
      const line = timeline(undefined, moves, pace);
      assert.ok('moves' in line);
      assert.equal(
        line.ms,
        moves.reduce((sum, move) => sum + least(move, pace), 0),
      );
    }
  });
}

test('an approved brief pans at a steady speed, however long the beat, and holds on the last beat for the rest', () => {
  for (const pace of PACES) {
    for (const px of [0, 300, 800, 1600, 4000]) {
      for (const seconds of SECONDS) {
        const line = timeline(seconds, briefMoves({ last: 'beat 6', px }, pace), pace);
        if ('problem' in line) continue;
        const pan = line.moves.find((move) => move.kind === 'pan')!;
        const read = line.moves.at(-1)!;
        assert.equal(pan.to, 'beat 6');
        assert.equal(read.kind, 'read');
        // The pan's time comes from its distance alone, unless the beat is too short for it.
        const room = seconds * 1000 - pace.settle - pace.settle;
        assert.equal(
          pan.ms,
          Math.min(panTime(px), room),
          `${px} px in ${seconds} s at ${pace.settle} ms`,
        );
        assert.equal(read.ms, seconds * 1000 - pace.settle - pan.ms);
      }
    }
  }
  assert.equal(panTime(undefined), MIN_PAN);
  assert.equal(panTime(-2000), (2000 / PAN_SPEED) * 1000, 'a pan up takes as long as one down');
});

test('a proposed boost reads its tracked link before Approve and run, for three fifths of what is left', () => {
  const pace = PACES[2]!;
  const line = timeline(
    10,
    boostMoves('boost', { tracked: 'Tracked link', approve: 'Approve and run' }, pace),
    pace,
  );
  assert.ok('moves' in line);
  assert.deepEqual(
    line.moves.map((move) => ('to' in move ? `${move.kind} ${move.to}` : move.kind)),
    [
      'settle',
      'glide boost',
      'settle',
      'glide Tracked link',
      'read',
      'glide Approve and run',
      'read',
    ],
  );
  const [first, last] = line.moves.filter((move) => move.kind === 'read');
  assert.ok(Math.abs((first!.ms - pace.settle) * 2 - (last!.ms - pace.settle) * 3) <= 3);
});

test('a beat too short for its moves is a problem that says what they need', () => {
  const pace = PACES[2]!;
  const line = timeline(3, briefMoves({ last: 'beat 6' }, pace), pace);
  assert.deepEqual(line, {
    problem: '3 s is too short for this moment at this pace: its moves need at least 4.4 s',
  });
});

test('a beat longer than moves that share nothing is a problem; a read with no least can take none', () => {
  const pace = PACES[1]!;
  assert.deepEqual(timeline(10, [{ kind: 'settle' }], pace), {
    problem: "10 s is longer than this moment's moves, which share none of it",
  });
  const read = timeline(2, [{ kind: 'read', share: 1 }], pace);
  assert.deepEqual(read, { moves: [{ kind: 'read', share: 1, ms: 2000 }], ms: 2000 });
});
