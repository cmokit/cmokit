// The voiceover card's recorder (ADR-0059): which type a take is recorded in, and what becomes of a
// take once it ends, kept to listen back or dropped, with what the person is told.

/** The recordings a browser can make, best first: a phone's own, then the rest. */
export const RECORDINGS = [
  'audio/mp4',
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/ogg',
] as const;

/** The type a take is recorded in: the first the browser makes, or none to let it choose. */
export const recordingType = (makes: (type: string) => boolean): string | undefined =>
  RECORDINGS.find((type) => makes(type));

/** The message when a take is not kept. */
export const FAILED =
  "That recording didn't work, so it wasn't kept. Tap Record the voiceover to try again.";
/** The message when the microphone stopped before the person did, as a call or another app takes it. */
export const CUT_SHORT =
  'The microphone stopped early, so this recording is cut short. Play your recording, then save it or tap Record again.';

/** How a take ended: its size in bytes, whether the recorder failed, and whether the person stopped it. */
export interface Ended {
  size: number;
  failed: boolean;
  stopped: boolean;
}

/** What becomes of a take: kept to listen back or not, and what the person is told. */
export interface Outcome {
  keep: boolean;
  problem: string | null;
}

/**
 * A take that failed or holds nothing is not kept. One that stopped before the person stopped it, which
 * only the microphone ending does, is kept to listen back, and says so.
 */
export const outcome = ({ size, failed, stopped }: Ended): Outcome => {
  if (failed || !(size > 0)) return { keep: false, problem: FAILED };
  return { keep: true, problem: stopped ? null : CUT_SHORT };
};
