// The make card's view of a piece's steps (ADR-0049, CNT-17), kept apart from the card so a test reads
// it: which step to show first, where the person is, and how far along they are.
import type { BoostGoal, BoostOptions } from '../../src/customer.ts';
import { host } from '../boost/view.ts';
import type { Making, MakeBeat, MakeRender, MakeStep } from '../../src/make.ts';

export type { BoostOptions } from '../../src/customer.ts';

export type {
  Making,
  MakeBeat,
  MakeChange,
  MakeItem,
  MakeRender,
  MakeStep,
} from '../../src/make.ts';

/** What piece_make and piece_step answer, or undefined for anything else. */
export const makingOf = (data: unknown): Making | undefined => {
  const value = data as Partial<Making> | undefined;
  return value?.piece?.id && Array.isArray(value.steps) ? (value as Making) : undefined;
};

/**
 * The steps while the brief waits for approval again: the brief first, with how many changes wait, then
 * each step not optional; null when the make card is not paused.
 */
export function pausedSteps(making: Making): { title: string; done: boolean; paused: boolean }[] {
  const left = making.paused?.waiting ?? 0;
  return [
    {
      title: `Brief: ${left} ${left === 1 ? 'change' : 'changes'} to approve`,
      done: false,
      paused: true,
    },
    ...making.steps
      .filter((s) => !s.optional)
      .map((s) => ({ title: s.title, done: !!s.done, paused: false })),
  ];
}

/** The step to show: the first not done, or the last once all are. */
export function firstShown(making: Making): number {
  const next = making.steps.findIndex((s) => !s.done);
  return next >= 0 ? next : Math.max(making.steps.length - 1, 0);
}

const KINDS = { reel: 'Reel', carousel: 'Carousel', photo: 'Photo post', story: 'Story' } as const;

/** The piece in a line: its kind, the offer it promotes and its experiment, if any. */
export function about(making: Making): string {
  const { kind, offer, experiment } = making.piece;
  return `${KINDS[kind]} for ${offer}${experiment ? `, ${experiment}` : ''}`;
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
  return maker === 'cmokit'
    ? 'CMOKit puts this one together from your clips.'
    : 'You put this one together in Edits.';
}

/** Whether the card should look again soon: while CMOKit is making a video. */
function rendering(making: Making): boolean {
  return making.steps.some(
    (s) => s.render?.status === 'queued' || s.render?.status === 'rendering',
  );
}

/** Whether a post to Instagram is under way: asked for on Post now, and not yet up or failed. */
function posting(making: Making): boolean {
  return making.posting?.status === 'queued' || making.posting?.status === 'posting';
}

/** Whether the card should look again soon: while CMOKit makes the video or posts it. */
export const working = (making: Making): boolean => rendering(making) || posting(making);

/** The render step's view, on a Reel CMOKit makes. */
export const renderOf = (making: Making): MakeRender | undefined =>
  making.steps.find((s) => s.render)?.render;

/** Where the Reel stands, in the card's badge, or null where the steps say it all. */
export function badgeOf(making: Making, editing = false): string | null {
  if (editing) return 'Editing';
  if (making.piece.status === 'posted') return 'Posted';
  const render = renderOf(making);
  if (render?.status === 'queued' || render?.status === 'rendering') return 'Making the video';
  if (render?.status === 'ready') return 'Video ready';
  return null;
}

/** The line under the render step while CMOKit makes the video, so the person knows they need not wait. */
export const WAITING = "It shows here when it's ready. You can leave; it keeps going.";

/** What comes once the video is made: watching it, then each step after the render step. */
export function thenOf(making: Making): string[] {
  const at = making.steps.findIndex((s) => s.render);
  if (at < 0) return [];
  return ['Watch it, and change it if you like', ...making.steps.slice(at + 1).map((s) => s.title)];
}

/**
 * Whether the post step shows the videos to post from the card: a Reel CMOKit made, its video ready, and
 * not yet posted. It then shows Post to Instagram once Instagram is connected, Save video, Change and
 * Finish in Edits, and leaves the steps to paste the caption to Finish in Edits.
 */
