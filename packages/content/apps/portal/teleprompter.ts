// The voiceover card's teleprompter (ADR-0059): the script scrolls through a reading band at a steady
// pace, so its last line reaches the band as its last word is read; or, where every beat has a spoken
// line and seconds, each beat's line comes to the band as its beat starts. The person sets the speed,
// as a share of the planned pace, while they practice, and records at it; a take read to the beats
// keeps when each beat's line came to the band, which is where the video cuts to that beat.

/** The speed the person sets, in percent of the planned pace: from slower to faster, in steps. */
export const SPEED = { least: 75, most: 125, step: 5, normal: 100 } as const;

/** The pace at 100%, in words a minute: a calm voiceover reads at about 150. */
export const WORDS_A_MINUTE = 150;

/** The text's size the person sets, in percent of the teleprompter's usual size: from smaller to larger, in steps. */
export const SIZE = { least: 75, most: 150, step: 5, normal: 100 } as const;

/** A slider's range: its least and most, the step between, and where it stands for anything not a number. */
interface Range {
  least: number;
  most: number;
  step: number;
  normal: number;
}

/** Where a slider can stand for what was asked: within its range, on a step, and at normal for anything not a number. */
function stepped(asked: number, range: Range): number {
  if (!Number.isFinite(asked)) return range.normal;
  const on = Math.round(asked / range.step) * range.step;
  return Math.min(range.most, Math.max(range.least, on));
}

/** A speed the slider can stand at: within its range, on a step, and the normal speed for anything not a number. */
export const speedOf = (asked: number): number => stepped(asked, SPEED);

/** A text size the slider can stand at: within its range, on a step, and the usual size for anything not a number. */
export const sizeOf = (asked: number): number => stepped(asked, SIZE);

/** The teleprompter's text at a size, in rem, from its usual size in rem. */
export const scaled = (usual: number, size: number): number => (usual * sizeOf(size)) / 100;

/** How many seconds the teleprompter counts down, 3, 2, 1, before practice plays or a take records. */
export const COUNTDOWN = 3;

/**
 * What a tap on the teleprompter's text does: pause what is running, practice or a take, or start it
 * again once it is paused. Nothing while counting down, or before the teleprompter shows.
 */
export function tapped(state: {
  practicing: boolean;
  recording: boolean;
  counting: boolean;
  running: boolean;
}): 'pause' | 'play' | null {
  if (state.counting || (!state.practicing && !state.recording)) return null;
  return state.running ? 'pause' : 'play';
}

/** How many words the script has. */
export const words = (script: string): number => script.split(/\s+/).filter(Boolean).length;

/** How long the script takes to read at a speed, in seconds. */
export const reading = (script: string, speed: number): number =>
  (Math.max(1, words(script)) / ((WORDS_A_MINUTE * speedOf(speed)) / 100)) * 60;

/** How far the script moves each second, in pixels, to cover `distance` in the time it takes to read. */
export const pace = (script: string, speed: number, distance: number): number =>
  Math.max(0, distance) / reading(script, speed);

/** Where the script is after `elapsed` more seconds at `perSecond`, stopping at the end. */
export const advance = (at: number, perSecond: number, elapsed: number, distance: number): number =>
  Math.min(Math.max(0, distance), Math.max(0, at + perSecond * Math.max(0, elapsed)));

