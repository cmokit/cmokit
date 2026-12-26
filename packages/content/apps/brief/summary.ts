// What the brief card says in a few lines (ADR-0049, CNT-34), kept apart from the card so a test reads
// it: what changed and what stays approved, what Approve saves, the rows of the full storyboard, the
// warning before an edit reopens an approved brief, and the next step once it is approved.
import { beatsNamed, type Change } from '../../src/changes.ts';
import type { Beat, BriefShown } from '../../src/customer.ts';
import type { Making } from '../../src/make.ts';
import { waiting, type editOf } from './view.ts';

const ON_SCREEN = 'On screen';
const SAID = 'Said over it';

/** A list in a phrase, with a comma before the last "and" when there are three or more. */
function listed(items: string[]): string {
  if (items.length <= 2) return items.join(' and ');
  return `${items.slice(0, -1).join(', ')}, and ${items.at(-1)}`;
}

/** Beats by number in the middle of a sentence, as "beats 4 and 5". */
const beatsIn = (numbers: number[]): string => beatsNamed(numbers).replace(/^B/, 'b');

/** Whether a change is on a beat. */
const onBeat = (change: Change): change is Change & { beat: number } => change.beat !== null;

/** The parts of a beat a change touches: what is on screen, what is said, or both. */
function parts(change: Change): Set<string> {
  return new Set(
    [change.part, ...change.with.map((w) => w.label)].filter((p) => p === ON_SCREEN || p === SAID),
  );
}

/** The other parts a change touches, outside the beats: the caption, the cover and the like. */
function others(changes: Change[]): string[] {
  const labels = changes.flatMap((c) =>
    c.beat === null ? [c.label, ...c.with.map((w) => w.label)] : c.with.map((w) => w.label),
  );
  return [...new Set(labels.filter((l) => l !== ON_SCREEN && l !== SAID))];
}

/** A part outside the beats, in the middle of a sentence, as "the caption". */
const named = (label: string): string => `the ${label.toLowerCase()}`;

/** How many changes wait, on the card's badge, or where it stands when none do. */
export function toApprove(shown: BriefShown): string | null {
  const left = shown.changes?.length ? waiting(shown).length : 0;
  return left ? `${left} to approve` : null;
}

/** Approve's own words: how many changes it approves, or the whole brief the first time. */
export function approveLabel(shown: BriefShown): string {
  const left = shown.changes?.length ? waiting(shown).length : 0;
  return left ? `Approve ${left} ${left === 1 ? 'change' : 'changes'}` : 'Approve';
}

/** What changed and what stays approved, in two lines; null when nothing waits. */
export function summaryOf(shown: BriefShown): { lead: string; rest: string | null } | null {
  const left = shown.changes?.length ? waiting(shown) : [];
  if (!left.length) return null;
  const onBeats = left.filter(onBeat);
  const changed = new Set(onBeats.map((c) => c.beat));
  const touched = new Set(onBeats.flatMap((c) => [...parts(c)]));
  const what = [
    ...(touched.has(SAID) ? ['what is said'] : []),
    ...(touched.has(ON_SCREEN) ? ['what is on screen'] : []),
  ];
  const outside = others(left);
  const leads = [
    ...(changed.size ? [`${beatsNamed([...changed])} changed: ${listed(what)}.`] : []),
    ...(outside.length
      ? [`${capital(listed(outside.map(named)))} changed${changed.size ? ' too' : ''}.`]
      : []),
  ];
  const staying = stayingOf(shown, changed, touched, outside);
  return {
    lead: leads.join(' '),
    rest: staying.length ? `${capital(listed(staying))} ${stay(staying)} approved.` : null,
  };
}

/** What stays approved: the beats that didn't change, and each part of the brief that didn't. */
function stayingOf(
  shown: BriefShown,
  changed: Set<number>,
  touched: Set<string>,
  outside: string[],
): string[] {
  const kept = shown.beats.map((b) => b.beat).filter((n) => !changed.has(n));
  const beatsChanged = changed.size > 0;
  return [
    ...(kept.length ? [beatsNamed(kept)] : []),
    ...(beatsChanged && !touched.has(ON_SCREEN) && shown.beats.some((b) => b.text)
      ? ['the on-screen text']
      : []),
    ...(beatsChanged && !touched.has(SAID) && shown.beats.some((b) => b.line)
      ? ['what is said']
      : []),
    ...(shown.handoff?.caption && !outside.includes('Caption') ? ['the caption'] : []),
    ...(shown.handoff?.cover && !outside.includes('Cover text') ? ['the cover'] : []),
  ];
}