export function postsHere(making: Making): boolean {
  return (
    renderOf(making)?.status === 'ready' && (making.piece.status !== 'posted' || !!making.replace)
  );
}

/** Where a posted Reel stands, for Claude: posted, its new video replacing it, or a Reel left up. */
function postedContext(name: string, making: Making): string {
  if (posting(making))
    return `${name}'s new video is being posted to Instagram now, in place of the Reel already up. The make card shows it once it is up.`;
  if (making.still_up?.length)
    return `${name}'s new video is posted, but Instagram did not delete the Reel it replaced, so that one is still up. The person can delete it in Instagram.`;
  if (making.replace)
    return making.replace.boosted
      ? `${name} is posted, and its new video can't replace the Reel on Instagram while a boost runs on it. The person stops the boost first.`
      : `${name} is posted, and its new video is newer than the Reel on Instagram. The person can tap Replace on Instagram on the make card, which posts it and deletes the old Reel.`;
  return `${name} is posted. The make card shows the post; next is any step after posting.`;
}

/** A post's day as the card names it, such as Dec 18. */
export const dayOf = (at: string): string =>
  new Date(at).toLocaleDateString('en', { month: 'short', day: 'numeric' });

/** Days in a sentence: Dec 18, Dec 18 and Dec 23, or Dec 16, Dec 18, and Dec 23. */
export function daysOf(ats: string[]): string {
  const days = ats.map(dayOf);
  if (days.length < 3) return days.join(' and ');
  return `${days.slice(0, -1).join(', ')}, and ${days.at(-1)}`;
}

/**
 * What the card says on a posted Reel whose new video replaces it (ADR-0028): the line on the post step,
 * what Replace now does and what the Reels it replaces lose, or why a running boost stops it.
 */
export function replaceSaid(
  making: Making,
): { line: string; does: string; loses: string[]; boosted: string | null } | null {
  const replace = making.replace;
  if (!replace) return null;
  const ats = replace.posts.map((p) => p.at);
  const one = ats.length === 1;
  const reels = `The ${daysOf(ats)} ${one ? 'Reel' : 'Reels'}`;
  const handle = making.instagram ? handleOf(making.instagram) : 'your Instagram';
  return {
    line: `Posted ${dayOf(ats.at(-1) ?? '')}. This video is newer than the one on Instagram.`,
    does: `Posts this video to ${handle} as a new Reel, then deletes the ${one ? 'Reel' : 'Reels'} you posted ${daysOf(ats)}.`,
    loses: [
      `${reels}${one ? "'s" : "'"} views, likes, comments, shares, and saves go with ${one ? 'it' : 'them'}.`,
      `Links to the ${daysOf(ats)} ${one ? 'Reel' : 'Reels'} stop working.`,
      `CMOKit keeps ${one ? 'its' : 'their'} numbers in this Reel's results, and your tracked link stays the same.`,
    ],
    boosted: replace.boosted
      ? `The ${dayOf(replace.boosted.at)} Reel is in a running boost, so it can't be replaced. Stop the boost first, then replace it.`
      : null,
  };
}

/** The post step's line once a post replaced older Reels: when it went up and which it replaced. */
export function replacedLine(making: Making): string | null {
  const replaced = making.replaced;
  if (!replaced?.length || !making.piece.posted) return null;
  return `Posted ${dayOf(making.piece.posted)}. It replaced the ${replaced.length === 1 ? 'Reel' : 'Reels'} from ${daysOf(replaced)}.`;
}

/** What the card says of Reels a post replaced that Instagram did not delete, with a button to each. */
export function stillUpSaid(
  making: Making,
): { text: string; open: { label: string; link: string }[] } | null {
  const up = making.still_up;
  if (!up?.length) return null;
  const one = up.length === 1;
  const days = daysOf(up.map((p) => p.at));
  return {
    text: `The new Reel is up. The ${days} ${one ? "Reel couldn't be deleted, so it's" : "Reels couldn't be deleted, so they're"} still on Instagram. You can delete ${one ? 'it' : 'them'} there.`,
    open: up.flatMap((p) =>
      p.link ? [{ label: `Open the ${dayOf(p.at)} Reel`, link: p.link }] : [],
    ),
  };
}

