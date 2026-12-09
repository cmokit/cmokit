// What every card asks of its host besides tool calls (ADR-0049): a message to Claude in the person's
// words, and a page opened outside Claude. Some hosts refuse a card's message, as Claude on iPhone
// does, so a button that only shows the next card opens it in place instead (ui/opened.tsx).
import { type App } from '@modelcontextprotocol/ext-apps';
import { withBrand } from './brand.ts';
import { callTool } from './call.ts';
import { openLink } from './open.ts';
import { keepPlays } from './player.tsx';
import { trace } from './trace.ts';

export type Outcome = { tone: 'info' | 'warning' | 'error'; text: string };
export type Result = { structuredContent?: unknown; content?: { type: string; text?: string }[]; isError?: boolean; _meta?: Record<string, unknown> };

export const NOT_YET: Outcome = { tone: 'error', text: 'The card is not connected to Claude yet. Try again in a moment.' };
export const textOf = (result: Result): string => result.content?.find((c) => c.type === 'text')?.text ?? 'That did not work.';

/** Sends Claude a message in the person's words; null once the host took it. */
export async function askHost(app: App | null | undefined, text: string): Promise<Outcome | null> {
  if (!app) return NOT_YET;
  try {
    const { isError } = await app.sendMessage({ role: 'user', content: [{ type: 'text', text }] });
    trace('message', { outcome: isError ? 'refused' : 'sent' });
    return isError ? { tone: 'error', text: 'Claude did not take the message. Ask in the chat instead.' } : null;
  } catch (failed) {
    trace('message', { outcome: 'failed', detail: (failed as Error).message });
    return { tone: 'error', text: `That did not work: ${(failed as Error).message}` };
  }
}

/** Opens a page outside Claude by the host's open-link; null once it opened. */
export async function openHost(app: App | null | undefined, url: string): Promise<Outcome | null> {
  if (!app) return NOT_YET;
  return await openLink(app, url) ? null : { tone: 'error', text: 'Claude did not open the link.' };
}

/**
 * Opens the next step's card in this card's frame (ADR-0049): calls the tool that shows it, on CMOKit
 * itself at the tap address, and answers its result for the frame to show, or what failed.
 */
export async function openCard(app: App | null | undefined, call: { name: string; arguments: Record<string, unknown> }): Promise<{ opened: Result } | { failed: Outcome }> {
  if (!app) return { failed: NOT_YET };
  trace('click', { button: `open-${call.name}`, connected: true });
  try {
    const result = await callTool(app, withBrand(call));
    if (result.isError) return { failed: { tone: 'error', text: textOf(result) } };
    keepPlays(result);
    return { opened: result };
  } catch (failed) {
    return { failed: { tone: 'error', text: `Could not reach CMOKit: ${(failed as Error).message}` } };
  }
}
