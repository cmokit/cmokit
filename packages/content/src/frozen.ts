// What the shipped migrations call (ADR-0030), as it was when each shipped, so a later change to the
// live code never changes what a migration does to records it has yet to reach. Nothing here imports
// anything of CMOKit's own, and nothing here is edited: a new migration that needs a helper gets a
// copy of its own.

/** A beat as migration 6 reads and writes it. */
interface Beat6 {
  beat: number;
  seconds: { from: number; to: number } | null;
  need: string | null;
  text: string | null;
  line: string | null;
  shot?: string;
  options: unknown[];
}

type SheetLine6 = Pick<Beat6, 'beat' | 'seconds' | 'text' | 'line' | 'need' | 'shot'>;

/** A brief as migration 6 writes it. */
interface Brief6 {
  title: string;
  emotion: null;
  structure: null;
  seconds: null;
  promote: null;
  ai: null;
  flags: [];
  notes: string | null;
}

/** The cells of one table row, without its outer pipes. */
function cells6(row: string): string[] {
  return row
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((c) => c.trim());
}

/** One cell, or null where it is missing, empty or a placeholder in parentheses. */
function cell6(row: string[], i: number): string | null {
  const value = i >= 0 ? (row[i]?.trim() ?? '') : '';
  return value && !/^\(.*\)$/.test(value) ? value : null;
}

/**
 * Migration 6: a brief kept as Markdown before briefs were fields: its title from its first heading,
 * its notes the rest, and the beat sheet read from its table where the table has a beat column. A
 * table read is taken out of the notes; one that can't be read stays.
 */
