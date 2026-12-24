// A paid test's boosts, run together as one A/B test (ADR-0090): which of its pieces are posted, and
// each piece's share of the audience, so Meta shows each person one of them.

/** The most pieces a paid test runs together: Meta gives each cell at least 10% of the audience. */
export const TEST_MOST = 10;

/** A piece as a paid test counts it: whether it is still in the test, and where it was posted. */
interface TestPiece {
  id: string;
  status: string;
  posts: { platform: string; url: string | null }[];
}

/** A paid test's pieces, in the order they were planned, and those of them posted on Instagram. */
export function testPieces(pieces: readonly TestPiece[]): { pieces: string[]; posted: string[] } {
  const kept = pieces.filter((p) => p.status !== 'rejected');
  return {
    pieces: kept.map((p) => p.id),
    posted: kept
      .filter((p) => p.posts.some((post) => post.platform === 'instagram' && post.url))
      .map((p) => p.id),
  };
}

/**
 * Each piece's share of the audience, in whole percent: equal, and adding up to 100 or less, as Meta's
 * A/B test takes them. A test runs 2 to TEST_MOST pieces.
 */
export function cellShares(count: number): number[] {
  if (!Number.isInteger(count) || count < 2 || count > TEST_MOST)
    throw new RangeError(`A paid test runs 2 to ${TEST_MOST} pieces, not ${count}.`);
  return Array.from({ length: count }, () => Math.floor(100 / count));
}