/** The caption the Reel posts with, as the brief has it, or null when it has none. */
export function captionOf(making: Making): string | null {
  return renderOf(making)?.items.find((i) => i.label === 'Caption')?.copy ?? null;
}

/** Instagram's limit on a caption, in characters. */
export const CAPTION_MAX = 2200;

/** What piece_caption is sent from the caption edit, or why it can't be saved yet. */
export function captionArgs(
  id: string,
  text: string,
): { args: { id: string; caption: string } } | { missing: string } {
  const caption = text.trim();
  if (!caption) return { missing: 'Give it a caption.' };
  if (caption.length > CAPTION_MAX) return { missing: `Keep it to ${CAPTION_MAX} characters.` };
  return { args: { id, caption } };
}

/** The account a Reel posts to, as the card names it. */
export const handleOf = (instagram: string): string => `@${instagram.replace(/^@/, '')}`;

/**
 * Where the Reel stands, for Claude (ADR-0049): the card says it to Claude whenever it changes, so
 * Claude answers from it when the person writes. Plain words, no ids.
 */
export function contextOf(making: Making): string {
  const name = `"${making.piece.title}"`;
  const render = renderOf(making);
  if (making.piece.status === 'posted') return postedContext(name, making);
  if (posting(making))
    return `${name} is being posted to Instagram now. The make card shows it once it is up.`;
  if (making.posting?.status === 'failed') {
    return `Posting ${name} to Instagram did not work: ${making.posting.error ?? 'no reason given'}. The person can tap Post to Instagram again on the make card.`;
  }
  if (!render) return `${name} is approved. The make card lists the steps to make and post it.`;
  switch (render.status) {
    case 'queued':
    case 'rendering':
      return `CMOKit is making the video for ${name}. It shows on the make card when it is ready.`;
    case 'ready':
      return `The video for ${name} is ready on the make card. The person watches it there, then taps Post to Instagram, or Change if something is off.`;
    case 'stale':
      return `The clips, text or voice of ${name} changed since its video was made. The person taps Make it again on the make card.`;
    case 'failed':
      return `The video for ${name} did not render: ${render.error ?? 'no reason given'}. The person taps Make it again on the make card.`;
    default:
      return `${name} is approved. The make card shows what is left before CMOKit can make the video.`;
  }
}

/** What boost_options answers, or undefined for anything else. */
export const boostOptionsOf = (data: unknown): BoostOptions | undefined => {
  const value = data as Partial<BoostOptions> | undefined;
  return value?.piece && typeof value.ready === 'boolean' ? (value as BoostOptions) : undefined;
};

/** The boost form's fields as the person fills them in. */
export interface BoostForm {
  goal: BoostGoal;
  budget: string;
  per: 'day' | 'total';
  end: string;
  audience: string;
  spendLimit: string;
  /** The special ad category the post is about, or '' for none. */
  category:
    '' | 'HOUSING' | 'EMPLOYMENT' | 'FINANCIAL_PRODUCTS_SERVICES' | 'ISSUES_ELECTIONS_POLITICS';
}

export const CATEGORIES = [
  { value: 'HOUSING', label: 'Housing' },
  { value: 'EMPLOYMENT', label: 'Jobs' },
  { value: 'FINANCIAL_PRODUCTS_SERVICES', label: 'Credit or financial products' },
  { value: 'ISSUES_ELECTIONS_POLITICS', label: 'Politics, elections or social issues' },
] as const;

/** Each goal the form offers, by the name it shows: where visits and messages send people. */
export function goalName(options: Extract<BoostOptions, { ready: true }>, goal: BoostGoal): string {
  if (goal === 'visits' && options.link) return `Visits to ${host(options.link)}`;
  if (goal === 'messages') return `Messages to @${options.instagram}`;
  return 'Engagement on the post';
}

