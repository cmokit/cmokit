// What changed in a piece's brief since the person last approved it (CNT-34), worked out from the brief,
// beats and hand-off values the approval recorded. Only what the audience sees or hears is a change to
// approve: a beat's on-screen text and spoken line, the hooks, the caption, the voiceover, the cover, alt
// text, the Story sticker, the comment word, the music and how a Reel is cut. A beat's timing, shot need and recording steps,
// the brief's notes and its checks follow from those, so a save that changes only them keeps the approval.
// An edit that carries the same new words into another part, such as a beat's new line and the caption
// line that repeats it, is one change, approved once, and a voiceover that changed only as the beats'
// spoken lines did is no change of its own.
import type { Beat, Brief, Handoff } from './customer.ts';
import { CUT, type Cut } from './pace.ts';

/** What the person approved: the brief, beats and hand-off values as they stood at their tap. */
export interface Approved {
  brief: Brief;
  beats: Beat[];
  handoff: Handoff | null;
}

/** One part of a change: what it said when approved, and what it says now; null where there was none or is none now. */
export interface Edit {
  /** The part, such as "Caption" or "Said over it". */
  label: string;
  before: string | null;
  after: string | null;
}

/** One change to approve, with the edits that came with it, approved together. */
export interface Change extends Edit {
  /** Stable while the brief is not saved again, such as beat-5 or caption. */
  id: string;
  /** The beat it is on, if any. */
  beat: number | null;
  /**
   * The part its own words are: On screen or Said over it on a beat, whose label names the beat;
   * the label itself on any other change.
   */
  part: string;
  /** The other parts the same edit changed. */
  with: Edit[];
}

/** How a cut reads on the brief card. */
export const CUT_NAMES: Record<Cut, string> = { tight: 'Tight', natural: 'Natural' };

const blank = (text: string | null | undefined): string | null =>
  text?.trim() ? text.trim() : null;

