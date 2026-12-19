// What CMOKit works out about an experiment rather than taking from the model (ADR-0056, CNT-34): the ISO
// week a plan is for, the day an experiment is read, each piece's value of its metric, whether the win bar
// was met, and the label that follows. The model writes the hypothesis and explains the result; these are
// arithmetic, so the server does them the same way every time.
import type { Boost, Design, Experiment, Goal, GoalResult, Piece } from './customer.ts';

const DAY = 86_400_000;

/** What a metric counts: the offer's goal, a number the person reports or Meta reads, or a rate of the Reel. */
export const COUNTS = [
  'goal',
  'shares',
  'saves',
  'likes',
  'comments',
  'follows',
  'link_clicks',
  'hook_rate',
  'completion_rate',
] as const;
export type Count = (typeof COUNTS)[number];
/** What a count is divided by: the reach, the dollars spent, or nothing (per piece). */
export const PERS = ['reach', 'dollar', 'piece'] as const;
export type Per = (typeof PERS)[number];
/** The counts that are already rates, so they are compared per piece and need no least number. */
export const RATES: readonly Count[] = ['hook_rate', 'completion_rate'];

export interface Metric {
  count: Count;
  per: Per;
}

/** What counts as a win, set before it starts: at least this many of the count, and this many times the next piece's value. */
export interface WinBar {
  at_least: number;
  times: number;
}

export type Label = 'finding' | 'lean' | 'too_early';

/** Whether the win bar was met, from each piece's numbers, and the label that follows. */
export interface Read {
  /** Each piece, with its name as people know it: its brief's title, or its id before it has one. */
  pieces: {
    id: string;
    name: string;
    value: number | null;
    count: number | null;
    tiebreakers: (number | null)[];
  }[];
  /** What is not in yet, such as "Hook H1's reach", which keeps the read too early. */
  missing: string[];
  /** The piece that leads on what decided the direction; null when nothing separates them. */
  leader: string | null;
  met: boolean;
  /** What decided the direction: the metric, or a tiebreaker when results were too few; null for none. */
  by: Metric | null;
  label: Label;
  /** The read in a sentence. */
  why: string;
}

/** The ISO week a day falls in, such as 2026-W49. */
export function isoWeek(day: string): string {
  const at = Date.parse(`${day.slice(0, 10)}T00:00:00Z`);
  const thursday = at + (3 - weekday(at)) * DAY;
  const year = new Date(thursday).getUTCFullYear();
  const january4 = Date.UTC(year, 0, 4);
  const first = january4 + (3 - weekday(january4)) * DAY;
  return `${year}-W${String(1 + Math.round((thursday - first) / (7 * DAY))).padStart(2, '0')}`;
}

/** The Monday and Sunday of an ISO week, as YYYY-MM-DD. */
export function weekDays(week: string): { from: string; to: string } {
  const [year, number] = week.split('-W').map(Number) as [number, number];
  const january4 = Date.UTC(year, 0, 4);
  const monday = january4 - weekday(january4) * DAY + (number - 1) * 7 * DAY;
  return { from: day(monday), to: day(monday + 6 * DAY) };
}

/** this or next, resolved from today; an ISO week as it is. */
export function resolveWeek(value: string, today: string): string | null {
  if (value === 'this') return isoWeek(today);
  if (value === 'next') return isoWeek(day(Date.parse(`${today}T00:00:00Z`) + 7 * DAY));
  return /^\d{4}-W(0[1-9]|[1-4]\d|5[0-3])$/.test(value) ? value : null;
}

/** When an experiment is read, by its vehicle, in words. */
export const READS: Record<Design['vehicle'], string> = {
  trial_reels: '3 days after its last piece is posted',
  tracked_link: '7 days after its last piece is posted',
  paid: 'the day after its last boost ends',
  page_change: '7 days after it starts',
};

/**
 * The day an experiment is read, or null until what sets it has happened: every piece posted, every
 * piece's boost approved, or for a page change, the start.
 */
