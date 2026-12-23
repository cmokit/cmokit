// A card's taps by their keys (ADR-0081): the key a card's call carries, and the answer a tap made
// again gets, from the brand's store.

import { CARD_CALL_KEY } from './fresh.ts';
import type { CustomerCalls } from './tools.ts';

/** Where a call carries what the model is not handed. */
const CALL_META = '_meta';
/** A card call's key, as the card sent it in _meta: letters, digits and dashes (ADR-0081). */
const KEY = /^[A-Za-z0-9-]{16,64}$/;
/** How long a tap made again waits on the first while it runs, and how often it looks. */
const EARLIER_WAIT_MS = 10_000;
const EARLIER_LOOK_MS = 250;

/** The key a tool call carries from a card, with its tool, or undefined for any other call. */
export function cardCallKey(message: {
  method?: string | undefined;
  params?: Record<string, unknown> | undefined;
}): { key: string; tool: string } | undefined {
  if (message.method !== 'tools/call') return undefined;
  const meta = message.params?.[CALL_META];
  const key: unknown =
    meta && typeof meta === 'object' ? Reflect.get(meta, CARD_CALL_KEY) : undefined;
  const tool: unknown = message.params?.name;
  return typeof key === 'string' && KEY.test(key) && typeof tool === 'string'
    ? { key, tool }
    : undefined;
}

/**
 * The answer a tap made again gets: the first one's, once that has one; a word to look again, while it
 * still runs past the wait; or undefined for a tap not made before, which now runs.
 */
export async function earlierCall(
  customer: Pick<CustomerCalls, 'cardCallBegin'>,
  person: string,
  { key, tool }: { key: string; tool: string },
  wait: { most: number; every: number } = { most: EARLIER_WAIT_MS, every: EARLIER_LOOK_MS },
): Promise<{ result: unknown } | undefined> {
  for (let waited = 0; ; waited += wait.every) {
    const begun = await customer.cardCallBegin(person, key, tool);
    if (begun.state === 'new') return undefined;
    if (begun.state === 'done') return { result: begun.answer };
    if (waited >= wait.most)
      return {
        result: {
          content: [
            { type: 'text', text: 'CMOKit is still saving this tap. Look again in a moment.' },
          ],
          isError: true,
        },
      };
    await new Promise((done) => setTimeout(done, wait.every));
  }
}
