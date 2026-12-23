// How CMOKit writes a file's size wherever a person reads one, as file browsers do: the largest of KB,
// MB and GB the size reaches, in steps of 1024, with at most one decimal and no trailing ".0", so a
// size reads "340 KB", "1.5 MB" or "2 GB".

const UNITS = ['KB', 'MB', 'GB'] as const;

/** A size in bytes as a person reads it. */
export function fileSize(bytes: number): string {
  let value = Math.max(0, bytes) / 1024;
  let unit = 0;
  // A value that rounds to 1024 of one unit reads as 1 of the next.
  while (unit < UNITS.length - 1 && Math.round(value * 10) / 10 >= 1024) {
    value /= 1024;
    unit += 1;
  }
  return `${String(Math.round(value * 10) / 10)} ${UNITS[unit] ?? 'GB'}`;
}
