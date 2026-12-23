import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cellShares, TEST_MOST, testPieces } from '../src/split.ts';

const piece = (id: string, status: string, url: string | null, platform = 'instagram') => ({
  id,
  status,
  posts: url === null ? [] : [{ platform, url }],
});

test("a paid test's pieces leave out the rejected, and its posted ones are those on Instagram", () => {
  assert.deepEqual(
    testPieces([
      piece('p1', 'posted', 'https://www.instagram.com/reel/a/'),
      piece('p2', 'approved', null),
      piece('p3', 'rejected', 'https://www.instagram.com/reel/c/'),
      piece('p4', 'posted', 'https://example.com/elsewhere', 'tiktok'),
    ]),
    { pieces: ['p1', 'p2', 'p4'], posted: ['p1'] },
  );
  assert.deepEqual(testPieces([]), { pieces: [], posted: [] });
});

test('each piece of a test gets the same whole share of the audience, adding up to 100 or less', () => {
  assert.deepEqual(cellShares(2), [50, 50]);
  assert.deepEqual(cellShares(3), [33, 33, 33]);
  assert.deepEqual(cellShares(TEST_MOST), Array(TEST_MOST).fill(10));
  for (const count of [2, 3, 4, 6, 7, 9, TEST_MOST]) {
    const shares = cellShares(count);
    assert.ok(shares.reduce((a, b) => a + b, 0) <= 100, String(count));
    assert.ok(
      shares.every((s) => s >= 10 && s === shares[0]),
      String(count),
    );
  }
  for (const count of [0, 1, TEST_MOST + 1, 2.5])
    assert.throws(
      () => cellShares(count),
      new RangeError(`A paid test runs 2 to ${TEST_MOST} pieces, not ${count}.`),
    );
});
