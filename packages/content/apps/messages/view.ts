// The messages card's view of the brand's Instagram inbox (ADR-0049, ADR-0062), kept apart from the card
// so a test reads it: which replies wait for the person's review, and how long each can still be sent.

/** One message in a conversation, oldest first. */
export interface Message {
  from: 'them' | 'brand';
  text: string;
  at: string;
}

/** One conversation, as messages_read, messages_show and message_send answer it. */
export interface Thread {
  id: string;
  with: string;
  state: 'new' | 'replied' | 'closed';
  closes: string | null;
  answers: string | null;
  messages: Message[];
  draft: { text: string; saved: string; stale: boolean } | null;
  link: string;
}

export interface Inbox {
  account: string;
  threads: Thread[];
}

/** The longest reply Instagram takes, in characters. */
export const MAX = 1000;

/** The inbox in a tool's answer: messages_show's own, or message_send's. */
export const inboxOf = (data: unknown): Inbox | undefined => {
  const value = data as (Partial<Inbox> & { inbox?: Inbox }) | undefined;
  const inbox = value?.inbox ?? value;
  return inbox && typeof inbox.account === 'string' && Array.isArray(inbox.threads)
    ? (inbox as Inbox)
    : undefined;
};

/** Whether a reply can be sent now: the conversation waits for one, and its draft answers their newest message. */
export const sendable = (thread: Thread): boolean =>
  thread.state === 'new' && !!thread.draft && !thread.draft.stale;

/** The replies ready for the person to review, in the inbox's order: newest conversation first. */
export const ready = (inbox: Inbox): Thread[] => inbox.threads.filter(sendable);

/** New conversations with no reply ready yet, for Claude to draft. */
export const undrafted = (inbox: Inbox): Thread[] =>
  inbox.threads.filter((t) => t.state === 'new' && !sendable(t));

/** A reply's length as Instagram counts it. */
export const length = (text: string): number => [...text].length;

/** "21h left", or "45m left" in the last hour, till the reply window closes; null once it has. */
export function left(closes: string | null, now: number): string | null {
  const ms = closes ? Date.parse(closes) - now : NaN;
  if (!(ms > 0)) return null;
  const hours = Math.floor(ms / 3_600_000);
  return hours >= 1 ? `${hours}h left` : `${Math.max(1, Math.floor(ms / 60_000))}m left`;
}

/** How long ago something was, in a word or two: "just now", "3h ago", "yesterday", "4 days ago". */
export function ago(at: string, now: number): string {
  const ms = now - Date.parse(at);
  if (!(ms >= 0)) return '';
  if (ms < 60_000) return 'just now';
  if (ms < 3_600_000) return `${Math.floor(ms / 60_000)}m ago`;
  if (ms < 86_400_000) return `${Math.floor(ms / 3_600_000)}h ago`;
  const days = Math.floor(ms / 86_400_000);
  return days === 1 ? 'yesterday' : `${days} days ago`;
}

/** The line under the card's title: how many replies wait for the person. */
export function summary(inbox: Inbox): string {
  const count = ready(inbox).length;
  return `@${inbox.account} · ${count === 0 ? 'no replies waiting' : count === 1 ? '1 reply ready for you' : `${count} replies ready for you`}`;
}

/** A message's text as the card shows it: one with no text was a photo, a sticker or the like. */
export const shown = (message: Message): string =>
  message.text || 'Sent something with no text. Open it in Instagram.';
