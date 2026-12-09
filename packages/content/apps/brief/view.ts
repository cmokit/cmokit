// The brief card's view of a piece's brief (ADR-0049, CNT-34), kept apart from the card so a test reads
// it: the piece in a line, its state, and the brief's facts as labelled lines.
import type { Change, Edit } from '../../src/changes.ts';
import type { Beat, BriefShown } from '../../src/customer.ts';

export type { Change, Edit } from '../../src/changes.ts';
export type { Beat, BriefShown } from '../../src/customer.ts';

/** What piece_show and piece_approve answer, or undefined for anything else. */
export const briefOf = (data: unknown): BriefShown | undefined => {
  const value = data as Partial<BriefShown> | undefined;
  return value?.piece?.id && value.brief?.title ? value as BriefShown : undefined;
};

const KINDS = { reel: 'Reel', carousel: 'Carousel', photo: 'Photo post', story: 'Story' } as const;

/** Its length in seconds: the brief's own, or else where its last timed beat ends; null when neither says. */
export function length(shown: BriefShown): number | null {
  if (shown.brief.seconds) return shown.brief.seconds;
  const ends = shown.beats.map((b) => b.seconds?.to ?? 0);
  return ends.length && Math.max(...ends) > 0 ? Math.max(...ends) : null;
}

/** The piece in a line: its kind, length, the offer it promotes and its experiment, if any. */
export function about(shown: BriefShown): string {
  const { kind, offer } = shown.piece;
  const seconds = length(shown);
  return `${KINDS[kind]}${seconds ? `, ${seconds} s,` : ''} for ${shown.offer?.name ?? offer}${shown.experiment ? `, ${shown.experiment.id}` : ''}`;
}

/** The hook the piece opens with: the chosen one, which is saved first; null when it has none. */
export const hook = (shown: BriefShown): string | null => shown.handoff?.hooks[0]?.text ?? null;

/** The piece's script, as it reads on screen: each beat's on-screen text, by beat, leaving out beats that only repeat a hook. */
export function script(shown: BriefShown): { beat: number; text: string }[] {
  const hooks = new Set((shown.handoff?.hooks ?? []).map((h) => h.text.trim()));
  return shown.beats
    .filter((b): b is Beat & { text: string } => !!b.text?.trim() && !hooks.has(b.text.trim()))
    .map((b) => ({ beat: b.beat, text: b.text }));
}

/** Where the brief stands: waiting for the person's Approve, approved, posted or rejected. */
export function state(shown: BriefShown): { text: string; variant: 'accent' | 'quiet' | 'problem' } {
  switch (shown.piece.status) {
    case 'approved': return { text: 'Approved', variant: 'accent' };
    case 'posted': return { text: 'Posted', variant: 'accent' };
    case 'rejected': return { text: 'Rejected', variant: 'problem' };
    default: return { text: 'To approve', variant: 'quiet' };
  }
}

/** True while the brief waits for the person's Approve. */
export const approvable = (shown: BriefShown): boolean => shown.piece.status === 'drafted' && shown.approved === null;

const day = (at: string) => new Date(`${at.length === 10 ? `${at}T12:00:00Z` : at}`).toLocaleDateString('en', { month: 'short', day: 'numeric', year: 'numeric' });

/** Who approved it and when, in a line. */
export const approval = (shown: BriefShown): string | null =>
  shown.approved ? `Approved${shown.approved.by ? ` by ${shown.approved.by}` : ''} on ${day(shown.approved.at)}.` : null;

export interface Fact { label: string; value: string }

/** The brief's facts, each a labelled line, leaving out what it does not say. */
export function facts(shown: BriefShown): Fact[] {
  const { brief, experiment, offer } = shown;
  const lines: (Fact | null)[] = [
    offer?.goal ? { label: 'Goal', value: `${offer.goal.target ?? ''} ${offer.goal.result}${offer.goal.by ? ` by ${day(offer.goal.by)}` : ''}`.trim() } : null,
    experiment ? { label: 'Testing', value: `${experiment.id}: ${experiment.hypothesis}` } : null,
    experiment?.metric ? { label: 'Judged by', value: experiment.metric } : null,
    brief.emotion ? { label: 'Emotion', value: brief.emotion } : null,
    brief.structure ? { label: 'Structure', value: brief.structure } : null,
    brief.seconds ? { label: 'Length', value: `${brief.seconds} seconds` } : null,
    brief.promote === null ? null : { label: 'Promote', value: brief.promote ? 'Yes, boost it once posted' : 'No' },
    brief.ai ? { label: 'AI', value: `${brief.ai.level}${brief.ai.check ? `: ${brief.ai.check}` : ''}` } : null,
    brief.flags.length ? { label: 'Check', value: brief.flags.join('; ') } : null,
  ];
  return lines.filter((l): l is Fact => l !== null);
}