export function readOn(experiment: Experiment, pieces: Piece[], boosts: Boost[]): string | null {
  if (!experiment.design || experiment.status === 'proposed') return null;
  const started = experiment.history.filter((h) => h.step === 'started').at(-1)?.at;
  switch (experiment.design.vehicle) {
    case 'page_change':
      return started ? day(Date.parse(started) + 7 * DAY) : null;
    case 'paid': {
      if (!pieces.length) return null;
      const ends = pieces.map((p) =>
        latest(boosts.filter((b) => b.piece === p.id && b.made?.ad).map((b) => b.end)),
      );
      return ends.every((end) => end !== null)
        ? day(Math.max(...ends.map((end) => Date.parse(end!))) + DAY)
        : null;
    }
    default: {
      if (!pieces.length) return null;
      const posted = pieces.map((p) => latest(p.posts.map((post) => post.at)));
      if (posted.some((at) => at === null)) return null;
      const after = experiment.design.vehicle === 'trial_reels' ? 3 : 7;
      return day(Math.max(...posted.map((at) => Date.parse(at!))) + after * DAY);
    }
  }
}

/** A piece's count of its goal's result, or null where nothing is counted yet. */
export function goalResult(
  result: GoalResult,
  piece: Piece,
  joins: Map<string, number>,
): number | null {
  switch (result) {
    case 'joins':
      return joins.get(piece.id) ?? 0;
    case 'registrations':
      return piece.results?.registrations ?? null;
    case 'ticket_revenue':
      return piece.results ? (piece.results.revenue?.amount ?? 0) : null;
    default:
      return piece.reported[result] ?? null;
  }
}

/** What a piece's value of a metric is read from. */
export interface Counted {
  goal: Goal | null;
  /** Waitlist joins by the piece they came from. */
  joins: Map<string, number>;
  boosts: Boost[];
}

/** A piece as people know it: its brief's title, or its id before it has a brief. */
export const named = (piece: Piece): string => piece.brief?.title ?? piece.id;

/** A piece's value of a metric, its count, and what is missing when either can't be worked out. */
export function measure(
  metric: Metric,
  piece: Piece,
  counted: Counted,
): { value: number | null; count: number | null; missing: string | null } {
  const ran = counted.boosts.filter((b) => b.piece === piece.id && b.results);
  const sum = (pick: (b: Boost) => number) =>
    ran.length ? ran.reduce((total, b) => total + pick(b), 0) : null;
  let count: number | null;
  switch (metric.count) {
    case 'goal':
      count = counted.goal ? goalResult(counted.goal.result, piece, counted.joins) : null;
      break;
    case 'link_clicks':
      count =
        metric.per === 'dollar'
          ? sum((b) => b.results!.link_clicks)
          : (piece.reported.link_clicks ?? sum((b) => b.results!.link_clicks));
      break;
    case 'hook_rate': {
      const skip = piece.reported.skip_rate;
      count = skip === undefined ? null : round(1 - (skip > 1 ? skip / 100 : skip));
      break;
    }
    case 'completion_rate': {
      const watched = piece.reported.average_watch_seconds;
      const length = piece.brief?.seconds ?? null;
      count = watched === undefined || !length ? null : round(watched / length);
      break;
    }
    default:
      count = piece.reported[metric.count] ?? null;
  }
  if (count === null)
    return {
      value: null,
      count: null,
      missing: `${named(piece)}'s ${countWords(metric.count, counted.goal)}`,
    };
  let whole: number | null;
  switch (metric.per) {
    case 'reach':
      whole = piece.reported.reach ?? sum((b) => b.results!.reach);
      break;
    case 'dollar':
      whole = sum((b) => b.results!.spend);
      break;
    default:
      whole = 1;
  }
  if (!whole)
    return {
      value: null,
      count,
      missing: `${named(piece)}'s ${metric.per === 'dollar' ? 'spend' : 'reach'}`,
    };
  return { value: round(count / whole), count, missing: null };
}

/**
 * Whether an experiment's win bar was met, from its pieces' numbers, and the label it gets: a finding
 * when the design said so and the bar was met; a lean when the bar was met on a directional read, or when
 * results were too few and a tiebreaker chose the direction; too early when numbers are missing or nothing
 * separates the pieces. Null when there are fewer than two pieces to compare.
 */
