// What CMOKit saw of a brand's cards, hop by hop (ADR-0049): each card the host fetched and which build
// it got, each call a card's tool came in by, by the host or by a tap, and what came of it, and what
// each card reports of itself: that it loaded, the answers it got and whether they carried its tap
// address, each tap and the way it went. Read in order, the trace shows where a tap stops. It keeps
// no one's name, email or account, only which card, which tool and what happened, and only the latest
// rows, so it never grows.

/** How many of the latest rows a brand's trace keeps. */
export const TRACE_ROWS = 300;
/** The longest any one value in a row is kept. */
const MAX_TEXT = 300;
/** The fields a card's report may carry, each a short value. */
const CARD_FIELDS = [
  'event',
  'card',
  'build',
  'host',
  'server_tools',
  'tap',
  'path',
  'tool',
  'outcome',
  'detail',
  'button',
  'connected',
  'status',
  'structured',
  'meta',
  'via',
  'seq',
  'since_load',
] as const;

/** Where a row came from: the server itself, or a card's own report, with or without its tap address. */
export type TraceSource = 'server' | 'card' | 'card-unsigned';

/** One thing seen at one hop. */
export interface TraceRow {
  at: string;
  source: TraceSource;
  /** What happened, such as card-fetched, call, tap, tap-refused, or a card's own load, result, click, sent or outcome. */
  event: string;
  fields: Record<string, string | number | boolean>;
}

const clip = (value: unknown): string | number | boolean | undefined => {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string')
    return value.length > MAX_TEXT ? `${value.slice(0, MAX_TEXT)}…` : value;
  return undefined;
};

/** A row's fields, each kept short and plain; anything else is left out. */
export function traceFields(
  fields: Record<string, unknown>,
  only?: readonly string[],
): Record<string, string | number | boolean> {
  const kept: Record<string, string | number | boolean> = {};
  for (const [key, value] of Object.entries(fields)) {
    if (only && !only.includes(key)) continue;
    const plain = clip(value);
    if (plain !== undefined) kept[key] = plain;
  }
  return kept;
}

/** A card's report as kept: only the fields a card may send. */
export function cardReport(
  body: unknown,
): { event: string; fields: Record<string, string | number | boolean> } | undefined {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return undefined;
  const fields = traceFields(body as Record<string, unknown>, CARD_FIELDS);
  const event = fields.event;
  if (typeof event !== 'string' || !/^[a-z-]{1,30}$/.test(event)) return undefined;
  delete fields.event;
  return { event, fields };
}

/** A short id for a card's page as served, so a card's report names the build it runs. */
export async function buildOf(page: string): Promise<string> {
  const digest = new Uint8Array(
    await crypto.subtle.digest('SHA-256', new TextEncoder().encode(page)),
  );
  return [...digest.slice(0, 5)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Writes a row to the Worker's logs too, so the trace can be read there as well. */
export function logTrace(brand: string | undefined, row: Omit<TraceRow, 'at'>): void {
  console.log(
    JSON.stringify({ trace: row.event, brand: brand ?? null, source: row.source, ...row.fields }),
  );
}