/** A beat's heading: its number, and its seconds where it has them. */
export const beatHeading = (beat: Beat): string =>
  `Beat ${beat.beat}${beat.seconds ? ` · ${beat.seconds.from} to ${beat.seconds.to} s` : ''}`;

/** What is used for a beat: its picked media, or else its first option not dropped. */
export function beatMedia(beat: Beat): string | null {
  const option = beat.options.find((o) => o.state === 'picked') ?? beat.options.find((o) => o.state !== 'dropped');
  return option?.media ?? null;
}

/** A beat's media when it is a link to open, as a screen recording's clip (ADR-0058); null when it is words. */
export function mediaLink(media: string | null): string | null {
  return media && /^https:\/\/\S+$/.test(media) && URL.canParse(media) ? media : null;
}

/** The hand-off values to paste, each a labelled line, leaving out what is empty. */
export function values(shown: BriefShown): Fact[] {
  const h = shown.handoff;
  if (!h) return [];
  const lines: (Fact | null)[] = [
    h.cover ? { label: 'Cover text', value: h.cover } : null,
    h.script ? { label: 'Voiceover', value: h.script } : null,
    h.caption ? { label: 'Caption', value: h.caption } : null,
    ...h.alt_text.map((a, i) => ({ label: `Alt text, ${i + 1}`, value: a })),
    h.story ? { label: 'Story sticker', value: h.story } : null,
    h.comment_word ? { label: 'Comment word', value: h.comment_word } : null,
    h.music ? { label: 'Music', value: h.music.title ? `${h.music.title}${h.music.artist ? ` by ${h.music.artist}` : ''}` : `Search for ${h.music.search}` } : null,
  ];
  return lines.filter((l): l is Fact => l !== null);
}

/** What to ask Claude in the chat to change the brief, naming the piece. */
export const changeChat = (shown: BriefShown): string => `rework the brief for "${shown.brief.title}"`;

// The storyboard brief card (CNT-34): what changed since the person last approved the brief, each change
// shown in place with its old words struck, and the brief's state in a few short lines.

/** Words that differ between two versions of a text: the same start, the old middle, the new middle, the same end. */
export interface Diff { pre: string; del: string; ins: string; post: string }

/** The word-level difference between what was approved and what the brief says now. */
export function diff(before: string | null, after: string | null): Diff {
  const a = (before ?? '').split(/(\s+)/);
  const b = (after ?? '').split(/(\s+)/);
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let end = 0;
  while (end < a.length - start && end < b.length - start && a[a.length - 1 - end] === b[b.length - 1 - end]) end++;
  // The spaces around the new words stay with the words that stay, so pre, ins and post read as the text now.
  const middle = b.slice(start, b.length - end).join('');
  const [, lead = '', ins = '', trail = ''] = /^(\s*)([\s\S]*?)(\s*)$/.exec(middle) ?? [];
  return {
    pre: b.slice(0, start).join('') + lead,
    del: a.slice(start, a.length - end).join('').trim(),
    ins,
    post: trail + b.slice(b.length - end).join(''),
  };
}

/** The changes still waiting for the person's approval, in the order the card numbers them. */
export const waiting = (shown: BriefShown): Change[] => (shown.changes ?? []).filter((c) => !shown.accepted.includes(c.id));

/** A change's number on the card: its place among all changes since the last approval, from 1. */
export const changeNumber = (shown: BriefShown, change: Change): number => (shown.changes ?? []).indexOf(change) + 1;

/** The waiting change on a beat, if any. */
export const beatChange = (shown: BriefShown, beat: number): Change | null => waiting(shown).find((c) => c.beat === beat) ?? null;

/** The waiting change that has a part with this label, as the caption, in it or coming with it. */
export const partChange = (shown: BriefShown, label: string): Change | null =>
  waiting(shown).find((c) => c.label === label || c.with.some((w) => w.label === label)) ?? null;

/** The edit to a part a change makes, as the caption's, whether the change is to it or comes with it. */
export const partEdit = (change: Change, label: string): Edit | null =>
  change.label === label ? change : change.with.find((w) => w.label === label) ?? null;

