// What is done and what is left on the brand's work in flight, for the status card (ADR-0049): each
// experiment that is proposed or running, with its pieces, their card values, their make steps, their
// posts and boosts, and the Meta setup the boosts need. Worked out from CMOKit's records alone, the
// same every time, so it never comes from a conversation's memory. Each thing left carries what the
// card's button does: a message the person sends Claude, which brings up that step's own card, or a
// page to open. Nothing here posts, spends or approves.

import type { Boost, ExperimentShown, Piece, SetupPiece } from './customer.ts';
import { makeSteps } from './make.ts';

/** What a button does: send Claude a message in the person's words, or open a page outside Claude. */
export interface StatusAction {
  label: string;
  ask?: string;
  open?: string;
}

/** One thing done or left, in a line, with the button that starts it when it is left and has one. */
export interface StatusLine {
  what: string;
  detail?: string;
  action?: StatusAction;
}

export interface StatusSection {
  title: string;
  /** The section in a line, such as an experiment's question and when it is read. */
  about?: string;
  done: StatusLine[];
  left: StatusLine[];
}

export interface WorkStatus {
  sections: StatusSection[];
  checked_at: string;
}

/** The Meta setup the boosts in view need: what Meta shows, or why it could not be read. */
export type SetupRead = { pieces: SetupPiece[] } | { error: string } | null;

const KINDS = { reel: 'Reel', carousel: 'Carousel', photo: 'Photo post', story: 'Story' } as const;

/** A piece's name: its brief's title, or its kind and id before it has one. */
export function pieceTitle(piece: Piece): string {
  return piece.brief?.title || `${KINDS[piece.kind]} ${piece.id}`;
}

const day = (at: string) => new Date(at).toLocaleDateString('en', { month: 'short', day: 'numeric', timeZone: 'UTC' });

const money = (boost: Boost) =>
  `${boost.budget.amount} ${boost.ad_account.currency} ${boost.budget.per === 'day' ? 'a day' : 'in all'}`;

/** One piece's lines: its brief, card values, making, post and boost, each done or left. */
export function pieceLines(piece: Piece, boosts: Boost[], promoted: boolean): { done: StatusLine[]; left: StatusLine[] } {
  const done: StatusLine[] = [];
  const left: StatusLine[] = [];
  const title = pieceTitle(piece);
  const named = `"${title}" (piece ${piece.id})`;

  if (piece.status === 'rejected') return { done: [{ what: `${title}: rejected` }], left };
  // A question the person left on the upload page comes first: they are waiting on the answer.
  if (piece.left) {
    left.push({
      what: `Answer your question on ${title}`, detail: piece.left.text,
      action: { label: 'Talk it over', ask: `Answer the question I left on the upload page for ${named}.` },
    });
  }
  if (piece.status === 'planned') {
    left.push({ what: `Write ${title}`, action: { label: 'Write it', ask: `Write the brief for ${named}.` } });
    return { done, left };
  }
  if (piece.status === 'drafted') {
    left.push({ what: `Approve ${title}`, action: { label: 'Review', ask: `Show me the brief for ${named} to approve.` } });
    return { done, left };
  }
  done.push({ what: `${title}: approved` });

  if (!piece.handoff) {
    left.push({
      what: `Save the card values for ${title}`, detail: 'The make card needs its text, caption and music.',
      action: { label: 'Save them', ask: `Save the make card's values for ${named}.` },
    });
  } else {
    const steps = makeSteps(piece);
    const made = steps.filter((s) => s.done).length;
    if (piece.status === 'approved') {
      left.push({
        what: `Make and post ${title}`, detail: `${made} of ${steps.length} steps done`,
        action: { label: made ? 'Carry on' : 'Make it', ask: `Open the make card for ${named}.` },
      });
    } else if (made < steps.length) {
      const story = steps.find((s) => s.step === 'story' && !s.done);
      if (story) left.push({ what: `Share ${title} to your Story`, action: { label: 'Open', ask: `Open the make card for ${named}.` } });
    }
  }

  const post = piece.posts[0];
  if (post) done.push({ what: `${title}: posted ${day(post.at)}` });

  const boost = boosts.find((b) => b.piece === piece.id);
  if (boost) {
    if (boost.status === 'proposed') {
      left.push({ what: `Approve the boost for ${title}`, detail: money(boost), action: { label: 'Review', ask: `Show me the boost for ${named} to approve.` } });
    } else if (boost.status === 'running') {
      done.push({ what: `${title}: boost running`, detail: `${money(boost)}, until ${day(boost.end)}` });
    } else if (boost.status === 'failed') {
      left.push({ what: `The boost for ${title} failed`, detail: boost.failure, action: { label: 'Look', ask: `Why did the boost for ${named} fail?` } });
    } else {
      done.push({ what: `${title}: boost ${boost.status}` });
    }
  } else if (promoted && post) {
    left.push({ what: `Boost ${title}`, action: { label: 'Propose', ask: `Propose the boost for ${named}.` } });
  }
  return { done, left };
}