/** Words long enough to tell an edit apart, lower-cased. */
const words = (text: string | null): Set<string> =>
  new Set((text ?? '').toLowerCase().match(/[\p{L}\p{N}']{4,}/gu) ?? []);

/** The words an edit added. */
function added(edit: Edit): Set<string> {
  const before = words(edit.before);
  return new Set([...words(edit.after)].filter((w) => !before.has(w)));
}

/** For text in paragraphs, such as a caption, only the paragraphs that changed, so a change shows what is new. */
function paragraphs(label: string, before: string | null, after: string | null): Edit {
  const a = before?.split(/\n\s*\n/) ?? [];
  const b = after?.split(/\n\s*\n/) ?? [];
  if (a.length > 1 && a.length === b.length) {
    const changed = a.map((_, i) => i).filter((i) => a[i]!.trim() !== b[i]!.trim());
    return {
      label,
      before: changed.map((i) => a[i]!.trim()).join('\n\n'),
      after: changed.map((i) => b[i]!.trim()).join('\n\n'),
    };
  }
  return { label, before, after };
}

/**
 * Beats by number in a phrase, as "Beat 4", "Beats 4 and 5" or "Beats 1 to 3 and 6": a run of three or
 * more reads as a range, and three or more parts take a comma before the last "and".
 */
export function beatsNamed(numbers: number[]): string {
  const sorted = [...new Set(numbers)].toSorted((a, b) => a - b);
  const runs: number[][] = [];
  for (const n of sorted) {
    const run = runs.at(-1);
    if (run && run.at(-1) === n - 1) run.push(n);
    else runs.push([n]);
  }
  const parts = runs.flatMap((run) =>
    run.length >= 3 ? [`${run[0]} to ${run.at(-1)}`] : run.map(String),
  );
  const listed =
    parts.length <= 2
      ? parts.join(' and ')
      : `${parts.slice(0, -1).join(', ')}, and ${parts.at(-1)}`;
  return `${sorted.length === 1 ? 'Beat' : 'Beats'} ${listed}`;
}

/** A beat change's edit to its spoken line, whether that is its own words or came with them. */
const lineOf = (change: Change): Edit | null =>
  change.part === 'Said over it'
    ? change
    : (change.with.find((w) => w.label === 'Said over it') ?? null);

/**
 * Whether a voiceover changed only as the beats' spoken lines did: each line's new words, put in place
 * of its old words in the approved voiceover, give the voiceover as it is now.
 */
export function followsLines(voiceover: Edit, lines: Edit[]): boolean {
  let heard = voiceover.before;
  if (heard === null) return false;
  for (const { before, after } of lines) {
    if (before === null || !heard.includes(before)) return false;
    heard = heard.replace(before, () => after ?? '');
  }
  return squash(heard) === squash(voiceover.after ?? '');
}

/** Text with its runs of spaces made one, so a line taken out leaves no gap behind. */
const squash = (text: string): string => text.replace(/\s+/g, ' ').trim();

/** Each change to the brief since it was approved, in the order the piece runs, linked edits counted once. */
export function changes(
  approved: Approved,
  now: { brief?: Brief | null; beats: Beat[]; handoff: Handoff | null },
): Change[] {
  const beatChanges: Change[] = [];
  const numbers = [...new Set([...approved.beats, ...now.beats].map((b) => b.beat))].sort(
    (x, y) => x - y,
  );
  for (const n of numbers) {
    const was = approved.beats.find((b) => b.beat === n);
    const is = now.beats.find((b) => b.beat === n);
    const edits: Edit[] = [];
    const text = { label: 'On screen', before: blank(was?.text), after: blank(is?.text) };
    const line = { label: 'Said over it', before: blank(was?.line), after: blank(is?.line) };
    if (text.before !== text.after) edits.push(text);
    if (line.before !== line.after) edits.push(line);
    if (!edits.length) continue;
    const [main, ...rest] = edits as [Edit, ...Edit[]];
    beatChanges.push({
      id: `beat-${n}`,
      beat: n,
      ...main,
      label: `Beat ${n}`,
      part: main.label,
      with: rest,
    });
  }

  const was = approved.handoff;
  const is = now.handoff;
  const others: Change[] = [];
  const other = (id: string, edit: Edit) => {
    if (edit.before !== edit.after)
      others.push({ id, beat: null, ...edit, part: edit.label, with: [] });
  };
  const hooks = Math.max(was?.hooks.length ?? 0, is?.hooks.length ?? 0);
  for (let i = 0; i < hooks; i++) {
    other(`hook-${i + 1}`, {
      label: hooks > 1 ? `Hook ${i + 1}` : 'Hook',
      before: blank(was?.hooks[i]?.text),
      after: blank(is?.hooks[i]?.text),
    });
  }
  const caption = { before: blank(was?.caption), after: blank(is?.caption) };
  if (caption.before !== caption.after)
    other('caption', paragraphs('Caption', caption.before, caption.after));
  // The voiceover is the beats' spoken lines read in order, so one that changed only as they did is
  // those changes, approved with them, and never asked about twice.
  const voiceover = { label: 'Voiceover', before: blank(was?.script), after: blank(is?.script) };
  const lines = beatChanges.map(lineOf).filter((line): line is Edit => line !== null);
  if (!followsLines(voiceover, lines)) other('voiceover', voiceover);
  other('cover', { label: 'Cover text', before: blank(was?.cover), after: blank(is?.cover) });
  const alts = Math.max(was?.alt_text.length ?? 0, is?.alt_text.length ?? 0);
  for (let i = 0; i < alts; i++)
    other(`alt-${i + 1}`, {
      label: `Alt text, ${i + 1}`,
      before: blank(was?.alt_text[i]),
      after: blank(is?.alt_text[i]),
    });
  other('story', { label: 'Story sticker', before: blank(was?.story), after: blank(is?.story) });
  other('comment', {
    label: 'Comment word',
    before: blank(was?.comment_word),
    after: blank(is?.comment_word),
  });
  const track = (h: Handoff | null) =>
    h?.music
      ? h.music.title
        ? `${h.music.title}${h.music.artist ? ` by ${h.music.artist}` : ''}`
        : `Search for ${h.music.search}`
      : null;
  other('music', { label: 'Music', before: track(was), after: track(is) });
  const cut = (brief: Brief | null | undefined) => CUT_NAMES[brief?.cut ?? CUT];
  other('cut', {
    label: 'How this Reel is cut',
    before: cut(approved.brief),
    after: cut(now.brief),
  });

  // A change elsewhere that adds the same words as a beat's change came with it: it joins that beat's change.
  const standalone: Change[] = [];
  for (const change of others) {
    const mine = added(change);
    let best: Change | null = null;
    let most = 1;
    for (const beat of beatChanges) {
      const theirs = added(beat);
      const shared = [...mine].filter((w) => theirs.has(w)).length;
      if (shared > most) {
        best = beat;
        most = shared;
      }
    }
    if (best && change.id !== 'music' && change.id !== 'cut')
      best.with.push({ label: change.label, before: change.before, after: change.after });
    else standalone.push(change);
  }
  const hooksFirst = standalone.filter((c) => c.id.startsWith('hook-'));
  return [...hooksFirst, ...beatChanges, ...standalone.filter((c) => !c.id.startsWith('hook-'))];
}
