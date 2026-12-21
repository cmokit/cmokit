import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  SPEED,
  WORDS_A_MINUTE,
  advance,
  atSpeed,
  beatAt,
  clock,
  filled,
  pace,
  paced,
  reading,
  speedOf,
  starts,
  timeLeft,
  widths,
  windows,
  words,
  type Paced,
  BACK_GRACE,
  backFrom,
  nextFrom,
  beatStart,
  moveBy,
  takeTime,
  SIZE,
  scaled,
  sizeOf,
  tapped,
} from '../apps/portal/teleprompter.ts';

test('the teleprompter reads at a steady pace, set as a share of the planned pace', () => {
  const script = 'one two three\nfour  five six';
  assert.equal(words(script), 6);
  assert.equal(words('  '), 0);
  assert.equal(
    reading(script, SPEED.normal),
    (6 / WORDS_A_MINUTE) * 60,
    'at 100%, the planned words a minute',
  );
  assert.equal(
    reading(script, 80),
    (6 / (WORDS_A_MINUTE * 0.8)) * 60,
    'at 80%, four-fifths as many words a minute',
  );
  assert.ok(
    reading(script, SPEED.least) > reading(script, SPEED.normal) &&
      reading(script, SPEED.normal) > reading(script, SPEED.most),
    'slower takes longer',
  );
  assert.equal(
    pace(script, SPEED.normal, 600),
    600 / reading(script, SPEED.normal),
    'the last line reaches the band as the last word is read',
  );
  assert.equal(
    pace('', SPEED.normal, 600),
    600 / reading('x', SPEED.normal),
    'an empty script still moves',
  );
  assert.equal(pace(script, SPEED.most, -10), 0);
});

test('the speed stands within its range, on a step', () => {
  for (let asked = SPEED.least - 20; asked <= SPEED.most + 20; asked += 1) {
    const speed = speedOf(asked);
    assert.ok(speed >= SPEED.least && speed <= SPEED.most, `${asked} stays in range`);
    assert.equal(speed % SPEED.step, 0, `${asked} lands on a step`);
    if (asked >= SPEED.least && asked <= SPEED.most)
      assert.ok(Math.abs(speed - asked) <= SPEED.step / 2, `${asked} goes to its nearest step`);
  }
  assert.equal(speedOf(Number.NaN), SPEED.normal, 'anything not a number is normal');
});

test('the script advances with time and stops at its end', () => {
  assert.equal(advance(0, 20, 0.5, 100), 10);
  assert.equal(advance(95, 20, 1, 100), 100, 'stops at the end');
  assert.equal(advance(40, 20, -1, 100), 40, 'time never runs back');
  assert.equal(advance(0, 20, 1, -5), 0);
});

test("a take's length reads as minutes and seconds", () => {
  assert.equal(clock(0), '0:00');
  assert.equal(clock(14.7), '0:14');
  assert.equal(clock(65), '1:05');
  assert.equal(clock(-3), '0:00');
});

