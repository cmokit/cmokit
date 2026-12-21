// A card shows what it shows as it stands now (ADR-0049). A host may draw a card again from the answer
// it was first handed, as Claude's iPhone app does when the person scrolls back to it, long after that
// answer stopped being true. Each answer a card shows carries, in _meta, the read that shows the same
// thing now, and the card shows that read's answer, or that it could not read it: never the one it was
// handed. Kept apart from the cards so a test reads it.
import { LATEST_META, SHOWN_META } from '../../src/fresh.ts';
import { type Result } from './call.ts';

/** The key in an answer's _meta that carries the read, as the server puts it there. */
export const FRESH_META = 'cmokit/fresh';

/** A call to one of CMOKit's tools. */
export type Call = { name: string; arguments: Record<string, unknown> };

/** The read an answer carries, or undefined when it carries none. */
export function freshCall(result: unknown): Call | undefined {
  const got = (result as Result | null)?._meta?.[FRESH_META] as
    { name?: unknown; arguments?: unknown } | undefined;
  if (!got || typeof got.name !== 'string' || !got.name) return undefined;
  const args =
    got.arguments && typeof got.arguments === 'object' && !Array.isArray(got.arguments)
      ? (got.arguments as Record<string, unknown>)
      : {};
  return { name: got.name, arguments: args };
}

/**
 * What the card shows: the answer to the read the handed answer carries, made with read, or the handed
 * answer itself only when it carries none. A read that fails comes back as its failure, never as the
 * handed answer, which may be long out of date: a card shows what is saved now or says it cannot.
 */
export async function current(
  handed: Result,
  read: (call: Call) => Promise<Result>,
): Promise<Result> {
  const call = freshCall(handed);
  if (!call) return handed;
  try {
    const now = await read(call);
    if (now.isError) return now;
    return now.structuredContent === undefined || now.structuredContent === null
      ? failed('CMOKit answered with nothing to show.')
      : now;
  } catch (error) {
    return failed(error instanceof Error ? error.message : String(error));
  }
}

const failed = (text: string): Result => ({ content: [{ type: 'text', text }], isError: true });

/**
 * Whether this copy of a card was replaced: Claude showed a newer copy of the same thing since, as the
 * read made now says. A copy that cannot tell, as one a card opened in place, is the newest.
 */
export function replaced(handed: unknown, now: unknown): boolean {
  const shown = metaOf(handed, SHOWN_META);
  const latest = metaOf(now, LATEST_META);
  return typeof shown === 'number' && typeof latest === 'number' && latest > shown;
}

/** A value an answer keeps in _meta under a key, or undefined. */
function metaOf(answer: unknown, key: string): unknown {
  if (!answer || typeof answer !== 'object') return undefined;
  const meta: unknown = Reflect.get(answer, '_meta');
  return meta && typeof meta === 'object' ? Reflect.get(meta, key) : undefined;
}