export function briefFromMarkdown6(
  id: string,
  markdown: string,
): { brief: Brief6; sheet: SheetLine6[] } {
  const lines = markdown.split('\n');
  const heading = lines.findIndex((l) => /^#\s+\S/.test(l));
  const title = heading >= 0 ? lines[heading]!.replace(/^#\s+/, '').trim() : `Piece ${id}`;
  if (heading >= 0) lines.splice(heading, 1);
  const sheet: SheetLine6[] = [];
  const start = lines.findIndex(
    (l, i) => /^\s*\|/.test(l) && /^\s*\|?\s*:?-{3,}/.test(lines[i + 1] ?? ''),
  );
  if (start >= 0) {
    let end = start;
    while (end < lines.length && /^\s*\|/.test(lines[end]!)) end++;
    const header = cells6(lines[start]!).map((c) => c.toLowerCase());
    const column = (...names: string[]) =>
      header.findIndex((h) => names.some((n) => h.includes(n)));
    const at = {
      beat: column('beat', 'slide', 'frame'),
      seconds: column('second', 'time'),
      need: column('shot', 'need'),
      text: column('on-screen', 'text'),
      line: column('spoken', 'voice', 'line'),
    };
    if (at.beat >= 0) {
      for (const row of lines.slice(start + 2, end).map(cells6)) {
        const beat = Number(row[at.beat]?.match(/\d+/)?.[0]);
        if (!Number.isInteger(beat) || beat < 1 || sheet.some((s) => s.beat === beat)) continue;
        const span = cell6(row, at.seconds)?.match(
          /(\d+(?:\.\d+)?)\s*(?:to|-|–)\s*(\d+(?:\.\d+)?)/,
        );
        const from = span ? Number(span[1]) : NaN;
        const to = span ? Number(span[2]) : NaN;
        sheet.push({
          beat,
          seconds: to > from ? { from, to } : null,
          text: cell6(row, at.text),
          line: cell6(row, at.line),
          need: cell6(row, at.need),
        });
      }
      if (sheet.length) lines.splice(start, end - start);
    }
  }
  const notes =
    lines
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim() || null;
  return {
    brief: {
      title,
      emotion: null,
      structure: null,
      seconds: null,
      promote: null,
      ai: null,
      flags: [],
      notes,
    },
    sheet,
  };
}

/**
 * Migration 6: the beats with a beat sheet read from an old brief laid over them, filling only what a
 * beat lacks and keeping each beat's media; a line for a beat the piece lacks becomes a beat, made by
 * fresh with no media.
 */
export function fillSheet6<B extends Beat6>(
  beats: B[],
  sheet: SheetLine6[],
  fresh: (line: SheetLine6) => B,
): B[] {
  const merged: B[] = beats.map((b) => {
    const s = sheet.find((l) => l.beat === b.beat);
    const shot = b.shot ?? s?.shot;
    return s
      ? {
          ...b,
          seconds: b.seconds ?? s.seconds,
          text: b.text ?? s.text,
          line: b.line ?? s.line,
          need: b.need ?? s.need,
          ...(shot ? { shot } : {}),
        }
      : b;
  });
  for (const s of sheet) if (!merged.some((b) => b.beat === s.beat)) merged.push(fresh(s));
  return merged.toSorted((a, b) => a.beat - b.beat);
}

type Count7 =
  | 'goal'
  | 'shares'
  | 'saves'
  | 'likes'
  | 'comments'
  | 'follows'
  | 'link_clicks'
  | 'hook_rate'
  | 'completion_rate';
type Per7 = 'reach' | 'dollar' | 'piece';
interface Metric7 {
  count: Count7;
  per: Per7;
}

/** The counts that were already rates when migration 7 shipped. */
const RATES7: readonly Count7[] = ['hook_rate', 'completion_rate'];

/**
 * Migration 7: a design's metric, win bar and tiebreakers from their earlier written form, for records
 * kept before CMOKit checked them: per dollar or per reach and the count named, at least N and M
 * times; what can't be read keeps the content skill's defaults.
 */
export function fromWritten7(
  written: { metric: string; win_bar: string; tiebreakers: string[] },
  vehicle: string,
  goal: { result: string } | null,
) {
  const per = (words: string, fallback: Per7): Per7 =>
    /per dollar|per \$/i.test(words) ? 'dollar' : /per reach/i.test(words) ? 'reach' : fallback;
  const base: Per7 = vehicle === 'paid' ? 'dollar' : 'reach';
  const count = (words: string): Count7 | null => {
    if (/hook rate|skip/i.test(words)) return 'hook_rate';
    if (/completion/i.test(words)) return 'completion_rate';
    if (/link (taps|clicks)/i.test(words)) return 'link_clicks';
    if (goal && new RegExp(goal.result.replace('_', '.'), 'i').test(words)) return 'goal';
    if (/sends|shares/i.test(words)) return 'shares';
    for (const name of ['saves', 'likes', 'comments', 'follows'] as const)
      if (new RegExp(name, 'i').test(words)) return name;
    return null;
  };
  const metricOf = (words: string): Metric7 | null => {
    const found = count(words);
    return found
      ? { count: found, per: RATES7.includes(found) ? 'piece' : per(words, base) }
      : null;
  };
  const metric: Metric7 = metricOf(written.metric) ?? {
    count: goal ? 'goal' : 'shares',
    per: base,
  };
  const least = /at least (\d+)/i.exec(written.win_bar);
  const times = /(\d+(?:\.\d+)?)\s*(?:times|x\b)/i.exec(written.win_bar);
  return {
    metric,
    win_bar: { at_least: least ? Number(least[1]) : 3, times: times ? Number(times[1]) : 1.5 },
    tiebreakers: written.tiebreakers.map(metricOf).filter((m): m is Metric7 => m !== null),
  };
}

/** The statements migration 2 runs, as a store's SQL answers them. */
interface Statements2 {
  all(query: string): unknown;
}

/** The waitlist columns migration 2 adds to a store made before they were. */
const WAITLIST_COLUMNS_2 = [
  'instagram TEXT',
  'source TEXT',
  'instagram_id TEXT',
  'engaged INTEGER',
  'instagram_user TEXT',
  'declined_at INTEGER',
  'page TEXT',
] as const;

/**
 * Migration 2: adds each waitlist column the store lacks. A column it already has, as in a store made
 * before migrations were recorded, is the one error it passes over; any other fails the migration.
 */
export function waitlistColumns2(sql: Statements2): void {
  for (const column of WAITLIST_COLUMNS_2) {
    try {
      sql.all(`ALTER TABLE waitlist ADD COLUMN ${column}`);
    } catch (error) {
      if (!/duplicate column name/i.test(error instanceof Error ? error.message : String(error)))
        throw error;
    }
  }
}
