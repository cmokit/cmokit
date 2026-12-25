// A Reel's voiceover put together beat by beat from takes (ADR-0091): which take gives each beat, which
// beats are to record, which another Reel of the experiment can give, and how a render plays them.
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  fresher,
  giverOf,
  heard,
  kept,
  newest,
  parts,
  readAs,
  shared,
  shares,
  wholeOf,
  type Source,
  type Spoken,
  type Take,
  type Voice,
} from '../src/voice.ts';

const LINES = ['Your notes are a mess.', 'One place for all of it.', 'Find anything in a tap.'];
const spoken = (lines = LINES): Spoken[] => lines.map((line, i) => ({ beat: i + 1, line }));

/** A take of the beats named, read on the teleprompter, each beat's line coming to the band every 4 seconds. */
const take = (link: string, at: string, beats: number[], lines = LINES): Take => ({
  link,
  by: 'ada',
  at,
  beats,
  starts: beats.map((_, i) => i * 4),
  lines: beats.map((b) => lines[b - 1]!),
});

/** A take as one kept with no script. */
const noScript = ({ script: _, ...rest }: Take): Take => rest;
/** A take as one kept with no starts. */
const unmarkedOf = ({ starts: _, ...rest }: Take): Take => rest;

const whole = (link: string, at: string, script = LINES.join(' ')): Take => ({
  link,
  by: 'ada',
  at,
  beats: [],
  script,
});

test('the newest take of a beat gives it, and a newer take of the whole script gives every beat unmarked', () => {
  const first = take('https://media.example/a.m4a', '2026-12-01T00:00:00Z', [1, 2, 3]);
  const retake = take('https://media.example/b.m4a', '2026-12-02T00:00:00Z', [2]);
  const voice: Voice = { takes: [first, retake] };
  assert.equal(giverOf(voice, 1)!.take, first);
  assert.deepEqual(giverOf(voice, 2), { take: retake, at: 0 });
  assert.equal(giverOf(voice, 4), null, 'no take gives a beat it never read');
  assert.equal(giverOf(null, 1), null);

  const again = whole('https://media.example/c.m4a', '2026-12-03T00:00:00Z');
  const after: Voice = { takes: [first, retake, again] };
  assert.equal(giverOf(after, 2), null, 'the whole script read since gives beat 2, unmarked');
  assert.equal(wholeOf(after), again);
  assert.equal(wholeOf(voice), null);
  assert.equal(newest(after), again);
  assert.equal(newest(null), null);
});

test('a beat is heard as its line now reads: by the line its take read, else the script, else as said', () => {
  const t = take('https://media.example/a.m4a', '2026-12-01T00:00:00Z', [1, 2, 3]);
  assert.equal(readAs(t, 1, `  ${LINES[1]} `), true, 'spacing aside');
  assert.equal(readAs(t, 1, 'Something else.'), false);
  const w = whole('https://media.example/w.m4a', '2026-12-01T00:00:00Z');
  assert.equal(readAs(w, null, LINES[2]!), true, 'a whole take reads what its script says');
  assert.equal(readAs(w, null, 'Not in it.'), false);
  assert.equal(readAs(noScript(w), null, 'Anything'), null, 'no script: not known');

  const changed = spoken([LINES[0]!, 'A new promise.', LINES[2]!]);
  const voice: Voice = { takes: [t] };
  assert.deepEqual(
    changed.map((b) => heard(voice, b)),
    [true, false, true],
    'only the changed line is not heard',
  );
  assert.equal(heard(null, changed[0]!), false, 'nothing recorded hears nothing');
  assert.equal(heard(null, { beat: 4, line: '   ' }), true, 'a blank line asks for nothing');
  assert.equal(
    heard({ takes: [noScript(w)] }, changed[1]!),
    true,
    'a recording that kept no script counts as saying it',
  );
});

/** A second Reel of the experiment, H1, recorded whole on the teleprompter. */
const h1 = (at = '2026-12-01T00:00:00Z'): Source => ({
  id: 'h1',
  title: 'Notes, hook one',
  beats: spoken(),
  voice: { takes: [take('https://media.example/h1.m4a', at, [1, 2, 3])] },
});