export function judge(design: Design, pieces: Piece[], counted: Counted): Read | null {
  if (pieces.length < 2) return null;
  const { metric, win_bar: bar, tiebreakers } = design;
  const main = pieces.map((p) => measure(metric, p, counted));
  const rows: Read['pieces'] = pieces.map((p, i) => ({
    id: p.id,
    name: named(p),
    value: main[i]!.value,
    count: main[i]!.count,
    tiebreakers: [],
  }));
  const missing = main.flatMap((m) => (m.missing ? [m.missing] : []));
  const read = (fields: Omit<Read, 'pieces' | 'missing'>): Read => ({
    pieces: rows,
    missing,
    ...fields,
  });
  const words = metricWords(metric, counted.goal);
  if (missing.length) {
    // When every piece lacks the same number, say it once rather than piece by piece.
    const lacking = main.map((m, i) => m.missing?.slice(`${named(pieces[i]!)}'s `.length));
    const same = lacking.every((what) => what && what === lacking[0]);
    return read({
      leader: null,
      met: false,
      by: null,
      label: 'too_early',
      why: same
        ? `Too early: no piece's ${lacking[0]} is in yet.`
        : `Too early: ${list(missing)} ${missing.length === 1 ? 'is' : 'are'} not in yet.`,
    });
  }

  const values = main.map((m) => m.value!);
  const top = ahead(values, bar.times);
  const rate = RATES.includes(metric.count);
  const leader = top === null ? null : pieces[top]!.id;
  const enough = rate || (top !== null && main[top]!.count! >= bar.at_least);
  if (top !== null && enough) {
    const label = design.certainty === 'finding' ? 'finding' : 'lean';
    return read({
      leader,
      met: true,
      by: metric,
      label,
      why: `${named(pieces[top]!)} met the win bar on ${words}, so it is ${label === 'finding' ? 'a finding' : 'a lean, since the read is directional'}.`,
    });
  }
  const few = !rate && main.every((m) => m.count! < bar.at_least);
  if (!few)
    return read({
      leader: null,
      met: false,
      by: null,
      label: 'too_early',
      why: `Too early: nothing separates the pieces by ${bar.times} times on ${words}.`,
    });

  for (const [i, tiebreaker] of tiebreakers.entries()) {
    const measured = pieces.map((p) => measure(tiebreaker, p, counted));
    measured.forEach((m, j) => {
      rows[j]!.tiebreakers[i] = m.value;
    });
    const gaps = measured.flatMap((m) => (m.missing ? [m.missing] : []));
    if (gaps.length) {
      missing.push(...gaps);
      return read({
        leader: null,
        met: false,
        by: null,
        label: 'too_early',
        why: `Too early: every piece has fewer than ${bar.at_least} ${countWords(metric.count, counted.goal)}, and ${list(gaps)} ${gaps.length === 1 ? 'is' : 'are'} not in for the tiebreaker.`,
      });
    }
    const first = ahead(
      measured.map((m) => m.value!),
      bar.times,
    );
    if (first !== null) {
      const by = pieces[first]!.id;
      return read({
        leader: by,
        met: false,
        by: tiebreaker,
        label: 'lean',
        why: `Every piece has fewer than ${bar.at_least} ${countWords(metric.count, counted.goal)}, so the tiebreaker ${metricWords(tiebreaker, counted.goal)} chose ${named(pieces[first]!)}: a lean.`,
      });
    }
  }
  return read({
    leader: null,
    met: false,
    by: null,
    label: 'too_early',
    why: `Too early: every piece has fewer than ${bar.at_least} ${countWords(metric.count, counted.goal)}, and no tiebreaker separates them.`,
  });
}

/** The index of the value that leads the next by at least times, or null when none does. */
function ahead(values: number[], times: number): number | null {
  const order = values.map((value, i) => ({ value, i })).sort((a, b) => b.value - a.value);
  const [first, second] = order as [{ value: number; i: number }, { value: number; i: number }];
  if (first.value <= 0 || first.value === second.value) return null;
  return second.value === 0 || first.value >= times * second.value ? first.i : null;
}

