// What a row of beats shows, one beat at a time, on the make card's clips step and the upload page:
// which beat it opens on and goes to next, the line between its arrows, each beat's thumbnail in the
// strip, and the steps that get a beat's clip. The cards only draw these (beats.tsx).

/** The first step of a screen recording, before what the beat shows. */
export const START = "Start your iPhone's screen recording.";
/** The last step of a screen recording, once the beat is shown. */
export const STOP = 'Stop recording.';

/** The beat a row opens on: the first still to get, or the first of all once every one is ready. */
export function firstToGet(ready: readonly boolean[]): number {
  const at = ready.indexOf(false);
  return at < 0 ? 0 : at;
}

/**
 * The beat to show once one is got: the next still to get after it, going round to the start, or the
 * same one when none is left to get.
 */
export function nextToGet(ready: readonly boolean[], from: number): number {
  for (let step = 1; step < ready.length; step++) {
    const at = (from + step) % ready.length;
    if (!ready[at]) return at;
  }
  return from;
}

/** The line between the arrows: which beat of how many, counted from 1. */
export const beatOf = (at: number, count: number): string => `Beat ${at + 1} of ${count}`;

/** One thumbnail in the strip: what it is, whether its clip is in, and whether it is the one shown. */
export interface Thumb {
  /** Beat 1, Beat 2, …, or Voiceover. */
  name: string;
  ready: boolean;
  shown: boolean;
  /** What a screen reader says for it, as "Beat 3, to record, shown". */
  label: string;
}

/**
 * The strip: a thumbnail for each beat, numbered from 1, then one for the voiceover where the row has
 * it, which is the last of `ready`.
 */
export function stripOf(ready: readonly boolean[], at: number, voice = false): Thumb[] {
  return ready.map((done, i) => {
    const name = voice && i === ready.length - 1 ? 'Voiceover' : `Beat ${i + 1}`;
    const label = `${name}, ${done ? 'ready' : 'to record'}${i === at ? ', shown' : ''}`;
    return { name, ready: done, shown: i === at, label };
  });
}

/**
 * Once a beat's clip is in, the line that says what comes next and the button that goes there: the
 * next beat, or the voiceover after the last beat; null on the last card, which has nothing after it.
 */
export function onTo(
  at: number,
  beats: number,
  voice: boolean,
): { line: string; button: string } | null {
  if (at + 1 < beats) return { line: `Looks right? On to beat ${at + 2}.`, button: 'Next beat' };
  if (at + 1 === beats && voice)
    return { line: 'Looks right? On to the voiceover.', button: 'Next' };
  return null;
}

/**
 * The steps that get a beat's clip, from its one instruction, a line a step: a screen recording starts
 * the recording first and stops it last, so its instruction holds only what to do between.
 */
export function stepsOf(does: string | null, screen: boolean): string[] {
  const lines = (does ?? '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  return screen ? [START, ...lines, STOP] : lines;
}

/** The account page's link that plays a clip kept there, a range at a time, where its own link downloads it. */
export const playable = (link: string): string => `${link}${link.includes('?') ? '&' : '?'}play=1`;

/**
 * The card a row of cards shows as it scrolls, from how far it has scrolled and each card's width. While
 * an arrow or a tap goes to a card, the row stays on that card until it gets there, so a scroll the page
 * makes on its way, or a change to a card's height while it does, never turns it back; once `done`, as
 * when the scroll ends, it is the card nearest.
 */
export function swipedTo(
  left: number,
  width: number,
  cards: number,
  going: number | null,
  done = false,
): { at: number; going: number | null } {
  const near = Math.min(cards - 1, Math.max(0, Math.round(left / width)));
  if (going === null || done) return { at: near, going: null };
  return Math.abs(left - going * width) < 1 ? { at: going, going: null } : { at: going, going };
}
