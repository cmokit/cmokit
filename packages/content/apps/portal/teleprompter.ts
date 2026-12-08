// The voiceover card's teleprompter (ADR-0059): the script scrolls through a reading band at a steady
// pace, set in words a minute, so its last line reaches the band as its last word is read.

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