test("another Reel's recording gives the beats whose line it read word for word, where it read them", () => {
  // This Reel's first line differs; the other two are the same words.
  const mine = spoken(['A different hook.', LINES[1]!, LINES[2]!]);
  const given = shares(null, mine, [h1()]);
  const source = h1().voice!.takes[0]!;
  assert.deepEqual(
    given.map((g) => [g.beat, g.from, g.start, g.end]),
    [
      [2, 'h1', source.starts![1], source.starts![2]],
      [3, 'h1', source.starts![2], null],
    ],
    'beats 2 and 3 from where the source read them, to where it read the next, or its end',
  );
  assert.deepEqual(shares(null, mine, []), [], 'no other Reel, nothing given');

  // A Reel whose take kept no starts can't be cut, so gives nothing.
  const unmarked: Source = {
    ...h1(),
    voice: { takes: [unmarkedOf(h1().voice!.takes[0]!)] },
  };
  assert.deepEqual(shares(null, mine, [unmarked]), []);

  // A Reel whose take read the line otherwise gives nothing for it.
  const misread: Source = {
    ...h1(),
    voice: {
      takes: [
        take('https://media.example/x.m4a', '2026-12-01T00:00:00Z', [1, 2, 3], ['a', 'b', 'c']),
      ],
    },
  };
  assert.deepEqual(shares(null, mine, [misread]), []);

  // Beats already heard as they read give nothing again.
  const own: Voice = {
    takes: [
      take(
        'https://media.example/mine.m4a',
        '2026-12-02T00:00:00Z',
        [2, 3],
        mine.map((b) => b.line!),
      ),
    ],
  };
  assert.deepEqual(shares(own, mine, [h1()]), []);
});

test('of several Reels, the one giving the most beats gives them all, the newest where two give as many', () => {
  const mine = spoken(['A different hook.', LINES[1]!, LINES[2]!]);
  const one: Source = {
    id: 'h3',
    title: 'Notes, hook three',
    beats: spoken(['Another hook.', LINES[1]!, 'Not ours.']),
    voice: {
      takes: [
        take(
          'https://media.example/h3.m4a',
          '2026-12-05T00:00:00Z',
          [1, 2, 3],
          ['Another hook.', LINES[1]!, 'Not ours.'],
        ),
      ],
    },
  };
  assert.deepEqual(
    shares(null, mine, [one, h1()]).map((g) => g.from),
    ['h1', 'h1'],
    'two beats beat one, though it is newer',
  );
  const later = { ...h1('2026-12-09T00:00:00Z'), id: 'h4', title: 'Notes, hook four' };
  assert.deepEqual(
    shares(null, mine, [h1(), later]).map((g) => g.from),
    ['h4', 'h4'],
    'as many beats: the newer recording',
  );
});

test("a share becomes a take of its Reel's beats, kept apart for each recording, in the order read", () => {
  const mine = spoken(['A different hook.', LINES[1]!, LINES[2]!]);
  const given = shares(null, mine, [h1()]);
  const lineOf = (beat: number) => mine[beat - 1]!.line!;
  const [made] = shared(given.toReversed(), lineOf);
  const source = h1().voice!.takes[0]!;
  assert.deepEqual(made, {
    link: source.link,
    by: source.by,
    at: source.at,
    beats: [2, 3],
    starts: [source.starts![1], source.starts![2]],
    ends: [source.starts![2], null],
    lines: [lineOf(2), lineOf(3)],
    from: 'h1',
  });
  assert.deepEqual(shared([], lineOf), []);
});

