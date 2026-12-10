// The setup card's rows, from account_status's answer (ADR-0019, ADR-0049), kept apart from the card
// so a test reads them. Each connection is one row, ready or missing, in an order that stays put as
// things connect: what is required first, then the rest by name. A ready row's page, on the account
// page, is where it is disconnected; the card only links there.

/** Where Instagram's messages stand, on its connection (ADR-0062): on, to reconnect, or waiting on Instagram's own switch. */
export type Messages = { state: 'on' } | { state: 'reconnect'; link: string } | { state: 'allow'; step: string };
/** A connection that is there, as account_status lists it. */
export interface Connected { vendor: string; label?: string; calendar: string; connected_at: string; page?: string; messages?: Messages }
/** Something not there yet, with the link that connects it. */
export interface Missing {
  what: string; vendor?: string; label: string; optional?: boolean; link: string; expires?: string;
  /** What connecting it gives, shown in place of Optional. */
  about?: string;
}
export interface Status { access?: string; connections?: Connected[]; missing?: Missing[] }

export interface Row {
  key: string;
  label: string;
  state: 'ready' | 'missing';
  optional: boolean;
  /** What it is connected as, such as the calendar's name or the Instagram handle. */
  detail?: string;
  /** A ready row's page on the account page, where it is disconnected; absent where there is none. */
  page?: string;
  /** What account_status calls a missing row, to find its fresh link. */
  what?: string;
  /** What a missing row gives once connected. */
  about?: string;
  /** Instagram's messages, on its ready row. */
  messages?: Messages;
}

export function rows(status: Status): Row[] {
  const ready: Row[] = (status.connections ?? []).map((c) => ({
    key: `ready:${c.vendor}`, label: c.label ?? c.vendor, state: 'ready', optional: false, detail: detailOf(c),
    ...(c.page ? { page: c.page } : {}), ...(c.messages ? { messages: c.messages } : {}),
  }));
  const missing: Row[] = (status.missing ?? []).map((m) => ({
    key: `missing:${m.what}`, label: m.label, state: 'missing', optional: m.optional === true, what: m.what, ...(m.about ? { about: m.about } : {}),
  }));
  const required = (r: Row) => (r.state === 'missing' && !r.optional ? 0 : 1);
  return [...ready, ...missing].sort((a, b) => required(a) - required(b) || a.label.localeCompare(b.label));
}

/** What a ready row is connected as, with what Instagram's messages need where they are not on. */
function detailOf(c: Connected): string {
  if (c.messages?.state === 'on') return `${c.calendar}, posts and messages`;
  if (c.messages?.state === 'reconnect') return `${c.calendar}. Reconnect to add messages.`;
  return c.calendar;
}

/** The link to open for a missing row, from a fresh status, as each link works once and expires. */
export const linkFor = (status: Status, what: string): string | undefined => status.missing?.find((m) => m.what === what)?.link;

/** The words on a missing row's button. */
export const connectLabel = (row: Row): string =>
  (row.what === 'terms' ? 'Accept' : row.what === 'subscription' ? 'Subscribe' : row.what === 'instagram' ? 'Connect Instagram' : 'Connect');
