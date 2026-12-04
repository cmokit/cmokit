// The make card's view of a piece's steps (ADR-0049, CNT-17), kept apart from the card so a test reads
// it: which step to show first, and how far along the person is.
import type { Making, MakeStep } from '../../src/make.ts';

export type { Making, MakeItem, MakeStep } from '../../src/make.ts';

/** What piece_make and piece_step answer, or undefined for anything else. */
export const makingOf = (data: unknown): Making | undefined => {
  const value = data as Partial<Making> | undefined;
  return value?.piece?.id && Array.isArray(value.steps) ? value as Making : undefined;
};

/** The step to show: the first not done, or the last once all are. */
export function firstShown(making: Making): number {
  const next = making.steps.findIndex((s) => !s.done);
  return next >= 0 ? next : Math.max(making.steps.length - 1, 0);
}

/** How far along: steps done of all of them. */
export function progress(steps: MakeStep[]): string {
  return `${steps.filter((s) => s.done).length} of ${steps.length} done`;
}

const KINDS = { reel: 'Reel', carousel: 'Carousel', photo: 'Photo post', story: 'Story' } as const;

/** The piece in a line: its kind, the offer it promotes and its experiment, if any. */
export function about(making: Making): string {
  const { kind, offer, experiment } = making.piece;
  return `${KINDS[kind]} for ${offer}${experiment ? `, ${experiment}` : ''}`;
}