test('a voiceover keeps the takes that still give a beat, and a whole take while it is newest or needed', () => {
  const first = take('https://media.example/a.m4a', '2026-12-01T00:00:00Z', [1, 2, 3]);
  const retake = take('https://media.example/b.m4a', '2026-12-02T00:00:00Z', [1, 2, 3]);
  assert.deepEqual(
    kept({ takes: [first, retake] }, [1, 2, 3]),
    [retake],
    'a retake of all drops the first',
  );
  const two = take('https://media.example/c.m4a', '2026-12-03T00:00:00Z', [2]);
  assert.deepEqual(kept({ takes: [first, two] }, [1, 2, 3]), [first, two]);
  const w = whole('https://media.example/w.m4a', '2026-12-04T00:00:00Z');
  assert.deepEqual(
    kept({ takes: [first, two, w] }, [1, 2, 3]),
    [w],
    'the whole script read since is all',
  );
  assert.deepEqual(
    kept({ takes: [w, two] }, [1, 2, 3]),
    [w, two],
    'beats no take gives still need the whole take',
  );
});

test('a render plays each run of beats one take gives as one part, in order', () => {
  const first = take('https://media.example/a.m4a', '2026-12-01T00:00:00Z', [1, 2, 3]);
  const two = take('https://media.example/b.m4a', '2026-12-02T00:00:00Z', [2]);
  assert.deepEqual(
    parts({ takes: [first, two] }, [3, 1, 2]).map((p) => [p.take.link, p.beats]),
    [
      [first.link, [1]],
      [two.link, [2]],
      [first.link, [3]],
    ],
  );
  assert.deepEqual(
    parts({ takes: [first] }, [1, 2, 3]).map((p) => p.beats),
    [[1, 2, 3]],
    'one take, one part',
  );
  assert.deepEqual(parts(null, [1, 2]), []);
  const w = whole('https://media.example/w.m4a', '2026-12-04T00:00:00Z');
  assert.deepEqual(
    parts({ takes: [w] }, [2, 1]).map((p) => [p.take.link, p.beats]),
    [[w.link, [1, 2]]],
    'a whole take plays whole',
  );
  // A beat no take gives joins the part before it, or the first.
  const some = take('https://media.example/s.m4a', '2026-12-01T00:00:00Z', [2]);
  assert.deepEqual(
    parts({ takes: [some] }, [1, 2, 3]).map((p) => p.beats),
    [[1, 2, 3]],
  );
});

test("a beat taken from another Reel's older recording is offered that Reel's newer one of the same words", () => {
  const mine = spoken(['A different hook.', LINES[1]!, LINES[2]!]);
  const old = h1();
  const lineOf = (beat: number) => mine[beat - 1]!.line!;
  const voice: Voice = {
    takes: [
      take('https://media.example/mine.m4a', '2026-12-02T00:00:00Z', [1], [mine[0]!.line!]),
      ...shared(shares(null, mine, [old]), lineOf),
    ],
  };
  assert.deepEqual(fresher(voice, mine, [old]), [], 'nothing newer yet');
  const newer = take('https://media.example/h1-again.m4a', '2026-12-08T00:00:00Z', [1, 2, 3]);
  const now: Source = { ...old, voice: { takes: [newer] } };
  assert.deepEqual(
    fresher(voice, mine, [now]).map((f) => [f.beat, f.take.link]),
    [
      [2, newer.link],
      [3, newer.link],
    ],
  );
  const reworded: Source = {
    ...now,
    voice: { takes: [take(newer.link, newer.at, [1, 2, 3], ['x', 'y', 'z'])] },
  };
  assert.deepEqual(fresher(voice, mine, [reworded]), [], 'a newer take of other words is no match');
});

/** Another Reel of the experiment, saying the lines given, with the takes given. */
const reelOf = (id: string, lines: (string | null)[], takes: Take[]): Source => ({
  id,
  title: `Reel ${id}`,
  beats: lines.map((line, i) => ({ beat: i + 1, line })),
  voice: { takes },
});
const A = 'https://media.example/a.m4a';
const B = 'https://media.example/b.m4a';
const C = 'https://media.example/c.m4a';
const day = (d: number) => `2026-12-0${d}T00:00:00Z`;