/** A count in words, as Instagram and the brand's goal name it. */
export function countWords(count: Count, goal: Goal | null): string {
  switch (count) {
    case 'goal':
      return goal ? goal.result.replace('_', ' ') : "the goal's results";
    case 'shares':
      return 'sends';
    case 'link_clicks':
      return 'link taps';
    case 'hook_rate':
      return 'hook rate';
    case 'completion_rate':
      return 'completion rate';
    default:
      return count;
  }
}

/** A metric in words, such as joins per dollar. */
export function metricWords(metric: Metric, goal: Goal | null): string {
  return `${countWords(metric.count, goal)}${metric.per === 'piece' ? '' : ` per ${metric.per}`}`;
}

/** A win bar in words, such as at least 3 joins and 1.5 times the next piece's joins per dollar. */
export function winBarWords(bar: WinBar, metric: Metric, goal: Goal | null): string {
  const times = `${bar.times} times the next piece's ${metricWords(metric, goal)}`;
  return RATES.includes(metric.count)
    ? times
    : `at least ${bar.at_least} ${countWords(metric.count, goal)} and ${times}`;
}

/** What an experiment's design says, in words, for the card and the model. */
export function designWords(design: Design, goal: Goal | null) {
  return {
    metric: metricWords(design.metric, goal),
    win_bar: winBarWords(design.win_bar, design.metric, goal),
    tiebreakers: design.tiebreakers.map((t) => metricWords(t, goal)),
    reads: READS[design.vehicle],
  };
}

/**
 * A design's metric, win bar and tiebreakers from their earlier written form, for records kept before
 * CMOKit checked them: per dollar or per reach and the count named, at least N and M times; what can't
 * be read keeps the content skill's defaults.
 */
export function fromWritten(
  written: { metric: string; win_bar: string; tiebreakers: string[] },
  vehicle: Design['vehicle'],
  goal: Goal | null,
) {
  const per = (words: string, fallback: Per): Per =>
    /per dollar|per \$/i.test(words) ? 'dollar' : /per reach/i.test(words) ? 'reach' : fallback;
  const base: Per = vehicle === 'paid' ? 'dollar' : 'reach';
  const count = (words: string): Count | null => {
    if (/hook rate|skip/i.test(words)) return 'hook_rate';
    if (/completion/i.test(words)) return 'completion_rate';
    if (/link (taps|clicks)/i.test(words)) return 'link_clicks';
    if (goal && new RegExp(goal.result.replace('_', '.'), 'i').test(words)) return 'goal';
    if (/sends|shares/i.test(words)) return 'shares';
    for (const name of ['saves', 'likes', 'comments', 'follows'] as const)
      if (new RegExp(name, 'i').test(words)) return name;
    return null;
  };
  const metricOf = (words: string): Metric | null => {
    const found = count(words);
    return found ? { count: found, per: RATES.includes(found) ? 'piece' : per(words, base) } : null;
  };
  const metric = metricOf(written.metric) ?? { count: goal ? 'goal' : 'shares', per: base };
  const least = /at least (\d+)/i.exec(written.win_bar);
  const times = /(\d+(?:\.\d+)?)\s*(?:times|x\b)/i.exec(written.win_bar);
  return {
    metric,
    win_bar: { at_least: least ? Number(least[1]) : 3, times: times ? Number(times[1]) : 1.5 },
    tiebreakers: written.tiebreakers.map(metricOf).filter((m): m is Metric => m !== null),
  };
}

function latest(times: string[]): string | null {
  return times.length ? times.reduce((a, b) => (a > b ? a : b)) : null;
}

function weekday(at: number): number {
  return (new Date(at).getUTCDay() + 6) % 7;
}

function day(at: number): string {
  return new Date(at).toISOString().slice(0, 10);
}

function round(value: number): number {
  return Math.round(value * 10_000) / 10_000;
}

function list(items: string[]): string {
  return items.length < 3
    ? items.join(' and ')
    : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;
}