/** A recording's length as the person reads it: 0:14, 1:05. */
export const clock = (seconds: number): string => {
  const whole = Math.max(0, Math.floor(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
};

/** A beat's spoken line and where the Reel's plan puts it, in seconds from the start. */
export interface Paced {
  line: string;
  from: number;
  to: number;
}

/** When a beat shows: from the start of the Reel for the first, then from its planned start, until the next one's. */
export interface Window {
  from: number;
  to: number;
}

/**
 * When each beat's line is in the band, read to the beats: the first from 0, each from its planned
 * start until the next's, and the last until its planned end. A beat planned to start before the one
 * ahead of it starts as that one ends, so no window runs backward.
 */
export function windows(beats: Paced[]): Window[] {
  const found: Window[] = [];
  for (const [i, beat] of beats.entries()) {
    const from = i ? Math.max(found[i - 1]!.from, beat.from) : 0;
    if (i) found[i - 1]!.to = from;
    found.push({ from, to: Math.max(from, beat.to) });
  }
  return found;
}

/** How long reading to the beats takes: until the last beat's window ends. */
export const paced = (beats: Paced[]): number => windows(beats).at(-1)?.to ?? 0;

/** Which beat's line is in the band `at` seconds in: the last whose window has started, and the first before any has. */
export function beatAt(beats: Paced[], at: number): number {
  const shown = windows(beats);
  let found = 0;
  for (const [i, w] of shown.entries()) if (at >= w.from) found = i;
  return found;
}

/** How much of a beat's window is left `at` seconds in, from 1 as it starts to 0 as it ends. */
export function timeLeft(beats: Paced[], beat: number, at: number): number {
  const w = windows(beats)[beat];
  if (!w || w.to <= w.from) return 0;
  return Math.min(1, Math.max(0, (w.to - at) / (w.to - w.from)));
}

/** Each beat's share of the bar under the teleprompter, by how long its window lasts, adding up to 1. */
export function widths(beats: Paced[]): number[] {
  const shown = windows(beats);
  const total = shown.at(-1)?.to ?? 0;
  if (!(total > 0)) return shown.map(() => 1 / Math.max(1, shown.length));
  return shown.map((w) => (w.to - w.from) / total);
}

/** How much of each beat's segment is filled `at` seconds in, from 0 to 1. */
export const filled = (beats: Paced[], at: number): number[] =>
  windows(beats).map((w) =>
    w.to <= w.from
      ? at >= w.to
        ? 1
        : 0
      : Math.min(1, Math.max(0, (at - w.from) / (w.to - w.from))),
  );

/** The beats read at a speed: each beat's planned times stretched or shrunk by it, so 80% takes a quarter longer. */
export const atSpeed = (beats: Paced[], speed: number): Paced[] => {
  const share = speedOf(speed) / 100;
  return beats.map((b) => ({ ...b, from: b.from / share, to: b.to / share }));
};

/** One beat of a take: where in it the beat's line came to the band, and its share of the take after it. */
export interface Start {
  beat: number;
  at: number;
  share: number;
}

/**
 * Where each beat starts in a take, for the bar under its player: each beat by its number, when its line
 * came to the band, and its share of the take until the next one did, or until the take ended.
 */
export function starts(at: number[], length: number): Start[] {
  const end = Math.max(length, at.at(-1) ?? 0);
  if (!(end > 0)) return at.map((t, i) => ({ beat: i + 1, at: t, share: 1 / at.length }));
  return at.map((t, i) => ({
    beat: i + 1,
    at: t,
    share: Math.max(0, (i < at.length - 1 ? at[i + 1]! : end) - t) / end,
  }));
}

/** How far into a beat Back still goes to the beat before; any later, it starts this beat again. */
export const BACK_GRACE = 1.5;

/**
 * Where Back goes `at` seconds in: to the start of this beat, to read it again, or, pressed within
 * BACK_GRACE of its start, to the start of the beat before, as a music player's back button does.
 */
export function backFrom(beats: Paced[], at: number): number {
  const shown = windows(beats);
  const i = beatAt(beats, at);
  const w = shown[i];
  if (!w) return 0;
  const before = shown[i - 1];
  return before && at - w.from <= BACK_GRACE ? before.from : w.from;
}

/** Where Next goes `at` seconds in: to the start of the next beat, or to the end after the last. */
export function nextFrom(beats: Paced[], at: number): number {
  const shown = windows(beats);
  const i = beatAt(beats, at);
  return shown[i + 1]?.from ?? paced(beats);
}

/** Where a beat starts, for a tap on it in the bar: beat 0 from the start. */
export const beatStart = (beats: Paced[], beat: number): number => windows(beats)[beat]?.from ?? 0;

/** A scrolling script moved by `by` pixels, back or forward, within its start and end. */
export const moveBy = (at: number, by: number, distance: number): number =>
  Math.min(Math.max(0, distance), Math.max(0, at + by));

/**
 * How long a take has run, in seconds, leaving out its pauses: from when it began to `now`, less the
 * time held in pauses that have ended and in one still under way since `paused`, all in milliseconds.
 */
export const takeTime = (now: number, began: number, held: number, paused: number | null): number =>
  Math.max(0, now - began - held - (paused === null ? 0 : now - paused)) / 1000;
