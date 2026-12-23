// A card's own call to one of CMOKit's tools (ADR-0049, CNT-34). A host may refuse a call a card asks
// it to make, or answer without making it, so each answer a card shows carries, in _meta, where that
// card's taps go on CMOKit itself; a tap goes there first, and through the host only when the card has
// no such address or cannot reach it. Either way an answer with nothing in it is not taken for a save,
// and both ways carry the tap's one key, so a tap that reached CMOKit and lost its answer is not made twice.
import { type App } from '@modelcontextprotocol/ext-apps';
import { CARD_CALL_KEY, CARD_CALL_META } from '../../src/fresh.ts';
import { TAP_LAPSED, TAP_STAY } from '../../src/taps.ts';
import { trace, traceHost } from './trace.ts';

/** A tool's result as a card reads it, with the shape a card expects its structured content to have. */
export type Result<Structured = unknown> = {
  structuredContent?: Structured | undefined;
  content?: { type: string; text?: string | undefined }[] | undefined;
  isError?: boolean | undefined;
  _meta?: Record<string, unknown> | undefined;
};
type Call = { name: string; arguments?: Record<string, unknown> };
/** Where a call or an answer carries what the model is not handed. */
const META = '_meta';

/** Where this card's taps go, as CMOKit's latest answer to it gave it. */
let tap: string | undefined;

/** Keeps where the card's taps go, from an answer that carries it, and whether it did. */
function keep(result: unknown): boolean {
  const got = (result as Result | null)?._meta?.['cmokit/tap'];
  if (typeof got === 'string' && /^https?:\/\//.test(got)) tap = got;
  return typeof got === 'string';
}

/** Keeps where the card's taps go, from an answer the host hands the card, and reports what came (ADR-0049). */
export function keepTap(result: unknown): void {
  const carried = keep(result);
  const read = result as Result | null;
  trace('result', {
    tap: carried,
    structured: read?.structuredContent !== undefined && read?.structuredContent !== null,
    meta: Boolean(read?._meta),
  });
}

/** Whether CMOKit refused a tap because its address lapsed or was never sealed there (ADR-0049). */
export const lapsed = (status: number): boolean => status === TAP_LAPSED;

/** An answer that says what failed, in a result's shape. */
const failed = (text: string): Result => ({ content: [{ type: 'text', text }], isError: true });

/**
 * Calls one of CMOKit's tools for the card: on CMOKit itself, at the card's tap address, and through
 * the host only where the card has none or cannot reach CMOKit. A result with no record in it and no
 * error, as a host that made no call gives, comes back as an error that says so.
 */
export function callTool(
  app: App,
  call: Call,
  // stay: a read of another card's tool that opens no card, as the brief card's read of what comes
  // next, so the card keeps its own taps (ADR-0089).
  options: { stay?: boolean } = {},
): Promise<Result> {
  // A tap address works once, and each answer carries the next (ADR-0089), so a card's calls go one
  // at a time, each with the address the last one's answer gave.
  const turn = queue.then(() => send(app, call, options));
  queue = turn.catch(() => undefined);
  return turn;
}

/** The card's calls in flight, in order: each waits for the one before. */
let queue: Promise<unknown> = Promise.resolve();

async function send(app: App, call: Call, options: { stay?: boolean }): Promise<Result> {
  traceHost(app);
  const done = (result: Result): Result => {
    const said = result.isError ? result.content?.find((c) => c.type === 'text')?.text : undefined;
    trace('outcome', {
      tool: call.name,
      outcome: result.isError ? 'error' : 'saved',
      ...(said ? { detail: said } : {}),
    });
    return result;
  };
  let result: Result | undefined;
  let unreached = '';
  // One key for this tap, on every way it goes, so CMOKit applies it once (ADR-0081).
  const key = crypto.randomUUID();
  if (tap) {
    trace('call', { tool: call.name, path: 'tap' });
    try {
      const response = await fetch(tap, {
        method: 'POST',
        headers: { 'content-type': 'text/plain' },
        body: JSON.stringify({
          ...call,
          [META]: { [CARD_CALL_KEY]: key, ...(options.stay ? { [TAP_STAY]: true } : {}) },
        }),
      });
      trace('answer', { tool: call.name, path: 'tap', status: response.status });
      if (lapsed(response.status)) {
        // The address lapsed, as on a card drawn again long after it was shown: the call goes
        // through Claude instead, and its answer carries a new address.
        tap = undefined;
        trace('lapsed', { tool: call.name });
      } else {
        result = (await response.json()) as Result;
        // CMOKit's own answer to a tap carries this card's next address, whatever it read.
        keep(result);
      }
    } catch (error) {
      unreached = `CMOKit could not be reached from the card (${(error as Error).message}), and `;
      trace('unreached', { tool: call.name, path: 'tap', detail: (error as Error).message });
    }
  }
  if (!result) {
    trace('call', { tool: call.name, path: 'host' });
    try {
      // Marked as the card's own, so CMOKit never takes it for Claude showing a new copy.
      result = await app.callServerTool({
        ...call,
        [META]: { [CARD_CALL_META]: true, [CARD_CALL_KEY]: key },
      });
      trace('answer', {
        tool: call.name,
        path: 'host',
        structured: result?.structuredContent !== undefined && result?.structuredContent !== null,
      });
    } catch (error) {
      return done(failed(`${unreached}Claude did not make the call: ${(error as Error).message}`));
    }
    // Through Claude, the answer to a read that opens no card carries the other card's address.
    if (!options.stay) keep(result);
  }
  if (
    !result.isError &&
    (result.structuredContent === undefined || result.structuredContent === null)
  ) {
    const said = result.content?.find((c) => c.type === 'text')?.text;
    return done(failed(`${unreached}Claude answered without CMOKit${said ? `: ${said}` : '.'}`));
  }
  return done(result);
}
