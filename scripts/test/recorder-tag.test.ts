// Whether a recorded screen's Example tag stands clear (ADR-0058, e2e/recorder/tag.ts). Each case is
// generated from what paints at a point, so the expectation follows the layers, never one recording:
// a point is clear only when the first layer under the tag that adds anything is the opaque strip.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { exposed, pointsIn, tagProblem, type Box, type Layer } from '../../e2e/recorder/tag.ts';

const LAYERS: Layer[] = ['tag', 'cover', 'clear', 'content'];

/** Every stack of up to four layers, topmost first. */
function stacks(depth: number): Layer[][] {
  if (depth === 0) return [[]];
  const shorter = stacks(depth - 1);
  return [
    ...shorter.filter((s) => s.length === depth - 1).flatMap((s) => LAYERS.map((l) => [...s, l])),
    ...shorter,
  ];
}

/** A point is clear when, reading down past the tag and anything that adds nothing, the strip comes before any content. */
function clear(stack: Layer[]): boolean {
  for (const layer of stack) {
    if (layer === 'cover') return true;
    if (layer === 'content') return false;
  }
  return true;
}

test('a point shows content exactly when content comes before the opaque strip, whatever else paints there', () => {
  const all = stacks(4);
  assert.ok(all.length > 300);
  const want = all.flatMap((stack, i) => (clear(stack) ? [] : [i]));
  assert.deepEqual(exposed(all), want);
});

test('content painted over the tag, or under it with no strip, is caught; content hidden by the strip is not', () => {
  assert.deepEqual(
    exposed([
      ['content', 'tag', 'cover'],
      ['tag', 'content'],
      ['tag', 'clear', 'content'],
      ['tag', 'cover', 'content'],
      ['cover', 'content'],
      ['tag', 'clear'],
    ]),
    [0, 1, 2],
  );
});

test('the problem names how many points show content, out of all read, and a clear screen has none', () => {
  for (const n of [1, 3, 15]) {
    for (let bad = 0; bad <= n; bad++) {
      const read: Layer[][] = Array.from({ length: n }, (_, i) =>
        i < bad ? ['tag', 'content'] : ['tag', 'cover', 'content'],
      );
      const problem = tagProblem(read);
      if (bad === 0) assert.equal(problem, null);
      else assert.match(problem!, new RegExp(`at ${bad} of ${n} points`));
    }
  }
});

test('points spread evenly over any box, each inside it, the count across by down', () => {
  const boxes: Box[] = [
    { x: 0, y: 0, width: 1, height: 1 },
    { x: 302.5, y: 8, width: 71.25, height: 24 },
    { x: -10, y: 500, width: 390, height: 40 },
  ];
  for (const box of boxes) {
    for (const [across, down] of [
      [1, 1],
      [5, 3],
      [4, 2],
      [7, 7],
    ] as const) {
      const points = pointsIn(box, across, down);
      assert.equal(points.length, across * down);
      for (const p of points) {
        assert.ok(
          p.x > box.x && p.x < box.x + box.width && p.y > box.y && p.y < box.y + box.height,
        );
      }
      const xs = [...new Set(points.map((p) => p.x))].sort((a, b) => a - b);
      const ys = [...new Set(points.map((p) => p.y))].sort((a, b) => a - b);
      assert.equal(xs.length, across);
      assert.equal(ys.length, down);
      for (let i = 1; i < xs.length; i++)
        assert.ok(Math.abs(xs[i]! - xs[i - 1]! - box.width / across) < 1e-9);
      for (let i = 1; i < ys.length; i++)
        assert.ok(Math.abs(ys[i]! - ys[i - 1]! - box.height / down) < 1e-9);
    }
  }
});
