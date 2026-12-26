// A voiceover joined from takes (ADR-0091): each take cut in the pause nearest its beats' marks, or a
// breath from its first and last word at its edges, matched in loudness, cleaned where its room noise
// would stand out, and the joined voice's silences and beat starts worked out from each take's own.
// Every expectation is worked out from the inputs.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  CROSSFADE,
  cutNear,
  joined,
  LEAD,
  MOST_GAIN,
  NEAR,
  ROOM,
  WORD,
  words,
  type Measure,
  type Span,
} from '../src/pace.ts';

const round = (n: number) => Math.round(n * 1000) / 1000;
const middle = (s: Span) => round((s.from + s.to) / 2);

test('a take is spoken between its silences, in stretches no shorter than a word', () => {
  const silent: Span[] = [
    { from: 0, to: 0.5 },
    { from: 2, to: 2.05 + WORD / 2 },
    // A blip of sound shorter than a word between two silences is no word.
    { from: 2.05 + WORD, to: 3 },
  ];
  assert.deepEqual(words(silent, 5), [
    { from: 0.5, to: 2 },
    { from: 3, to: 5 },
  ]);
  assert.deepEqual(words([], 4), [{ from: 0, to: 4 }], 'no silence: all of it is spoken');
  assert.deepEqual(words([{ from: 0, to: 4 }], 4), [], 'all silence: no word');
});

test('a take is cut in the middle of the pause nearest a mark, within reach, else at the mark', () => {
  const silent: Span[] = [
    { from: 0, to: 0.4 },
    { from: 3, to: 3.6 },
    { from: 6, to: 6.4 },
    { from: 9.5, to: 10 },
  ];
  assert.equal(cutNear(silent, 3.1, 10), (3 + 3.6) / 2);
  assert.equal(cutNear(silent, 5.9, 10), (6 + 6.4) / 2, 'the nearer of two');
  const far = 3.3 + NEAR + 0.5;
  assert.equal(cutNear([{ from: 3, to: 3.6 }], far, 10), far, 'none in reach: the mark');
  assert.equal(cutNear(silent, 0.1, 10), 0.1, "the silence before the first word isn't a pause");
  assert.equal(cutNear(silent, 9.8, 10), 9.8, 'nor the silence after the last');
});

/** A take of beats whose lines are said for `said` seconds each, a pause of `gap` between them, with lead and tail silence. */
function takeOf(
  beats: number,
  said: number,
  gap: number,
  lead: number,
  level: number,
  floor: number,
) {
  const silence: Span[] = [{ from: 0, to: lead }];
  const starts: number[] = [];
  let at = lead;
  for (let i = 0; i < beats; i++) {
    // The line comes to the band a little before it is said.
    starts.push(round(Math.max(0, at - 0.2)));
    at += said;
    silence.push({ from: round(at), to: round(at + gap) });
    at += gap;
  }
  const length = round(at);
  return { measure: { length, silence, loudness: level, floor } satisfies Measure, starts };
}

