// A card shows what it shows as it stands now (ADR-0049). A host may draw a card again from the answer
// it was first handed, as Claude's iPhone app does when the person scrolls back to it, long after that
// answer stopped being true. Each answer a card shows carries, in _meta, the read that shows the same
// thing now, and the card shows that read's answer, falling back to the one it was handed only when the
// read fails. Kept apart from the cards so a test reads it.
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
 * answer itself when it carries none or the read fails.
 */
export async function current(
  handed: Result,
  read: (call: Call) => Promise<Result>,
): Promise<Result> {
  const call = freshCall(handed);
  if (!call) return handed;
  try {
    const now = await read(call);
    return now.isError || now.structuredContent === undefined || now.structuredContent === null
      ? handed
      : now;
  } catch {
    return handed;
  }
}
