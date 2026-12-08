// A card's own call to one of CMOKit's tools (ADR-0049, CNT-34). A host may refuse a call a card asks
// it to make, or answer without making it, so each answer a card shows carries, in _meta, where that
// card's taps go on CMOKit itself; a tap goes there first, and through the host only when the card has
// no such address or cannot reach it. Either way an answer with nothing in it is not taken for a save.
import { type App } from '@modelcontextprotocol/ext-apps';

/** A tool's result as a card reads it. */
export type Result = { structuredContent?: unknown; content?: { type: string; text?: string }[]; isError?: boolean; _meta?: Record<string, unknown> };
type Call = { name: string; arguments?: Record<string, unknown> };

/** Where this card's taps go, as CMOKit's latest answer to it gave it. */
let tap: string | undefined;

/** Keeps where the card's taps go, from an answer that carries it. */
export function keepTap(result: unknown): void {
  const got = (result as Result | null)?._meta?.['cmokit/tap'];
  if (typeof got === 'string' && /^https?:\/\//.test(got)) tap = got;
}

/** An answer that says what failed, in a result's shape. */
const failed = (text: string): Result => ({ content: [{ type: 'text', text }], isError: true });

/**
 * Calls one of CMOKit's tools for the card: on CMOKit itself, at the card's tap address, and through
 * the host only where the card has none or cannot reach CMOKit. A result with no record in it and no
 * error, as a host that made no call gives, comes back as an error that says so.
 */
export async function callTool(app: App, call: Call): Promise<Result> {
  let result: Result | undefined;
  let unreached = '';
  if (tap) {
    try {
      const response = await fetch(tap, { method: 'POST', headers: { 'content-type': 'text/plain' }, body: JSON.stringify(call) });
      result = await response.json() as Result;
    } catch (error) {
      unreached = `CMOKit could not be reached from the card (${(error as Error).message}), and `;
    }
  }
  if (!result) {
    try {
      result = await app.callServerTool(call) as Result;
    } catch (error) {
      return failed(`${unreached}Claude did not make the call: ${(error as Error).message}`);
    }
  }
  keepTap(result);
  if (!result.isError && (result.structuredContent === undefined || result.structuredContent === null)) {
    const said = result.content?.find((c) => c.type === 'text')?.text;
    return failed(`${unreached}Claude answered without CMOKit${said ? `: ${said}` : '.'}`);
  }
  return result;
}
