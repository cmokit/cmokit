// What every card asks of its host besides tool calls (ADR-0049): a page opened outside Claude, and the
// next card opened in place. No card sends Claude a message: some hosts refuse one with no word to the
// person, so a step that needs Claude says to ask in the chat instead (ui/ask-in-chat.tsx).
import { type App } from '@modelcontextprotocol/ext-apps';
import { withBrand } from './brand.ts';
import { callTool, type Result } from './call.ts';
import { current } from './fresh.ts';
import { openLink } from './open.ts';
import { keepPlays } from './player.tsx';
import { trace } from './trace.ts';

export type Outcome = { tone: 'info' | 'warning' | 'error'; text: string };
export type { Result };

export const NOT_YET: Outcome = {
  tone: 'error',
  text: 'The card is not connected to Claude yet. Try again in a moment.',
};
export const textOf = (result: Result): string =>
  result.content?.find((c) => c.type === 'text')?.text ?? 'That did not work.';

/** Opens a page outside Claude by the host's open-link; null once it opened. */
export async function openHost(app: App | null | undefined, url: string): Promise<Outcome | null> {
  if (!app) return NOT_YET;
  return (await openLink(app, url))
    ? null
    : { tone: 'error', text: 'Claude did not open the link.' };
}

/**
 * Opens the next step's card in this card's frame (ADR-0049): calls the tool that shows it, on CMOKit
 * itself at the tap address, and answers its result for the frame to show, or what failed.
 */
export async function openCard(
  app: App | null | undefined,
  call: { name: string; arguments: Record<string, unknown> },
): Promise<{ opened: Result } | { failed: Outcome }> {
  if (!app) return { failed: NOT_YET };
  trace('click', { button: `open-${call.name}`, connected: true });
  try {
    const result = await callTool(app, withBrand(call));
    if (result.isError) return { failed: { tone: 'error', text: textOf(result) } };
    keepPlays(result);
    return { opened: result };
  } catch (failed) {
    return {
      failed: { tone: 'error', text: `Could not reach CMOKit: ${(failed as Error).message}` },
    };
  }
}

/** What to say in place of the card when it could not read what is saved now, or null when it could. */
export const unread = (result: Result): string | null =>
  result.isError ? `Could not reach CMOKit: ${textOf(result)}` : null;

/**
 * The answer a card shows for the one its host handed it: the same thing read again as it stands now,
 * as a host may hand a card an answer long out of date (ui/fresh.ts), or the read's failure, never the handed one.
 */
export const shownNow = (app: App, handed: unknown): Promise<Result> =>
  current(handed as Result, (call) => callTool(app, withBrand(call)));
