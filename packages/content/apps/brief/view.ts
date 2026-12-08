// The brief card's view of a piece's brief (ADR-0049, CNT-34), kept apart from the card so a test reads
// it: the piece in a line, its state, and the brief's facts as labelled lines.
import type { Beat, BriefShown } from '../../src/customer.ts';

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

/** The message Change sends Claude, in the person's words, naming the piece. */
export const changeMessage = (shown: BriefShown, text: string): string =>
  `Change the brief for ${shown.brief.title} (piece ${shown.piece.id}): ${text.trim()}`;

/** The message Make it sends Claude once the brief is approved. */
export const makeMessage = (shown: BriefShown): string => `Open the make card for ${shown.brief.title} (piece ${shown.piece.id}).`;