/** An experiment's section: its pieces' lines, then starting it or reading it. */
export function experimentSection(experiment: ExperimentShown, pieces: Piece[], boosts: Boost[], today: string): StatusSection {
  const promoted = experiment.design?.vehicle === 'paid';
  const section: StatusSection = { title: `${experiment.id}: ${experiment.hypothesis}`, done: [], left: [] };
  const readOn = experiment.read_on;
  if (experiment.status === 'proposed') {
    section.about = 'Proposed, not started';
    section.left.push({ what: `Start ${experiment.id}`, action: { label: 'Review', ask: `Show me ${experiment.id} to start it.` } });
  } else if (experiment.status === 'running') {
    const due = experiment.due;
    section.about = readOn ? (due ? `Read due since ${day(readOn)}` : `Read on ${day(readOn)}`) : experiment.words ? `Running, read ${experiment.words.reads}` : 'Running';
    if (due) section.left.push({ what: `Read ${experiment.id}'s results`, action: { label: 'Read', ask: `Read ${experiment.id}'s results.` } });
  } else {
    section.about = experiment.status === 'concluded' ? 'Concluded' : 'Abandoned';
  }
  for (const piece of pieces) {
    const lines = pieceLines(piece, boosts, promoted);
    section.done.push(...lines.done);
    section.left.push(...lines.left);
  }
  return section;
}

/** The Meta setup section, when a boost is in view: each piece not ready is left. */
export function setupSection(setup: SetupRead): StatusSection | null {
  if (!setup) return null;
  const section: StatusSection = { title: 'Meta setup for boosts', done: [], left: [] };
  if ('error' in setup) {
    section.left.push({ what: 'Meta could not be read', detail: setup.error, action: { label: 'Check', ask: 'Check my Meta setup for boosts.' } });
    return section;
  }
  for (const piece of setup.pieces) {
    const what = piece.piece.charAt(0).toUpperCase() + piece.piece.slice(1);
    if (piece.ready) section.done.push({ what, detail: piece.detail });
    else if (piece.piece === 'spend limit') section.left.push({ what, detail: `${piece.detail} You set it when you approve the first boost.` });
    else if (piece.link) section.left.push({ what, detail: piece.detail, action: { label: 'Set up', open: piece.link } });
    else section.left.push({ what, detail: piece.detail, action: { label: 'Fix it', ask: `Help me fix the Meta ${piece.piece}.` } });
  }
  return section;
}

/**
 * The status: one section for each experiment named, or for each proposed or running one with none
 * named, then the brand's other pieces in flight, then the Meta setup when a boost is in view.
 */
export function workStatus(input: {
  experiments: ExperimentShown[];
  pieces: Piece[];
  boosts: Boost[];
  setup: SetupRead;
  today: string;
  now: string;
  named: boolean;
}): WorkStatus {
  const { experiments, pieces, boosts, today } = input;
  const sections = experiments.map((e) => experimentSection(e, pieces.filter((p) => p.experiment === e.id), boosts, today));
  if (!input.named) {
    const inView = new Set(experiments.map((e) => e.id));
    const others = pieces.filter((p) => !(p.experiment && inView.has(p.experiment))
      && (p.status === 'planned' || p.status === 'drafted' || p.status === 'approved' || boosts.some((b) => b.piece === p.id && b.status === 'proposed')));
    if (others.length) {
      const section: StatusSection = { title: 'Other pieces in progress', done: [], left: [] };
      for (const piece of others) {
        const lines = pieceLines(piece, boosts, false);
        section.done.push(...lines.done);
        section.left.push(...lines.left);
      }
      sections.push(section);
    }
  }
  const setup = setupSection(input.setup);
  if (setup) sections.push(setup);
  return { sections, checked_at: input.now };
}
