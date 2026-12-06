// What a card does once a message it sent reached Claude (ADR-0049): the button that sent it reads
// Sent and stays off, and a line says so, since Claude's answer can take a moment to show in the chat.
import { useState } from 'react';

export const SENT_LABEL = 'Sent';
export const SENT_TEXT = 'Sent to Claude. It answers in the chat.';

/** The buttons whose message was sent, each by a key its card chooses. */
export function useSent(): { has(key: string): boolean; mark(key: string): void } {
  const [sent, setSent] = useState<ReadonlySet<string>>(new Set());
  return {
    has: (key) => sent.has(key),
    mark: (key) => setSent((was) => new Set(was).add(key)),
  };
}