export const AUDIENCE_NAMES: Record<string, string> = {
  primary: 'Main audience',
  secondary: 'Second audience',
};

/** The form's starting values: the offer's goal, no budget yet, a day's, ending a week out, at the first audience. */
export const boostFormOf = (options: Extract<BoostOptions, { ready: true }>): BoostForm => ({
  goal: options.goal,
  budget: '',
  per: 'day',
  end: options.end,
  audience: options.audiences[0] ?? 'primary',
  spendLimit: '',
  category: '',
});

/** The earliest end the form takes, as YYYY-MM-DD: a daily budget runs more than a day, so two days out; else tomorrow. */
export function earliestEnd(per: BoostForm['per'], today: Date = new Date()): string {
  const at = new Date(today.getTime() + (per === 'day' ? 2 : 1) * 86_400_000);
  return at.toISOString().slice(0, 10);
}

/**
 * What boost_propose is sent from the form, or why the form can't propose yet, in a few words for the
 * card: every value boostPropose would otherwise refuse is checked here first.
 */
export function boostArgs(
  options: Extract<BoostOptions, { ready: true }>,
  form: BoostForm,
  today: Date = new Date(),
): { args: Record<string, unknown> } | { missing: string } {
  const budget = Number(form.budget);
  if (!form.budget.trim() || !(budget > 0)) return { missing: 'Give a budget.' };
  if (!form.end || form.end < earliestEnd(form.per, today)) {
    return {
      missing:
        form.per === 'day'
          ? 'A daily budget needs an end at least two days out.'
          : 'Give an end from tomorrow on.',
    };
  }
  const limit = Number(form.spendLimit);
  if (options.spend_limit === null && (!form.spendLimit.trim() || !(limit > 0)))
    return { missing: 'Give the ad account a spend limit.' };
  return {
    args: {
      platform: 'meta',
      // A paid test is proposed whole, by its experiment alone, so each of its posts is boosted alike (ADR-0090).
      ...(options.test
        ? { experiment: options.test.experiment }
        : {
            piece: options.piece,
            post: options.post,
            ...(options.experiment ? { experiment: options.experiment } : {}),
          }),
      goal: form.goal,
      budget,
      per: form.per,
      end: form.end,
      audience: form.audience,
      special_ad_categories: form.category ? [form.category] : [],
      ...(options.spend_limit === null ? { spend_limit: limit } : {}),
    },
  };
}

/**
 * What the post step says of a paid test's piece (ADR-0090): that its posts are boosted together, and
 * how many are posted, or that all are and the test can be proposed.
 */
export function testSaid(
  test: NonNullable<Making['test']>,
  kind: Making['piece']['kind'],
): { title: string; text: string; next: string | null; ready: boolean } {
  const posts = kind === 'reel' ? 'Reels' : 'posts';
  const ready = test.posted >= test.of;
  return ready
    ? {
        title: `All ${test.of} ${posts} in ${test.experiment} are posted`,
        text: `Boost them together as one test. Each gets the budget and dates you set, and Meta shows each person only one of them.`,
        next: null,
        ready,
      }
    : {
        title: `Part of the paid test ${test.experiment}`,
        text: `Its ${test.of} ${posts} are boosted together, with the same budget and dates, once all ${test.of} are posted. ${test.posted} of ${test.of} ${test.posted === 1 ? 'is' : 'are'} posted.`,
        next: test.next ? `Next: post ${test.next}.` : null,
        ready,
      };
}

/** The most a paid test's boosts can spend together, as the form has them, or null before it has a budget and end. */
export function testMost(
  options: Extract<BoostOptions, { ready: true }>,
  form: BoostForm,
  today: Date = new Date(),
): number | null {
  const budget = Number(form.budget);
  const end = Date.parse(`${form.end}T00:00:00Z`);
  if (!options.test || !(budget > 0) || Number.isNaN(end)) return null;
  const days = Math.ceil((end - today.getTime()) / 86_400_000);
  if (days < 1) return null;
  const each = form.per === 'day' ? budget * days : budget;
  return Math.round(each * options.test.of * 100) / 100;
}
