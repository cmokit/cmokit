// The voiceover card's teleprompter (ADR-0059): the script scrolls through a reading band at a steady
// pace, set in words a minute, so its last line reaches the band as its last word is read; or, where
// every beat has a spoken line and seconds, each beat's line comes to the band as its beat starts.

/** The speeds a person picks from, in words a minute: a calm voiceover reads at about 150. */
export const SPEEDS = { Slow: 120, Normal: 150, Fast: 180 } as const;
export type Speed = keyof typeof SPEEDS;

/** How many words the script has. */
export const words = (script: string): number => script.split(/\s+/).filter(Boolean).length;

/** How long the script takes to read at a speed, in seconds. */
export const reading = (script: string, speed: Speed): number => (Math.max(1, words(script)) / SPEEDS[speed]) * 60;

/** How far the script moves each second, in pixels, to cover `distance` in the time it takes to read. */
export const pace = (script: string, speed: Speed, distance: number): number => Math.max(0, distance) / reading(script, speed);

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
export const filled = (beats: Paced[], at: number): number[] => windows(beats).map((w) =>
  w.to <= w.from ? (at >= w.to ? 1 : 0) : Math.min(1, Math.max(0, (at - w.from) / (w.to - w.from))));
