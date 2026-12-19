// A Reel's pace (ADR-0060): the voiceover's long pauses cut, each beat cut at a pause, short shots, and
// clips sped to fit. Every expectation is worked out from the generated inputs, never from one recording.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  beatLengths,
  BREATH,
  EDGE,
  FASTEST,
  kept,
  MIN_BEAT,
  MOST_PAUSE,
  MOST_SHOT,
  pauses,
  PUNCH,
  readLength,
  shots,
  shotSpans,
  silences,
  SLOWEST,
  speedOf,
  spoken,
  TAIL,
  trimmed,
  zoomOf,
  type Span,
} from '../src/pace.ts';

/** A small seeded generator, so a failing case can be run again. */
function random(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

const close = (actual: number, expected: number, what: string) =>
  assert.ok(Math.abs(actual - expected) < 0.005, `${what}: ${actual}, not ${expected}`);
const total = (spans: Span[]) => spans.reduce((sum, s) => sum + s.to - s.from, 0);

/**
 * A take: phrases with silences between, and silence before and after where asked. Answers its length,
 * its silences, and how long each phrase runs.
 */
function take(next: () => number, phrases: number, edges: boolean) {
  const silent: Span[] = [];
  const said: number[] = [];
  let at = 0;
  const quiet = (seconds: number) => {
    silent.push({ from: at, to: at + seconds });
    at += seconds;
  };
  if (edges) quiet(0.2 + next());
  for (let i = 0; i < phrases; i++) {
    const length = 0.5 + next() * 3;
    said.push(length);
    at += length;
    if (i < phrases - 1) quiet(0.05 + next() * 1.5);
  }
  if (edges) quiet(0.2 + next());
  return {
    silent: silent.map((s) => ({ from: +s.from.toFixed(3), to: +s.to.toFixed(3) })),
    said,
    length: +at.toFixed(3),
  };
}

test("silencedetect's lines read as silences in order, one still open running to the end, and the length read from its last progress line", () => {
  const said = [
    'size=       0kB time=00:00:00.00 bitrate=N/A',
    '[silencedetect @ 0x1] silence_start: 0',
    '[silencedetect @ 0x1] silence_end: 0.5 | silence_duration: 0.5',
    '[silencedetect @ 0x1] silence_start: 2.5',
    '[silencedetect @ 0x1] silence_end: 3.7 | silence_duration: 1.2',
    '[silencedetect @ 0x1] silence_start: 5.7',
    'size=N/A time=00:01:02.25 bitrate=N/A',
  ].join('\n');
  assert.deepEqual(silences(said, 6.2), [
    { from: 0, to: 0.5 },
    { from: 2.5, to: 3.7 },
    { from: 5.7, to: 6.2 },
  ]);
  // A silence that ends past the length is cut at it, and one that ends where it starts is no silence.
  assert.deepEqual(
    silences('silence_start: 5\nsilence_end: 7\nsilence_start: 3\nsilence_end: 3', 6),
    [{ from: 5, to: 6 }],
  );
  assert.deepEqual(silences('nothing here', 4), []);
  assert.equal(readLength(said), 62.25);
  assert.equal(readLength('time=00:00:00.00'), null);
  assert.equal(readLength(''), null);
});

test('the take keeps every word, a little either side, every short pause whole and every long one cut to a breath', () => {
  const next = random(7);
  for (let run = 0; run < 200; run++) {
    const edges = run % 4 !== 0;
    const { silent, said, length } = take(next, 1 + Math.floor(next() * 6), edges);
    const spans = kept(silent, length);
    const between = edges ? silent.slice(1, -1) : silent;
    const long = between.filter((s) => s.to - s.from > MOST_PAUSE);
    const short = between.filter((s) => s.to - s.from <= MOST_PAUSE);
    // Worked out from the take: what was said, the short pauses, a breath for each long one, and an edge either side.
    const expected =
      said.reduce((a, b) => a + b, 0) +
      total(short) +
      long.length * BREATH +
      (edges ? 2 * EDGE : 0);
    close(spoken(spans), expected, `run ${run}`);
    assert.equal(spans.length, long.length + 1, `run ${run}: one cut for each long pause`);
    // Every word is kept: each phrase lies inside one kept span.
    for (const i of said.keys()) {
      const from = i ? between[i - 1]!.to : edges ? silent[0]!.to : 0;
      const to = between[i]?.from ?? (edges ? silent.at(-1)!.from : length);
      assert.ok(
        spans.some((s) => s.from <= from && to <= s.to),
        `run ${run}: phrase ${i + 1} kept`,
      );
    }
    for (const [i, span] of spans.entries()) {
      assert.ok(span.to > span.from, `run ${run}: a kept span runs forward`);
      if (i) assert.ok(span.from > spans[i - 1]!.to, `run ${run}: in order, never overlapping`);
    }
    // The trimmed take runs from 0 to its spoken length, never backward.
    close(trimmed(length, spans), spoken(spans), `run ${run}: trimmed end`);
    assert.equal(trimmed(0, spans), 0);
    let last = 0;
    for (let t = 0; t <= length; t += length / 50) {
      const now = trimmed(t, spans);
      assert.ok(now >= last, `run ${run}: trimmed time runs forward`);
      last = now;
    }
  }
});

test('a natural cut keeps every word and every pause between them, trimming only before the first word and after the last', () => {
  const next = random(11);
  for (let run = 0; run < 200; run++) {
    const edges = run % 4 !== 0;
    const { silent, said, length } = take(next, 1 + Math.floor(next() * 6), edges);
    const spans = kept(silent, length, 'natural');
    const between = edges ? silent.slice(1, -1) : silent;
    assert.equal(spans.length, 1, `run ${run}: one span, nothing cut inside it`);
    // Worked out from the take: what was said, every pause between, and an edge either side.
    close(
      spoken(spans),
      said.reduce((a, b) => a + b, 0) + total(between) + (edges ? 2 * EDGE : 0),
      `run ${run}`,
    );
    assert.deepEqual(
      pauses(silent, spans).length,
      between.length,
      `run ${run}: every pause is still there to cut a beat at`,
    );
  }
  // A tight cut is what a brief that says nothing gets.
  const { silent, length } = take(random(3), 4, true);
  assert.deepEqual(kept(silent, length), kept(silent, length, 'tight'));
});

test('a take that is silent end to end keeps nothing, and one with no silence keeps all of it', () => {
  assert.deepEqual(kept([{ from: 0, to: 5 }], 5), []);
  assert.deepEqual(kept([], 5), [{ from: 0, to: 5 }]);
  assert.deepEqual(kept([], 0), []);
});

test('the pauses to cut at are the middles of the pauses between words, in trimmed time', () => {
  const next = random(11);
  for (let run = 0; run < 100; run++) {
    const { silent, length } = take(next, 2 + Math.floor(next() * 5), true);
    const spans = kept(silent, length);
    const at = pauses(silent, spans);
    const between = silent.slice(1, -1);
    assert.equal(at.length, between.length, `run ${run}`);
    for (const [i, pause] of between.entries())
      close(at[i]!, trimmed((pause.from + pause.to) / 2, spans), `run ${run}: pause ${i + 1}`);
    for (const p of at) assert.ok(p > 0 && p < spoken(spans), `run ${run}: inside what is said`);
  }
});

test('the beats fill the voice and hold after it, each at least the shortest, and each cut lands on a pause when one is near', () => {
  const next = random(23);
  for (let run = 0; run < 300; run++) {
    const count = 1 + Math.floor(next() * 7);
    const planned = Array.from({ length: count }, () => +(1 + next() * 6).toFixed(2));
    const plannedTotal = planned.reduce((a, b) => a + b, 0);
    const voice = +(count * MIN_BEAT + next() * plannedTotal * 1.5).toFixed(3);
    const at = Array.from(
      { length: Math.floor(next() * 8) },
      () => +(next() * voice).toFixed(3),
    ).sort((a, b) => a - b);
    const lengths = beatLengths(planned, voice, at);
    assert.equal(lengths.length, count);
    close(
      lengths.reduce((a, b) => a + b, 0),
      voice + TAIL,
      `run ${run}: the voice and the tail`,
    );
    for (const l of lengths)
      assert.ok(l >= MIN_BEAT - 0.001, `run ${run}: no beat under the shortest`);
    // Each cut is the pause nearest its scaled place where one lies within reach; otherwise it is the scaled place itself, kept in bounds.
    const scale = voice / plannedTotal;
    let start = 0;
    let reached = 0;
    for (let i = 0; i < count - 1; i++) {
      const cut = start + lengths[i]!;
      reached += planned[i]!;
      const target = reached * scale;
      const reach = (Math.min(planned[i]!, planned[i + 1]!) * scale) / 2;
      const lowest = start + MIN_BEAT;
      const highest = voice - (count - 1 - i) * MIN_BEAT;
      const near = at.filter((p) => p >= lowest && p <= highest && Math.abs(p - target) <= reach);
      if (near.length) {
        const best = Math.min(...near.map((p) => Math.abs(p - target)));
        close(Math.abs(cut - target), best, `run ${run}: cut ${i + 1} at the nearest pause`);
        assert.ok(
          at.some((p) => Math.abs(p - cut) < 0.005),
          `run ${run}: cut ${i + 1} is a pause`,
        );
      } else {
        close(
          cut,
          Math.min(Math.max(target, lowest), highest),
          `run ${run}: cut ${i + 1} where planned`,
        );
      }
      start = cut;
    }
  }
});

test('with no voice, or one too short for the beats, the planned seconds stand', () => {
  assert.deepEqual(beatLengths([3, 4, 2], 0, []), [3, 4, 2]);
  assert.deepEqual(beatLengths([3, 4, 2], 3 * MIN_BEAT - 0.1, []), [3, 4, 2]);
  assert.deepEqual(beatLengths([], 5, []), []);
});

test('a beat splits into shots none longer than the most, end to end, each after the first punching in or back out', () => {
  for (let tenths = 1; tenths <= 200; tenths++) {
    const seconds = tenths / 10;
    const spans = shotSpans(seconds);
    assert.equal(spans.length, shots(seconds));
    assert.equal(spans.length, Math.max(1, Math.ceil(seconds / MOST_SHOT - 1e-9)), `${seconds} s`);
    assert.equal(spans[0]!.from, 0);
    close(spans.at(-1)!.to, seconds, `${seconds} s ends with the beat`);
    for (const [k, span] of spans.entries()) {
      assert.ok(
        span.to - span.from <= MOST_SHOT + 0.001,
        `${seconds} s: shot ${k + 1} within the most`,
      );
      if (k) assert.equal(span.from, spans[k - 1]!.to, `${seconds} s: shots meet`);
    }
  }
  assert.deepEqual([0, 1, 2, 3].map(zoomOf), [1, PUNCH, 1, PUNCH]);
});

test('a natural cut plays each beat as one shot, end to end, however long the beat', () => {
  for (let tenths = 1; tenths <= 200; tenths++) {
    const seconds = tenths / 10;
    assert.equal(shots(seconds, 'natural'), 1, `${seconds} s`);
    const [only, ...rest] = shotSpans(seconds, 'natural');
    assert.deepEqual(rest, []);
    assert.equal(only!.from, 0);
    close(only!.to, seconds, `${seconds} s`);
    assert.deepEqual(
      shotSpans(seconds),
      shotSpans(seconds, 'tight'),
      `${seconds} s: tight when the brief says nothing`,
    );
  }
});

test('a clip plays as fast as fills its beat, within the most and least, and a clip of unknown length as it is', () => {
  const next = random(5);
  for (let run = 0; run < 200; run++) {
    const clip = +(0.2 + next() * 20).toFixed(2);
    const beat = +(0.5 + next() * 8).toFixed(2);
    const speed = speedOf(clip, beat);
    const fits = clip / beat;
    if (fits > FASTEST)
      assert.equal(speed, FASTEST, `run ${run}: a long clip at the fastest, then cut`);
    else if (fits < SLOWEST)
      assert.equal(speed, SLOWEST, `run ${run}: a short clip at the slowest, then looped`);
    else close(speed, fits, `run ${run}: fills the beat`);
  }
  assert.equal(speedOf(null, 3), 1);
  assert.equal(speedOf(0, 3), 1);
  assert.equal(speedOf(4, 0), 1);
});