/** "stays" after one thing, "stay" after more: a list of several, or a name for several beats. */
const stay = (items: string[]): string =>
  items.length === 1 && !items[0]?.startsWith('Beats ') ? 'stays' : 'stay';

const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/** What Approve saves, in a line: each new part, and that nothing else changes. */
export function approveLine(shown: BriefShown): string | null {
  const left = shown.changes?.length ? waiting(shown) : [];
  if (!left.length) return null;
  const beats = left.filter(onBeat);
  const said = beats.filter((c) => parts(c).has(SAID)).map((c) => c.beat);
  const screen = beats.filter((c) => parts(c).has(ON_SCREEN)).map((c) => c.beat);
  const saved = [
    ...(said.length
      ? [`the new spoken ${said.length === 1 ? 'line' : 'lines'} for ${beatsIn(said)}`]
      : []),
    ...(screen.length ? [`the new on-screen text for ${beatsIn(screen)}`] : []),
    ...others(left).map((label) => `the new ${label.toLowerCase()}`),
  ];
  return `Approving saves ${listed(saved)}. Nothing else changes.`;
}

/** A row of the full storyboard: a beat to read, or a run of beats that stay as approved, folded. */
export type Row = { kind: 'beat'; beat: Beat } | { kind: 'kept'; beats: Beat[]; heading: string };

/** Seconds as the card shows them, as 19.5. */
const secs = (value: number): string => String(Math.round(value * 10) / 10);

/**
 * The full storyboard's rows: while changes wait, each changed beat open and each run of beats that did
 * not change folded into one row; every beat open the first time, when the whole brief is approved.
 */
export function rowsOf(shown: BriefShown): Row[] {
  const left = shown.changes?.length ? waiting(shown) : [];
  if (!left.length) return shown.beats.map((beat) => ({ kind: 'beat', beat }));
  const changed = new Set(left.map((c) => c.beat));
  const rows: Row[] = [];
  for (const beat of shown.beats) {
    const last = rows.at(-1);
    if (changed.has(beat.beat)) rows.push({ kind: 'beat', beat });
    else if (last?.kind === 'kept') last.beats.push(beat);
    else rows.push({ kind: 'kept', beats: [beat], heading: '' });
  }
  for (const row of rows) if (row.kind === 'kept') row.heading = keptHeading(row.beats);
  return rows;
}

/** A folded run's heading: its beats, when they run, and that they stay as approved. */
function keptHeading(beats: Beat[]): string {
  const from = beats[0]?.seconds?.from;
  const to = beats.at(-1)?.seconds?.to;
  const when = from !== undefined && to !== undefined ? ` · ${secs(from)} to ${secs(to)} s` : '';
  return `${beatsNamed(beats.map((b) => b.beat))}${when} · approved, unchanged`;
}

/** The warning before an edit reopens an approved brief: what waits again, what stays, and what to redo. */
export function reopening(
  shown: BriefShown,
  edit: NonNullable<ReturnType<typeof editOf>>,
): { waits: string; redo: string | null } | null {
  if (shown.piece.status !== 'approved') return null;
  const beats = (edit.beats ?? []).map((b) => b.beat);
  const spoken = (edit.beats ?? []).filter((b) => b.line !== undefined).map((b) => b.beat);
  const reopened = [
    ...(beats.length ? [beatsIn(beats)] : []),
    ...(edit.caption !== undefined ? ['the caption'] : []),
    ...(edit.cut ? ['how it is cut'] : []),
  ];
  const kept = shown.beats.map((b) => b.beat).filter((n) => !beats.includes(n));
  const one = reopened.length === 1 && beats.length <= 1;
  return {
    waits: `Only ${listed(reopened)} ${one ? 'waits' : 'wait'} for your Approve.${
      kept.length ? ` ${beatsNamed(kept)} ${stay([beatsNamed(kept)])} approved.` : ''
    }`,
    redo: spoken.length
      ? spoken.length === 1
        ? `If ${beatsIn(spoken)}'s spoken words change, you'll record the voiceover again.`
        : `If the spoken words of ${beatsIn(spoken)} change, you'll record the voiceover again.`
      : null,
  };
}

/**
 * The steps of an approved piece, as the approved card lists them: the brief, then each step not
 * optional, and on clips still to get, how many beats are ready, as the make card counts them.
 */
export function stepsOf(making: Making): { title: string; done: boolean }[] {
  return [
    { title: 'Brief approved', done: true },
    ...making.steps
      .filter((s) => !s.optional)
      .map((s) => ({
        title:
          s.beats && !s.done
            ? `${s.title} · ${s.beats.filter((b) => b.ready).length} of ${s.beats.length} ready`
            : s.title,
        done: !!s.done,
      })),
  ];
}

