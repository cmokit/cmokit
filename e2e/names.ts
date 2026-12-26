// What the recorded flows and the stack both name (ADR-0057), kept apart from the demo brand so a
// spec loads none of the content server: the two origins, and the demo's posts and records.

/** The content server's and the account page's origins, as the recorded flows open them. */
export const MCP_ORIGIN = 'http://localhost:4310';
export const APP_ORIGIN = 'http://localhost:4311';

/** The captions of the demo brand's two posts on its stand-in Instagram. */
export const CAPTIONS = {
  posted: 'Wheel night is back. Bring a friend, leave with a bowl. Link in bio.',
  made: 'Your first bowl will wobble. That is the point. Thursday wheel night, link in bio.',
};
/** The posted piece's post. */
export const POSTED_LINK = 'https://www.instagram.com/reel/BWPOSTED1/';

/** The demo brand's pieces by where they stand, and its brand context's version. */
export interface Seeded {
  posted: string;
  approved: string;
  drafted: string;
  version: number;
  /** With `test`, a paid test's experiment and its two pieces, the first posted on Instagram. */
  test?: { experiment: string; pieces: string[] };
  /**
   * With `retakes`, two Reels of one experiment saying the same but their first line, the first with
   * its voiceover recorded on the teleprompter (ADR-0091).
   */
  retakes?: { first: string; second: string };
}
