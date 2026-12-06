// The make card's view of a piece's steps (ADR-0049, CNT-17), kept apart from the card so a test reads
// it: which step to show first, where the person is, and how far along they are.
import type { Making, MakeBeat, MakeStep } from '../../src/make.ts';

export type { Making, MakeBeat, MakeItem, MakeRender, MakeStep } from '../../src/make.ts';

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

/** Where the person is, in a line: the step to start with, the next one, or that all are done. */
export function startLine(making: Making): string {
  const next = making.steps.findIndex((s) => !s.done);
  if (next < 0) return 'All done.';
  const step = making.steps[next]!;
  return `${making.steps.some((s) => s.done) ? 'Next' : 'Start here'}: step ${next + 1}, ${step.title}`;
}

/** Each step's mark in the list: done, the first not done, or still to come. */
export function markOf(making: Making, index: number): 'done' | 'next' | 'todo' {
  if (making.steps[index]?.done) return 'done';
  return making.steps.findIndex((s) => !s.done) === index ? 'next' : 'todo';
}

/** How many of a step's beats are ready, for the clips step. */
export function readyOf(beats: MakeBeat[]): string {
  return `${beats.filter((b) => b.ready).length} of ${beats.length} ready`;
}

/** Who makes the Reel, in a line, above the switch (CNT-39). */
export function makerLine(maker: 'cmokit' | 'edits'): string {
  return maker === 'cmokit' ? 'CMOKit puts this one together from your clips.' : 'You put this one together in Edits.';
}

/** Whether the card should look again soon: while CMOKit is making a video. */
export function rendering(making: Making): boolean {
  return making.steps.some((s) => s.render?.status === 'queued' || s.render?.status === 'rendering');
}
