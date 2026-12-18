import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SPEEDS, advance, beatAt, clock, filled, pace, paced, reading, timeLeft, widths, windows, words, type Paced } from '../apps/portal/teleprompter.ts';

test('the teleprompter reads at a steady pace in words a minute', () => {
  const script = 'one two three\nfour  five six';
  assert.equal(words(script), 6);
  assert.equal(words('  '), 0);
  assert.equal(reading(script, 'Normal'), (6 / SPEEDS.Normal) * 60);
  assert.ok(reading(script, 'Slow') > reading(script, 'Normal') && reading(script, 'Normal') > reading(script, 'Fast'), 'slower takes longer');
  assert.equal(pace(script, 'Normal', 600), 600 / reading(script, 'Normal'), 'the last line reaches the band as the last word is read');
  assert.equal(pace('', 'Normal', 600), 600 / reading('x', 'Normal'), 'an empty script still moves');
  assert.equal(pace(script, 'Fast', -10), 0);
});

test('the script advances with time and stops at its end', () => {
  assert.equal(advance(0, 20, 0.5, 100), 10);
  assert.equal(advance(95, 20, 1, 100), 100, 'stops at the end');
  assert.equal(advance(40, 20, -1, 100), 40, 'time never runs back');
  assert.equal(advance(0, 20, 1, -5), 0);
});

test('a take\'s length reads as minutes and seconds', () => {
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

test('read to the beats, each line is in the band from its beat\'s start until the next one\'s, the first from the start', () => {
  const next = random(3);
  for (let run = 0; run < 300; run++) {
    const beats = planned(next, 1 + Math.floor(next() * 7), run % 2 === 1);
    const shown = windows(beats);
    assert.equal(shown.length, beats.length);
    assert.equal(shown[0]!.from, 0, `run ${run}: the first line shows from the start`);
    for (const [i, w] of shown.entries()) {
      assert.ok(w.to >= w.from, `run ${run}: beat ${i + 1} never runs backward`);
      if (i) assert.equal(w.from, shown[i - 1]!.to, `run ${run}: beat ${i + 1} follows the one before with no gap`);
      // Each beat's line arrives at its planned start, unless the one before it was planned to start later.
      if (i) assert.equal(w.from, Math.max(shown[i - 1]!.from, beats[i]!.from), `run ${run}: beat ${i + 1} at its start`);
    }
    const end = Math.max(shown.at(-1)!.from, beats.at(-1)!.to);
    assert.equal(paced(beats), end, `run ${run}: it ends as the last beat does`);
    // Which line is in the band, and how much of its time is left, at moments through the read.
    for (let k = 0; k <= 40; k++) {
      const at = (end * k) / 40;
      const i = beatAt(beats, at);
      const w = shown[i]!;
      assert.ok(at >= w.from || i === 0, `run ${run}: at ${at} the beat showing has started`);
      if (i < shown.length - 1) assert.ok(at < shown[i + 1]!.from || shown[i + 1]!.from === shown[i + 1]!.to, `run ${run}: at ${at} the next has not`);
      const left = timeLeft(beats, i, at);
      assert.ok(left >= 0 && left <= 1);
      if (w.to > w.from) assert.ok(Math.abs(left - Math.max(0, (w.to - at) / (w.to - w.from))) < 1e-9, `run ${run}: time left at ${at}`);
    }
    // The bar: each beat's share by its window, adding up to the whole, filled up to now.
    const share = widths(beats);
    assert.ok(Math.abs(share.reduce((a, b) => a + b, 0) - 1) < 1e-9, `run ${run}: the shares make the whole bar`);
    for (const [i, w] of shown.entries()) assert.ok(Math.abs(share[i]! - (w.to - w.from) / end) < 1e-9);
    const half = end / 2;
    for (const [i, f] of filled(beats, half).entries()) {
      const w = shown[i]!;
      const expected = w.to <= w.from ? (half >= w.to ? 1 : 0) : Math.min(1, Math.max(0, (half - w.from) / (w.to - w.from)));
      assert.equal(f, expected, `run ${run}: beat ${i + 1} filled halfway through`);
    }
    assert.deepEqual(filled(beats, end), shown.map(() => 1), `run ${run}: all filled at the end`);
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
