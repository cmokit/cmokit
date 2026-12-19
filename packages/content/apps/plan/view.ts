// The plan card's view of a week's plan or one experiment (ADR-0049, ADR-0056, CNT-34), kept apart from
// the card so a test reads it: the heading, each experiment's state and design as labelled lines, the
// read of its win bar once it runs, the pieces with their briefs, what Approve the week approves, and
// what Start or Approve the week sends.
import type { ExperimentShown, Plan } from '../../src/customer.ts';

export type { ExperimentShown, Plan } from '../../src/customer.ts';

/** What plan_show, experiment_show and experiments_start answer, or undefined for anything else. */
export const planOf = (data: unknown): Plan | undefined => {
  const value = data as Partial<Plan> | undefined;
  return Array.isArray(value?.experiments) &&
    Array.isArray(value?.pieces) &&
    typeof value?.seen === 'string'
    ? (value as Plan)
    : undefined;
};

const day = (at: string) =>
  new Date(`${at.length === 10 ? `${at}T12:00:00Z` : at}`).toLocaleDateString('en', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
const shortDay = (at: string) =>
  new Date(`${at}T12:00:00Z`).toLocaleDateString('en', { month: 'short', day: 'numeric' });

/** The card's heading: the week's dates, or the one experiment's id. */
export function heading(plan: Plan): string {
  if (plan.week) return `Plan for ${shortDay(plan.week.from)} to ${shortDay(plan.week.to)}`;
  return plan.experiments[0] ? `Experiment ${plan.experiments[0].id}` : 'Experiment';
}

/** The plan in a line: how many pieces and experiments, and how many wait to start. */
export function about(plan: Plan): string {
  const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  const parts = [count(plan.pieces.length, 'piece', 'pieces')];
  if (plan.week) parts.push(count(plan.experiments.length, 'experiment', 'experiments'));
  return `${parts.join(', ')}${plan.week ? `, week ${plan.week.id.split('-W')[1]}` : ''}`;
}

/** Where an experiment stands: waiting to start, being designed, running, read, concluded or abandoned. */
export function state(experiment: ExperimentShown): {
  text: string;
  variant: 'accent' | 'quiet' | 'problem';
} {
  switch (experiment.status) {
    case 'proposed':
      return experiment.design
        ? { text: 'To start', variant: 'quiet' }
        : { text: 'Being designed', variant: 'quiet' };
    case 'running':
      if (experiment.result) return { text: LABELS[experiment.result.label], variant: 'accent' };
      return experiment.due
        ? { text: 'Read due', variant: 'accent' }
        : { text: 'Running', variant: 'accent' };
    case 'concluded':
      return { text: 'Concluded', variant: 'quiet' };
    default:
      return { text: 'Abandoned', variant: 'problem' };
  }
}

const capital = (text: string): string => `${text[0]!.toUpperCase()}${text.slice(1)}`;

const LABELS = { finding: 'Finding', lean: 'Lean', too_early: 'Too early' } as const;

export interface Fact {
  label: string;
  value: string;
}

/** When it is read, in a line: the day once it is set, or what sets it. */
export function readLine(experiment: ExperimentShown): string | null {
  if (experiment.read_on) return day(experiment.read_on);
  return experiment.words
    ? `${experiment.words.reads[0]!.toUpperCase()}${experiment.words.reads.slice(1)}`
    : null;
}

/** An experiment's design as labelled lines, leaving out what it does not say. */
export function facts(experiment: ExperimentShown): Fact[] {
  const d = experiment.design;
  const w = experiment.words;
  const read = readLine(experiment);
  const lines: (Fact | null)[] = [
    d ? { label: 'Changes', value: d.variable } : null,
    d ? { label: 'Holds', value: d.held } : null,
    w ? { label: 'Judged by', value: w.metric } : null,
    d ? { label: 'Predicts', value: d.prediction } : null,
    w ? { label: 'Wins with', value: w.win_bar } : null,
    w && w.tiebreakers.length ? { label: 'Then by', value: w.tiebreakers.join(', then ') } : null,
    read ? { label: 'Read', value: read } : null,
    d ? { label: 'Can detect', value: d.detects } : null,
    d
      ? {
          label: 'Certainty',
          value:
            d.certainty === 'finding'
              ? 'A finding, if the numbers support one'
              : 'Directional: a win is a lean',
        }
      : null,
  ];
  return lines.filter((l): l is Fact => l !== null);
}

/** The read of its win bar, once it runs: the label and why, and each piece's value. */
export function readOf(
  experiment: ExperimentShown,
): { label: string; why: string; pieces: string[] } | null {
  const read = experiment.read;
  if (!read) return null;
  return {
    label: LABELS[read.label],
    // The card shows the label ahead of why, so a why that opens with it does not say it twice.
    why: read.why.startsWith(`${LABELS[read.label]}: `)
      ? capital(read.why.slice(LABELS[read.label].length + 2))
      : read.why,
    pieces: read.pieces.map(
      (p) =>
        `${p.name}${p.id === read.leader ? ' (leads)' : ''}: ${p.value === null ? 'not in yet' : String(p.value)}`,
    ),
  };
}

const KINDS = { reel: 'Reel', carousel: 'Carousel', photo: 'Photo post', story: 'Story' } as const;

/** A piece in a line: its title or kind, the offer it promotes and where it stands. */
export function pieceLine(piece: Plan['pieces'][number]): string {
  return `${piece.title ?? `${KINDS[piece.kind]} ${piece.id}`} · ${KINDS[piece.kind]} for ${piece.offer_name}${piece.audience === 'secondary' ? ', secondary audience' : ''} · ${piece.status}`;
}

/** The pieces of the plan that test no experiment shown, under their own heading. */
export const plainPieces = (plan: Plan) =>
  plan.pieces.filter((p) => !p.experiment || !plan.experiments.some((e) => e.id === p.experiment));

/**
 * The button for what waits: Approve the week for a week's plan with an experiment to start or a brief
 * to approve, Start for one experiment to start; null with nothing waiting.
 */
export function action(plan: Plan): { label: string; busy: string } | null {
  if (plan.week)
    return plan.waiting.experiments.length || plan.waiting.briefs.length
      ? { label: 'Approve the week', busy: 'Approving…' }
      : null;
  return plan.waiting.experiments.length ? { label: 'Start', busy: 'Starting…' } : null;
}

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const names = (ids: string[]) =>
  ids.length < 3 ? ids.join(' and ') : `${ids.slice(0, -1).join(', ')}, and ${ids.at(-1)}`;

/** What Approve the week does, in a line, above the button: what it starts and approves, and what it leaves. */
export function approveLine(plan: Plan): string | null {
  if (!plan.week || !action(plan)) return null;
  const { experiments, briefs } = plan.waiting;
  const does = [
    experiments.length ? `starts ${names(experiments)}` : null,
    briefs.length
      ? `approves ${briefs.length === 1 ? 'the brief' : `all ${briefs.length} briefs`} shown`
      : null,
  ].filter((part): part is string => part !== null);
  const undrafted = plan.pieces.filter((p) => !p.brief).length;
  const left = undrafted
    ? ` ${count(undrafted, 'piece has', 'pieces have')} no brief yet, to approve once drafted.`
    : '';
  return `Approve the week ${does.join(' and ')}.${left}`;
}

/** What Start calls experiments_start with: the experiment waiting, as the card shows it. */
export const startArguments = (plan: Plan) => ({ ids: plan.waiting.experiments, seen: plan.seen });

/** What Approve the week calls plan_approve with: the week and the fingerprint of what the card shows. */
export const approveArguments = (plan: Plan) => ({ week: plan.week!.id, seen: plan.seen });

/**
 * Who last started or approved what the card shows, and when, in a line: on a week's plan, from its
 * experiments' starts and its briefs' approvals; on one experiment, from its start.
 */
export function started(plan: Plan): string | null {
  const steps = [
    ...plan.experiments.flatMap((e) =>
      e.history.filter((h) => h.step === 'started').map(({ at, by }) => ({ at, by })),
    ),
    ...(plan.week ? plan.pieces.flatMap((p) => (p.brief?.approved ? [p.brief.approved] : [])) : []),
  ];
  if (!steps.length) return null;
  const last = steps.reduce((a, b) => (a.at > b.at ? a : b));
  return `${plan.week ? 'Approved' : 'Started'}${last.by ? ` by ${last.by}` : ''} on ${day(last.at)}.`;
}

/** What to ask Claude in the chat to change the plan, naming the week or the experiment. */
export const changeChat = (plan: Plan): string =>
  `change ${plan.week ? `the plan for week ${plan.week.id}` : `experiment ${plan.experiments[0]?.id ?? ''}`}`;

/** What to ask Claude in the chat for an experiment whose read is due. */
export const readChat = (experiment: ExperimentShown): string => `read ${experiment.id}'s results`;
