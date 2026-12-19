// The status card's view of the work (ADR-0049), kept apart from the card so a test reads it: what
// work_status answers, how much is done and left, the one thing to do next, and the rest left.
import type { StatusLine, StatusSection, WorkStatus } from '../../src/status.ts';

export type { StatusAction, StatusLine, StatusSection, WorkStatus } from '../../src/status.ts';

/** What work_status answers, or undefined for anything else. */
export const statusOf = (data: unknown): WorkStatus | undefined => {
  const value = data as Partial<WorkStatus> | undefined;
  return Array.isArray(value?.sections) && typeof value.checked_at === 'string'
    ? (value as WorkStatus)
    : undefined;
};

/** Everything done and everything left, across the sections. */
export function counts(status: WorkStatus): { done: number; left: number } {
  return status.sections.reduce(
    (sum, s) => ({ done: sum.done + s.done.length, left: sum.left + s.left.length }),
    { done: 0, left: 0 },
  );
}

/** The thing to do next: the first thing left that has a button or a thing to ask Claude, else the first thing left. */
export function next(status: WorkStatus): { section: StatusSection; line: StatusLine } | undefined {
  const all = status.sections.flatMap((section) => section.left.map((line) => ({ section, line })));
  return all.find((n) => n.line.action || n.line.chat) ?? all[0];
}

/** Everything left but the next thing, in order: the list under it on the card. */
export function rest(status: WorkStatus, first: StatusLine): StatusLine[] {
  return status.sections.flatMap((s) => s.left).filter((line) => line !== first);
}