test("a retaken first beat joins the rest of another take: cut a breath from its words and in the other's pause, matched to it, cleaned", () => {
  // The take that gives most of the voiceover: five beats, loud, in a quiet room.
  const rest = takeOf(5, 3, 0.7, 0.4, -16, -60);
  // The retake of beat 1: quieter by 8 LU, in a room 10 dB noisier.
  const retake = takeOf(1, 3.5, 0.6, 0.5, -24, -50);
  const measures = { 'voice-1.m4a': retake.measure, 'voice-2.m4a': rest.measure };
  // The rest of the first take, from where beat 2 came to the band to its end.
  const join = joined(
    [
      { file: 'voice-1.m4a', starts: retake.starts, end: null, first: true },
      { file: 'voice-2.m4a', starts: rest.starts.slice(1), end: null, first: false },
    ],
    measures,
  );
  const [one, two] = join.parts;
  // Beat 1 starts a breath before its first word and ends a breath after its last.
  assert.equal(one!.from, round(0.5 - LEAD));
  assert.equal(one!.to, round(0.5 + 3.5 + LEAD));
  // The rest starts in the middle of the pause that ends just before beat 2 is said.
  const pause = rest.measure.silence[1]!;
  assert.equal(two!.from, round((pause.from + pause.to) / 2));
  assert.equal(two!.to, round(rest.measure.length - 0.7 + LEAD), 'a breath after its last word');
  // The retake is raised to the rest's loudness; the rest, the reference, is left alone.
  assert.equal(one!.gain, -16 - -24);
  assert.equal(two!.gain, 0);
  // Raised, its room is louder than the rest's by more than ROOM, so it is cleaned at its raised floor.
  assert.ok(-50 + one!.gain > -60 + ROOM);
  assert.deepEqual([one!.clean, two!.clean], [-50 + one!.gain, null]);

  // The joined voice: the first part, then the second overlapping it by the crossfade.
  assert.ok(one?.to != null && two?.to != null, 'both parts end where they are cut');
  const first = one.to - one.from;
  const second = two.to - two.from;
  assert.equal(join.length, round(first + second - CROSSFADE));
  // Beat 1's start moves with its cut; beats 2 to 5 move by where the second part begins.
  const offset = first - CROSSFADE;
  assert.deepEqual(join.starts, [
    round(Math.max(0, retake.starts[0]! - one.from)),
    ...rest.starts.slice(1).map((s) => round(Math.max(offset, s - two.from + offset))),
  ]);
  // The join sits in one silence, from beat 1's last word to beat 2's first.
  const atJoin = join.silence.find((s) => s.from <= offset && s.to >= offset);
  assert.ok(atJoin, 'the join is in a silence');
  assert.equal(atJoin.from, round(0.5 + 3.5 - one.from));
  assert.equal(atJoin.to, round(pause.to - two.from + offset));
});

test('loudness is matched within limits, and a part whose room matches is not cleaned', () => {
  const ref = takeOf(4, 3, 0.7, 0.4, -14, -55);
  const faint = takeOf(1, 3, 0.6, 0.4, -40, -80);
  const join = joined(
    [
      { file: 'a.m4a', starts: faint.starts, end: null, first: true },
      { file: 'b.m4a', starts: ref.starts.slice(1), end: null, first: false },
    ],
    { 'a.m4a': faint.measure, 'b.m4a': ref.measure },
  );
  assert.equal(join.parts[0]!.gain, MOST_GAIN, 'raised no more than the most');
  assert.equal(join.parts[0]!.clean, -80 + MOST_GAIN > -55 + ROOM ? -80 + MOST_GAIN : null);
  const loud = takeOf(1, 3, 0.6, 0.4, 0, -40);
  assert.equal(
    joined(
      [
        { file: 'a.m4a', starts: loud.starts, end: null, first: true },
        { file: 'b.m4a', starts: ref.starts.slice(1), end: null, first: false },
      ],
      { 'a.m4a': loud.measure, 'b.m4a': ref.measure },
    ).parts[0]!.gain,
    -MOST_GAIN,
    'lowered no more than the most',
  );
});

test('a part in the middle of a take is cut at the pauses nearest its first mark and the mark after it', () => {
  const take = takeOf(5, 3, 0.7, 0.4, -16, -60);
  const join = joined(
    [{ file: 'a.m4a', starts: take.starts.slice(1, 3), end: take.starts[3]!, first: false }],
    { 'a.m4a': take.measure },
  );
  assert.equal(join.parts[0]!.from, middle(take.measure.silence[1]!));
  assert.equal(join.parts[0]!.to, middle(take.measure.silence[3]!));
});

