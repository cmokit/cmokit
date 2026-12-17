// The make card's view of a piece's steps (ADR-0049, CNT-17), kept apart from the card so a test reads
// it: which step to show first, where the person is, and how far along they are.
import type { BoostGoal, BoostOptions } from '../../src/customer.ts';
import { host } from '../boost/view.ts';
import type { Making, MakeBeat, MakeStep } from '../../src/make.ts';

export type { BoostOptions } from '../../src/customer.ts';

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

/** Whether Next leaves a step: not the render step until its video is made, as the clips, text and voice stand. */
export function onward(step: MakeStep): boolean {
  return !step.render || !!step.done;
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


/** What boost_options answers, or undefined for anything else. */
export const boostOptionsOf = (data: unknown): BoostOptions | undefined => {
  const value = data as Partial<BoostOptions> | undefined;
  return value?.piece && typeof value.ready === 'boolean' ? value as BoostOptions : undefined;
};

/** The boost form's fields as the person fills them in. */
export interface BoostForm {
  goal: BoostGoal;
  budget: string; per: 'day' | 'total'; end: string; audience: string; spendLimit: string;
  /** The special ad category the post is about, or '' for none. */
  category: '' | 'HOUSING' | 'EMPLOYMENT' | 'FINANCIAL_PRODUCTS_SERVICES' | 'ISSUES_ELECTIONS_POLITICS';
}

export const CATEGORIES = [
  { value: 'HOUSING', label: 'Housing' }, { value: 'EMPLOYMENT', label: 'Jobs' },
  { value: 'FINANCIAL_PRODUCTS_SERVICES', label: 'Credit or financial products' }, { value: 'ISSUES_ELECTIONS_POLITICS', label: 'Politics, elections or social issues' },
] as const;

/** Each goal the form offers, by the name it shows: where visits and messages send people. */
export function goalName(options: Extract<BoostOptions, { ready: true }>, goal: BoostGoal): string {
  if (goal === 'visits' && options.link) return `Visits to ${host(options.link)}`;
  if (goal === 'messages') return `Messages to @${options.instagram}`;
  return 'Engagement on the post';
}

export const AUDIENCE_NAMES: Record<string, string> = { primary: 'Main audience', secondary: 'Second audience' };

/** The form's starting values: the offer's goal, no budget yet, a day's, ending a week out, at the first audience. */
export const boostFormOf = (options: Extract<BoostOptions, { ready: true }>): BoostForm =>
  ({ goal: options.goal, budget: '', per: 'day', end: options.end, audience: options.audiences[0] ?? 'primary', spendLimit: '', category: '' });

/** The earliest end the form takes, as YYYY-MM-DD: a daily budget runs more than a day, so two days out; else tomorrow. */
export function earliestEnd(per: BoostForm['per'], today: Date = new Date()): string {
  const at = new Date(today.getTime() + (per === 'day' ? 2 : 1) * 86_400_000);
  return at.toISOString().slice(0, 10);
}

/**
 * What boost_propose is sent from the form, or why the form can't propose yet, in a few words for the
 * card: every value boostPropose would otherwise refuse is checked here first.
 */
export function boostArgs(options: Extract<BoostOptions, { ready: true }>, form: BoostForm, today: Date = new Date()): { args: Record<string, unknown> } | { missing: string } {
  const budget = Number(form.budget);
  if (!form.budget.trim() || !(budget > 0)) return { missing: 'Give a budget.' };
  if (!form.end || form.end < earliestEnd(form.per, today)) {
    return { missing: form.per === 'day' ? 'A daily budget needs an end at least two days out.' : 'Give an end from tomorrow on.' };
  }
  const limit = Number(form.spendLimit);
  if (options.spend_limit === null && (!form.spendLimit.trim() || !(limit > 0))) return { missing: 'Give the ad account a spend limit.' };
  return {
    args: {
      platform: 'meta', piece: options.piece, post: options.post, goal: form.goal,
      ...(options.experiment ? { experiment: options.experiment } : {}),
      budget, per: form.per, end: form.end, audience: form.audience,
      special_ad_categories: form.category ? [form.category] : [],
      ...(options.spend_limit === null ? { spend_limit: limit } : {}),
    },
  };
}