/** A small seeded generator, so a failing case can be run again. */
function random(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

/** Beats as a brief plans them: back to back, or with gaps and overlaps, starting at 0 or later. */
function planned(next: () => number, count: number, ragged: boolean): Paced[] {
  const beats: Paced[] = [];
  let at = ragged ? Math.round(next() * 10) / 10 : 0;
  for (let i = 0; i < count; i++) {
    const length = Math.round((0.5 + next() * 6) * 10) / 10;
    beats.push({ line: `Line ${i + 1}`, from: at, to: +(at + length).toFixed(1) });
    at = +(at + length + (ragged ? Math.round((next() - 0.4) * 20) / 10 : 0)).toFixed(1);
    if (at < 0) at = 0;
  }
  return beats;
}

test("read to the beats, each line is in the band from its beat's start until the next one's, the first from the start", () => {
  const next = random(3);
  for (let run = 0; run < 300; run++) {
    const beats = planned(next, 1 + Math.floor(next() * 7), run % 2 === 1);
    const shown = windows(beats);
    assert.equal(shown.length, beats.length);
    assert.equal(shown[0]!.from, 0, `run ${run}: the first line shows from the start`);
    for (const [i, w] of shown.entries()) {
      assert.ok(w.to >= w.from, `run ${run}: beat ${i + 1} never runs backward`);
      if (i)
        assert.equal(
          w.from,
          shown[i - 1]!.to,
          `run ${run}: beat ${i + 1} follows the one before with no gap`,
        );
      // Each beat's line arrives at its planned start, unless the one before it was planned to start later.
      if (i)
        assert.equal(
          w.from,
          Math.max(shown[i - 1]!.from, beats[i]!.from),
          `run ${run}: beat ${i + 1} at its start`,
        );
    }
    const end = Math.max(shown.at(-1)!.from, beats.at(-1)!.to);
    assert.equal(paced(beats), end, `run ${run}: it ends as the last beat does`);
    // Which line is in the band, and how much of its time is left, at moments through the read.
    for (let k = 0; k <= 40; k++) {
      const at = (end * k) / 40;
      const i = beatAt(beats, at);
      const w = shown[i]!;
      assert.ok(at >= w.from || i === 0, `run ${run}: at ${at} the beat showing has started`);
      if (i < shown.length - 1)
        assert.ok(
          at < shown[i + 1]!.from || shown[i + 1]!.from === shown[i + 1]!.to,
          `run ${run}: at ${at} the next has not`,
        );
      const left = timeLeft(beats, i, at);
      assert.ok(left >= 0 && left <= 1);
      if (w.to > w.from)
        assert.ok(
          Math.abs(left - Math.max(0, (w.to - at) / (w.to - w.from))) < 1e-9,
          `run ${run}: time left at ${at}`,
        );
    }
    // The bar: each beat's share by its window, adding up to the whole, filled up to now.
    const share = widths(beats);
    assert.ok(
      Math.abs(share.reduce((a, b) => a + b, 0) - 1) < 1e-9,
      `run ${run}: the shares make the whole bar`,
    );
    for (const [i, w] of shown.entries())
      assert.ok(Math.abs(share[i]! - (w.to - w.from) / end) < 1e-9);
    const half = end / 2;
    for (const [i, f] of filled(beats, half).entries()) {
      const w = shown[i]!;
      const expected =
        w.to <= w.from
          ? half >= w.to
            ? 1
            : 0
          : Math.min(1, Math.max(0, (half - w.from) / (w.to - w.from)));
      assert.equal(f, expected, `run ${run}: beat ${i + 1} filled halfway through`);
    }
    assert.deepEqual(
      filled(beats, end),
      shown.map(() => 1),
      `run ${run}: all filled at the end`,
    );
  }
});

test('read to the beats, no beats show nothing, and a beat of no length has no time to fill', () => {
  assert.deepEqual(windows([]), []);
  assert.equal(paced([]), 0);
  assert.equal(beatAt([], 3), 0);
  assert.equal(timeLeft([], 0, 3), 0);
  assert.deepEqual(widths([]), []);
  const flat = [{ line: 'a', from: 0, to: 0 }];
  assert.deepEqual(widths(flat), [1]);
  assert.equal(timeLeft(flat, 0, 0), 0);
});

test('read at a speed, every beat stretches or shrinks by it, and its line still comes to the band at its own start', () => {
  const next = random(11);
  for (let run = 0; run < 200; run++) {
    const beats = planned(next, 1 + Math.floor(next() * 7), run % 2 === 1);
    const speed = speedOf(SPEED.least + next() * (SPEED.most - SPEED.least));
    const fast = atSpeed(beats, speed);
    const share = speed / 100;
    for (const [i, b] of fast.entries()) {
      assert.equal(b.line, beats[i]!.line);
      assert.deepEqual(
        [b.from, b.to],
        [beats[i]!.from / share, beats[i]!.to / share],
        `run ${run}: beat ${i + 1} scaled by ${speed}%`,
      );
    }
    assert.ok(
      Math.abs(paced(fast) - paced(beats) / share) < 1e-9,
      `run ${run}: the whole read takes 100/${speed} as long`,
    );
  }
  assert.deepEqual(
    atSpeed([{ line: 'A', from: 0, to: 4 }], SPEED.normal),
    [{ line: 'A', from: 0, to: 4 }],
    'at 100% nothing moves',
  );
});

test('where each beat starts in a take: its time, and its share of the take until the next one', () => {
  // Beats came to the band at 0, 4.5 and 10 seconds into a 16 second take.
  const shown = starts([0, 4.5, 10], 16);
  assert.deepEqual(
    shown.map((s) => [s.beat, s.at]),
    [
      [1, 0],
      [2, 4.5],
      [3, 10],
    ],
  );
  assert.deepEqual(
    shown.map((s) => s.share),
    [4.5 / 16, 5.5 / 16, 6 / 16],
  );
  assert.equal(
    shown.reduce((sum, s) => sum + s.share, 0),
    1,
    'the shares fill the bar',
  );
  assert.equal(
    starts([0, 3], 2).at(-1)!.share,
    0,
    'a take that ended as the last line came up gives it nothing',
  );
  assert.deepEqual(
    starts([0], 0).map((s) => s.share),
    [1],
    'with no length, the beats share the bar evenly',
  );
});

test('Back reads this beat again, or, pressed just after it starts, goes to the beat before', () => {
  const run = random(21);
  for (let r = 0; r < 300; r++) {
    const beats = planned(run, 1 + Math.floor(run() * 7), r % 2 === 1);
    const shown = windows(beats);
    const at = run() * paced(beats);
    const i = beatAt(beats, at);
    const into = at - shown[i]!.from;
    const expected = i > 0 && into <= BACK_GRACE ? shown[i - 1]!.from : shown[i]!.from;
    assert.equal(
      backFrom(beats, at),
      expected,
      `run ${r}: ${into.toFixed(2)} s into beat ${i + 1}`,
    );
    assert.ok(backFrom(beats, at) <= at, `run ${r}: Back never goes forward`);
  }
  const two: Paced[] = [
    { line: 'A', from: 0, to: 4 },
    { line: 'B', from: 4, to: 9 },
  ];
  assert.equal(backFrom(two, 7), 4, 'three seconds into beat 2: beat 2 again');
  assert.equal(backFrom(two, 4.5), 0, 'half a second into beat 2: beat 1');
  assert.equal(backFrom(two, 1), 0, 'in the first beat: its start');
  assert.equal(backFrom([], 3), 0);
});

test('Next goes to the start of the next beat, or to the end after the last', () => {
  const run = random(23);
  for (let r = 0; r < 300; r++) {
    const beats = planned(run, 1 + Math.floor(run() * 7), r % 2 === 1);
    const shown = windows(beats);
    const at = run() * paced(beats);
    const i = beatAt(beats, at);
    assert.equal(nextFrom(beats, at), shown[i + 1]?.from ?? paced(beats), `run ${r}`);
    assert.ok(
      nextFrom(beats, at) >= at || nextFrom(beats, at) === paced(beats),
      `run ${r}: Next never goes back`,
    );
  }
});

test('a tap on a beat in the bar goes to where that beat starts', () => {
  const beats: Paced[] = [
    { line: 'A', from: 0, to: 4 },
    { line: 'B', from: 4, to: 9 },
    { line: 'C', from: 9, to: 12 },
  ];
  assert.deepEqual(
    [0, 1, 2].map((k) => beatStart(beats, k)),
    windows(beats).map((w) => w.from),
  );
  assert.equal(beatStart(beats, 5), 0, 'a beat it does not have: the start');
});

test('a scrolling script moves back or on by a line, never past its start or end', () => {
  assert.equal(moveBy(100, -39, 500), 61);
  assert.equal(moveBy(20, -39, 500), 0, 'not before the start');
  assert.equal(moveBy(480, 39, 500), 500, 'not past the end');
  assert.equal(moveBy(10, 5, -3), 0, 'a script with nowhere to move stays put');
});

test("a take's time leaves out its pauses, ended or under way", () => {
  // Began at 1000 ms; held 3000 ms in earlier pauses; paused again at 9000 ms, now 10000 ms.
  assert.equal(takeTime(10_000, 1_000, 3_000, 9_000), (10_000 - 1_000 - 3_000 - 1_000) / 1000);
  assert.equal(
    takeTime(10_000, 1_000, 3_000, null),
    (10_000 - 1_000 - 3_000) / 1000,
    'running again',
  );
  assert.equal(takeTime(1_000, 1_000, 0, null), 0, 'just begun');
  assert.equal(takeTime(500, 1_000, 0, null), 0, 'never below nothing');
});

test('the text size stands within its range, on a step, and at the usual size for anything not a number', () => {
  for (let asked = SIZE.least - 40; asked <= SIZE.most + 40; asked += 1.5) {
    const size = sizeOf(asked);
    assert.ok(size >= SIZE.least && size <= SIZE.most, `${asked} stays in range`);
    assert.equal(size % SIZE.step, 0, `${asked} lands on a step`);
    if (asked >= SIZE.least && asked <= SIZE.most)
      assert.ok(Math.abs(size - asked) <= SIZE.step / 2, `${asked} lands on its nearest step`);
  }
  assert.equal(sizeOf(SIZE.least - 1), SIZE.least);
  assert.equal(sizeOf(SIZE.most + 1), SIZE.most);
  for (const asked of [Number.NaN, Infinity, -Infinity]) assert.equal(sizeOf(asked), SIZE.normal);
});

test("the teleprompter's text grows and shrinks with its size, from its usual size at normal", () => {
  for (const usual of [1.5, 1.625]) {
    assert.equal(scaled(usual, SIZE.normal), usual);
    for (let size = SIZE.least; size <= SIZE.most; size += SIZE.step)
      assert.equal(scaled(usual, size), (usual * size) / 100);
    // A size past its range is held at the range's end.
    assert.equal(scaled(usual, SIZE.most * 2), (usual * SIZE.most) / 100);
  }
});

test('a tap on the text pauses what runs and plays what is paused, practice or a take, but not while counting down', () => {
  for (const practicing of [true, false])
    for (const recording of [true, false])
      for (const counting of [true, false])
        for (const running of [true, false]) {
          const does = tapped({ practicing, recording, counting, running });
          const shown = practicing || recording;
          const expected = !shown || counting ? null : running ? 'pause' : 'play';
          assert.equal(
            does,
            expected,
            JSON.stringify({ practicing, recording, counting, running }),
          );
        }
});