test('a take the renderer could not measure plays whole, and the beats keep their planned seconds', () => {
  const join = joined(
    [
      { file: 'a.m4a', starts: [0], end: null, first: true },
      { file: 'b.m4a', starts: [4], end: null, first: false },
    ],
    {},
  );
  assert.deepEqual(join.parts, [
    { file: 'a.m4a', from: 0, to: null, gain: 0, clean: null },
    { file: 'b.m4a', from: 0, to: null, gain: 0, clean: null },
  ]);
  assert.deepEqual([join.length, join.silence, join.starts], [null, [], []]);
});

test('words and cuts hold at their limits, whatever order the silences come in', () => {
  // Speech exactly a word long counts; silences given out of order are read in order.
  const silent: Span[] = [
    { from: 2, to: 3 },
    { from: 0, to: 0.5 },
  ];
  assert.deepEqual(words(silent, 3 + WORD), [
    { from: 0.5, to: 2 },
    { from: 3, to: 3 + WORD },
  ]);
  assert.deepEqual(words([{ from: WORD, to: 1 }], 1), [{ from: 0, to: WORD }]);
  // A pause exactly NEAR from the mark is in reach; of two in reach, the nearer, whichever is listed first.
  assert.equal(cutNear([{ from: 6.25, to: 6.75 }], 5, 10), 6.5);
  assert.equal(
    cutNear(
      [
        { from: 4.5, to: 4.9 },
        { from: 3, to: 3.6 },
      ],
      3.1,
      10,
    ),
    3.3,
  );
});

test('the part kept longest sets the level and room, and a part is matched or cleaned only where both are measured', () => {
  // Beat 1 is said for longer than beats 4 and 5 of the other take, though those come later in theirs.
  const long = takeOf(1, 6, 0.6, 0.4, -20, -60);
  const late = takeOf(5, 1, 0.7, 0.4, -14, -70);
  const runs = [
    { file: 'a.m4a', starts: long.starts, end: null, first: true },
    { file: 'b.m4a', starts: late.starts.slice(3), end: null, first: false },
  ];
  const join = joined(runs, { 'a.m4a': long.measure, 'b.m4a': late.measure });
  const [a, b] = join.parts;
  assert.ok(a!.to! - a!.from > b!.to! - b!.from, 'a is kept longer');
  assert.deepEqual([a!.gain, b!.gain], [0, -20 - -14]);
  // The joined voice's silences each lie inside it, in order, none overlapping.
  for (const [i, s] of join.silence.entries()) {
    assert.ok(s.from >= 0 && s.to > s.from && s.to <= join.length!, JSON.stringify(s));
    const next = join.silence[i + 1];
    if (next) assert.ok(next.from > s.to, JSON.stringify([s, next]));
  }

  const clean = (ref: Partial<Measure>, part: Partial<Measure>) =>
    joined(runs, {
      'a.m4a': { ...long.measure, ...ref },
      'b.m4a': { ...late.measure, ...part },
    }).parts[1]!;
  // Either loudness unknown: left as it is.
  assert.equal(clean({ loudness: null }, {}).gain, 0);
  assert.equal(clean({}, { loudness: null }).gain, 0);
  // Either floor unknown, or the room exactly ROOM louder: not cleaned.
  assert.equal(clean({ floor: null }, { floor: -10 }).clean, null);
  assert.equal(clean({}, { floor: null }).clean, null);
  assert.equal(clean({ loudness: -20 }, { loudness: -20, floor: -60 + ROOM }).clean, null);
  // A very loud room is cleaned at the most the cleaning takes.
  assert.equal(clean({ loudness: -20 }, { loudness: -20, floor: -5 }).clean, -20);

  // A take that is silence throughout is kept whole from its start to its end.
  const hush = { length: 2, silence: [{ from: 0, to: 2 }], loudness: null, floor: null };
  const quiet = joined([{ file: 'q.m4a', starts: [0], end: null, first: true }], { 'q.m4a': hush });
  assert.deepEqual([quiet.parts[0]!.from, quiet.parts[0]!.to], [0, 2]);
});