/** What the approved card's button does next, its words, and the line above it. */
export type Next =
  | { act: 'voice' | 'clips'; label: string; note: string; open: string | null }
  | { act: 'make'; label: string; note: string };

/** Beats as the clips line names them: one run as "Beats 2 to 6", else each number, as "Beats 2, 4, 5, and 6". */
function clipsNamed(numbers: number[]): string {
  const run =
    numbers.length >= 3 && numbers.every((n, i) => i === 0 || n === (numbers[i - 1] ?? 0) + 1);
  if (run) return `Beats ${numbers[0]} to ${numbers.at(-1)}`;
  return `${numbers.length === 1 ? 'Beat' : 'Beats'} ${listed(numbers.map(String))}`;
}

/** The upload page the voice step opens, or the piece's. */
const uploadOf = (voice: Making['steps'][number], making: Making): string | null =>
  voice.items.find((i) => i.label === 'Upload page')?.open ?? making.upload ?? null;

/**
 * Recording the voiceover beat by beat (ADR-0091): just the beats to record, and where the rest comes
 * from, or what changed.
 */
function recordNext(
  record: NonNullable<Making['steps'][number]['record']>,
  open: string | null,
): Next {
  const { beats, uses } = record;
  const which = beatsIn(beats);
  const then = "Then CMOKit makes the video and tells you when it's ready.";
  return {
    act: 'voice',
    label: `Record ${which}`,
    note:
      uses && !record.again
        ? `Next: record ${which} with the teleprompter. ${beatsNamed(uses.beats)} ${uses.beats.length === 1 ? 'uses' : 'use'} your recording for ${uses.title}. ${then}`
        : `Next: ${which} ${beats.length === 1 ? 'says' : 'say'} something new. Record just ${which} with the teleprompter. ${then}`,
    open,
  };
}

/**
 * The clips still to upload, where they come first (CNT-39): which beats are missing and which are
 * ready, and the upload page at the first missing one.
 */
function clipsNext(making: Making): Next | null {
  const clips = making.steps.find((s) => s.step === 'clips');
  if (making.next !== 'clips' || making.maker !== 'cmokit' || !clips?.beats) return null;
  const missing = clips.beats.filter((b) => !b.ready).map((b) => b.beat);
  const ready = clips.beats.filter((b) => b.ready).map((b) => b.beat);
  const [first] = missing;
  const one = missing.length === 1;
  return {
    act: 'clips',
    label: 'Upload your clips',
    note: ready.length
      ? `Next: upload the ${one ? 'clip' : 'clips'} for ${beatsLower(missing)}. ${clipsNamed(ready)} ${ready.length === 1 ? 'is' : 'are'} ready.`
      : 'Next: upload a clip for each beat.',
    open:
      making.change?.beats.find((b) => b.beat === first)?.change ??
      clips.items.find((i) => i.label === 'Upload page')?.open ??
      making.upload ??
      null,
  };
}

/** Beats as the clips line names them in the middle of a sentence, as "beat 1". */
const beatsLower = (numbers: number[]): string => clipsNamed(numbers).replace(/^B/, 'b');

/**
 * The next step once the brief is approved, as the make card works it out (`next`): the clips still
 * to upload, recording the voiceover where it is due, else the video, to make, to see while it is made
 * or once it is ready, or the post once it is up.
 */
export function nextOf(making: Making): Next {
  const clips = clipsNext(making);
  if (clips) return clips;
  const voice = making.steps.find((s) => s.step === 'voice');
  if (voice && !voice.done) {
    const again = voice.reread ?? [];
    if (voice.record) return recordNext(voice.record, uploadOf(voice, making));
    return {
      act: 'voice',
      label: 'Record the voiceover',
      note: again.length
        ? `Next: ${beatsIn(again)} ${again.length === 1 ? 'says' : 'say'} something new, so record the voiceover again with the teleprompter. Then CMOKit makes the video and tells you when it's ready.`
        : "Next: record the voiceover with the teleprompter. Then CMOKit makes the video and tells you when it's ready.",
      open: uploadOf(voice, making),
    };
  }
  if (making.piece.status === 'posted')
    return { act: 'make', label: 'See the post', note: 'It is posted.' };
  const render = making.steps.find((s) => s.render)?.render;
  if (render?.status === 'ready')
    return { act: 'make', label: 'See the video', note: 'Next: watch the video, then post it.' };
  if (render?.status === 'queued' || render?.status === 'rendering')
    return {
      act: 'make',
      label: 'See the video',
      note: "CMOKit is making the video. It shows here when it's ready.",
    };
  return {
    act: 'make',
    label: 'Make the video',
    note: "Next: CMOKit puts your clips and voiceover together. The video shows here when it's ready.",
  };
}
