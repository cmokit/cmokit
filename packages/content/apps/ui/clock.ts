// How every card and page shows a length of time, so a player and the teleprompter never disagree.

/**
 * Seconds as a clock, such as 0:14 or 1:05: whole seconds gone by, as a timer counts them, so 14.7
 * seconds is 0:14 everywhere it shows.
 */
export const clock = (seconds: number): string => {
  const whole = Math.max(0, Math.floor(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
};
