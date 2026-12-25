// The voiceover card beat by beat (ADR-0091): which beats the person records now, each beat's line on
// the list, the teleprompter for just those beats, the end of the beat before played as they get
// ready, and the beat after played once they listen back, so the take is heard as the video will be.
import { beatsNamed } from '../../src/changes.ts';
import type { Uploads } from '../../src/make.ts';
import { atSpeed, type Paced } from './teleprompter.ts';

/** A beat of a voiceover put together beat by beat, as the card shows it. */
export type Heard = NonNullable<NonNullable<Uploads['voice']>['byBeat']>['heard'][number];

/** How long the end of the beat before plays while the person gets ready, in seconds. */
export const PRE_ROLL = 2.5;

/** Beats named in the middle of a sentence, as "beat 1" or "beats 2 to 6". */
export const beatsLower = (beats: number[]): string => beatsNamed(beats).replace(/^B/, 'b');

/** The first run of beats one after another among those to record: what one take records. */
export function firstRun(beats: number[]): number[] {
  const sorted = beats.toSorted((a, b) => a - b);
  const run: number[] = [];
  for (const b of sorted) {
    const last = run.at(-1);
    if (last !== undefined && b !== last + 1) break;
    run.push(b);
  }
  return run;
}

/**
 * The teleprompter for some beats only: their lines and seconds, the first from 0, each after it as
 * far on as the Reel's plan puts it from the first.
 */
export function onlyBeats(beats: (Paced & { beat: number })[], only: number[]): Paced[] {
  const kept = beats.filter((b) => only.includes(b.beat));
  const from = kept[0]?.from ?? 0;
  return kept.map((b) => ({ line: b.line, from: b.from - from, to: b.to - from }));
}

/** A stretch of a recording: its file, and where the stretch begins and ends in it, null at its end. */
export interface Stretch {
  src: string;
  from: number;
  to: number | null;
}

/** A recording's stretch from a link that plays it, as `file#t=from,to`; null for a link without one. */
export function stretchOf(play: string | null): Stretch | null {
  const [, src, from, to] = (play && /^(.*)#t=([\d.]+)(?:,([\d.]+))?$/.exec(play)) || [];
  if (src === undefined) return null;
  return { src, from: Number(from), to: to === undefined ? null : Number(to) };
}

/**
 * What plays as the person gets ready to record a beat: the last PRE_ROLL seconds of the beat before,
 * as the voiceover has it; null for the first beat, or one whose beat before has no recording yet.
 */
export function preRoll(heard: Heard[], beat: number): Stretch | null {
  const before = heard.find((h) => h.beat === beat - 1);
  const stretch = stretchOf(before?.play ?? null);
  if (!stretch) return null;
  return stretch.to === null
    ? stretch
    : { ...stretch, from: Math.max(stretch.from, stretch.to - PRE_ROLL) };
}

/** What plays after a take the person listens back to: the beat after it, as the voiceover has it. */
export const playOn = (heard: Heard[], last: number): Stretch | null =>
  stretchOf(heard.find((h) => h.beat === last + 1)?.play ?? null);

/** A beat's line on the voiceover's list: where its recording comes from, or that it is to record. */
export function rowOf(h: Heard): string {
  if (h.state === 'new') return 'New line, to record';
  if (h.state === 'changed') return 'Says something new';
  if (h.state === 'offered') return `Uses your recording for ${h.from ?? 'another Reel'}`;
  if (h.state === 'shared') return `From ${h.from ?? 'another Reel'}`;
  return h.at ? `Recorded ${shortDate(h.at)}` : 'Recorded';
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** A day as the list shows it, as "Dec 25", from an ISO date. */
export function shortDate(iso: string): string {
  const [, month, day] = /^\d{4}-(\d{2})-(\d{2})/.exec(iso) ?? [];
  return month && day ? `${MONTHS[Number(month) - 1]} ${Number(day)}` : iso;
}

/** The card's heading and its line, from what is to record and what another Reel gives. */
export function headOf(heard: Heard[], record: number[]): { title: string; line: string | null } {
  const run = firstRun(record);
  const offered = heard.filter((h) => h.state === 'offered');
  const own = heard.some((h) => h.state === 'recorded' || h.state === 'shared');
  if (!own && run.length) {
    const from = offered[0]?.from;
    return {
      title: `Record ${beatsLower(run)}`,
      line: from
        ? `${beatsNamed(offered.map((h) => h.beat))} ${offered.length === 1 ? 'says' : 'say'} the same as ${from}, so ${offered.length === 1 ? 'it uses' : 'they use'} that recording.`
        : null,
    };
  }
  return {
    title: 'Your voiceover',
    line: run.length
      ? `${beatsNamed(run)} ${run.length === 1 ? 'says' : 'say'} something new. Record just ${beatsLower(run)}, and the rest stays as it is.`
      : null,
  };
}

/**
 * A take of some beats, as the card records it: where they sit in the Reel for the teleprompter (the
 * first one's number, how many the Reel has, when the first starts at the speed set), the end of the
 * beat before to play as the person gets ready and its number, the beat after to play once they listen
 * back and the Reel it comes from, whether other beats have recordings to match, and the beats by name.
 */
export interface Retake {
  place: { first: number; of: number; from: number };
  before: { stretch: Stretch; beat: number } | null;
  after: { stretch: Stretch; beat: number; from: string | null } | null;
  matched: boolean;
  named: string;
}

/** A take of the beats named, from the voiceover beat by beat and the Reel's paced beats; null for a take of all of them. */
export function retakeOf(
  heard: Heard[] | undefined,
  beats: (Paced & { beat: number })[] | null,
  only: number[] | null,
  share: number,
): Retake | null {
  if (!heard || !beats) return null;
  const [first] = only ?? [];
  const last = only?.at(-1);
  const opening = beats.find((b) => b.beat === first);
  if (!only || first === undefined || last === undefined || !opening) return null;
  const before = preRoll(heard, first);
  const after = playOn(heard, last);
  return {
    place: { first, of: beats.length, from: opening.from / share },
    before: before ? { stretch: before, beat: first - 1 } : null,
    after: after
      ? {
          stretch: after,
          beat: last + 1,
          from: heard.find((h) => h.beat === last + 1)?.from ?? null,
        }
      : null,
    matched: heard.some((h) => !only.includes(h.beat) && h.play),
    named: beatsLower(only),
  };
}

/** The teleprompter's beats at a speed: all of them, or only those a take records; none unless every beat is paced. */
export function beatsFor(
  beats: (Paced & { beat: number })[] | null,
  only: number[] | null,
  speed: number,
): Paced[] | null {
  if (!beats) return null;
  return atSpeed(only ? onlyBeats(beats, only) : beats, speed);
}

/** What the card plays a stretch on: a browser's audio element, as far as the card uses it. */
export interface Player {
  src: string;
  muted: boolean;
  play(): Promise<void>;
  pause(): void;
  addEventListener(type: 'ended', listener: () => void, options: { once: boolean }): void;
}

/**
 * Plays a stretch of a recording on the one player the card keeps, made on its first use, muted until
 * it is to be heard; ended is told when it stops. Answers the player.
 */
export function playStretch(
  player: Player | null,
  stretch: Stretch,
  muted: boolean,
  ended: () => void,
): Player {
  const el = player ?? new Audio();
  el.addEventListener('ended', ended, { once: true });
  el.src = `${stretch.src}#t=${stretch.from}${stretch.to === null ? '' : `,${stretch.to}`}`;
  el.muted = muted;
  void el.play().catch(() => undefined);
  return el;
}