test('of two Reels giving as many beats, the one recorded later gives them, wherever it is listed', () => {
  // Reel x took beat 1 later than beat 2; Reel y recorded both in between.
  const x = reelOf('x', LINES, [take(A, day(1), [2, 3]), take(B, day(5), [1])]);
  const y = reelOf('y', LINES, [take(C, day(3), [1, 2, 3])]);
  const ours = spoken();
  // The newest of a Reel's takes counts: x's beat 1, recorded on day 5, is newer than all of y.
  for (const sources of [
    [x, y],
    [y, x],
  ])
    assert.deepEqual(
      shares(null, ours, sources).map((s) => s.from),
      ['x', 'x', 'x'],
    );
  // A Reel giving more beats gives them, though older.
  const more = reelOf('z', LINES, [take(A, day(1), [1, 2, 3])]);
  const fewer = reelOf(
    'w',
    [LINES[0]!, 'Other.', 'Other too.'],
    [take(B, day(9), [1, 2, 3], ['Other.'])],
  );
  assert.deepEqual(
    shares(null, ours, [more, fewer]).map((s) => s.from),
    ['z', 'z', 'z'],
  );
});

test('a share matches lines with spacing aside, ends where its line ended, and gives no beat that says nothing or is heard', () => {
  const t: Take = {
    ...take(A, day(1), [1, 2, 3]),
    lines: LINES.map((l) => `${l}  `),
    ends: [3.5, 7, 11],
  };
  const source = reelOf(
    'x',
    LINES.map((l) => `${l} `),
    [t],
  );
  const found = shares(null, spoken(), [source]);
  assert.deepEqual(
    found.map((s) => [s.beat, s.start, s.end]),
    [
      [1, 0, 3.5],
      [2, 4, 7],
      [3, 8, 11],
    ],
  );
  // A blank line of ours asks for nothing, even where theirs is blank too.
  const blank = reelOf(
    'b',
    ['  ', LINES[1]!, LINES[2]!],
    [take(A, day(1), [1, 2, 3], ['  ', LINES[1]!, LINES[2]!])],
  );
  assert.deepEqual(
    shares(null, spoken(['  ', LINES[1]!, LINES[2]!]), [blank]).map((s) => s.beat),
    [2, 3],
  );
  // A beat our own take already gives as it reads is not offered; the rest are.
  const own: Voice = { takes: [take(B, day(2), [1])] };
  assert.deepEqual(
    shares(own, spoken(), [source]).map((s) => s.beat),
    [2, 3],
  );
});

test('a whole take is kept while it is newest or a beat has no take of its own, and dropped once every beat has', () => {
  const w = whole(A, day(1));
  const one = take(B, day(2), [1]);
  const rest = take(C, day(3), [2, 3]);
  assert.deepEqual(
    kept({ takes: [w, one] }, [1, 2, 3]),
    [w, one],
    'beats 2 and 3 are still the whole take',
  );
  assert.deepEqual(
    kept({ takes: [w, one, rest] }, [1, 2, 3]),
    [one, rest],
    'every beat has its own',
  );
  assert.deepEqual(kept({ takes: [one, w] }, [1, 2, 3]), [w], 'the whole take is newest');
});

test("a newer recording is offered only from the Reel a beat was taken from, as it reads, where it kept the line's place", () => {
  const theirs = take(A, day(1), [1, 2, 3]);
  const ours: Voice = { takes: [{ ...take(A, day(2), [2, 3]), from: 'x' }, take(B, day(2), [1])] };
  const redone = take(C, day(4), [1, 2, 3]);
  const other = reelOf('o', LINES, [take(C, day(5), [1, 2, 3])]);
  const x = reelOf('x', LINES, [theirs, redone]);
  // Listed after another Reel that also recorded the lines, x is still the one offering.
  assert.deepEqual(
    fresher(ours, spoken(), [other, x]).map((s) => [s.beat, s.from, s.take.link]),
    [
      [2, 'x', C],
      [3, 'x', C],
    ],
  );
  // Recorded again with no marks, the new take can't give one beat of itself.
  const unmarked = reelOf('x', LINES, [theirs, unmarkedOf(redone)]);
  assert.deepEqual(fresher(ours, spoken(), [unmarked]), []);
  // A beat that says nothing is not offered.
  assert.deepEqual(
    fresher(ours, spoken([LINES[0]!, '  ', LINES[2]!]), [x]).map((s) => s.beat),
    [3],
  );
});