const short = (text: string, most = 48): string => (text.length > most ? `${text.slice(0, most).replace(/\s+\S*$/, '')}…` : text);

/** A change in a line for the list of changes: the part, and its new words. */
export function changeTitle(change: Edit): string {
  if (!change.after) return `${change.label}: taken out`;
  const { ins } = diff(change.before, change.after);
  return `${change.label}: “${short(ins || change.after)}”`;
}

/** How many changes wait, as the panel's heading. */
export const changesHeading = (count: number): string => `${count} ${count === 1 ? 'change' : 'changes'} since you approved`;

export interface Status { name: string; value: string; ok: boolean }

/** The brief's state in a few short lines: what is approved, what waits, and what is in. */
export function status(shown: BriefShown): Status[] {
  const approved = shown.piece.status === 'approved' || shown.piece.status === 'posted';
  const first = shown.changes === null && !approved;
  const part = (name: string, change: Change | null): Status =>
    approved ? { name, value: 'approved', ok: true }
      : first ? { name, value: 'to approve', ok: false }
        : change ? { name, value: `in change ${changeNumber(shown, change)}`, ok: false } : { name, value: 'approved', ok: true };
  const beatsWaiting = waiting(shown).filter((c) => c.beat !== null).length;
  const lines: (Status | null)[] = [
    shown.handoff?.hooks.length ? part('Hook', waiting(shown).find((c) => c.id.startsWith('hook-')) ?? null) : null,
    shown.beats.length ? (beatsWaiting && !approved ? { name: 'Script', value: `${beatsWaiting} to approve`, ok: false } : part('Script', null)) : null,
    shown.handoff?.caption ? part('Caption', partChange(shown, 'Caption')) : null,
  ];
  const clips = shown.beats.filter((b) => beatMedia(b) !== null).length;
  if (shown.beats.length) lines.push(clips === shown.beats.length ? { name: 'Clips', value: 'all in', ok: true } : { name: 'Clips', value: `${clips} of ${shown.beats.length} in`, ok: false });
  lines.push(shown.brief.flags.length ? { name: 'Checks', value: `${shown.brief.flags.length} to look at`, ok: false } : { name: 'Checks', value: 'passed', ok: true });
  if (shown.brief.ai) lines.push(['L0', 'L1'].includes(shown.brief.ai.level) ? { name: 'AI label', value: 'not needed', ok: true } : { name: 'AI label', value: 'turn it on', ok: false });
  return lines.filter((l): l is Status => l !== null);
}

/** True while CMOKit is making the video, as approving starts it once everything it needs is in. */
export const making = (shown: BriefShown): boolean => shown.render === 'queued' || shown.render === 'rendering';

/** True while the person can edit the brief on the card: drafted or approved, before it is posted, and not while its video is being made. */
export const editable = (shown: BriefShown): boolean =>
  (shown.piece.status === 'drafted' || shown.piece.status === 'approved') && !making(shown);

/** The brief's words as the edit form holds them: each beat's on-screen text and spoken line, and the caption. */
export interface Draft { beats: { beat: number; text: string; line: string | null }[]; caption: string | null }

/** The form's starting words, from the brief as shown. A beat's spoken line is offered only where it has one. */
export const draftOf = (shown: BriefShown): Draft => ({
  beats: shown.beats.map((b) => ({ beat: b.beat, text: b.text ?? '', line: b.line })),
  caption: shown.handoff?.caption ?? (shown.handoff ? '' : null),
});

/** What piece_edit is sent: only the words the person changed, or null when they changed none. */
export function editOf(shown: BriefShown, draft: Draft): { beats?: { beat: number; text?: string; line?: string }[]; caption?: string } | null {
  const beats: { beat: number; text?: string; line?: string }[] = [];
  for (const given of draft.beats) {
    const was = shown.beats.find((b) => b.beat === given.beat);
    if (!was) continue;
    const edit: { beat: number; text?: string; line?: string } = { beat: given.beat };
    if (given.text.trim() !== (was.text ?? '').trim()) edit.text = given.text;
    if (given.line !== null && given.line.trim() !== (was.line ?? '').trim()) edit.line = given.line;
    if ('text' in edit || 'line' in edit) beats.push(edit);
  }
  const caption = draft.caption !== null && draft.caption.trim() !== (shown.handoff?.caption ?? '').trim() ? draft.caption : undefined;
  if (!beats.length && caption === undefined) return null;
  return { ...(beats.length ? { beats } : {}), ...(caption !== undefined ? { caption } : {}) };
}
