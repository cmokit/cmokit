// Hosted CMOKit's watch (ADR-0084): the tail Worker every other hosted Worker sends its events to. It
// keeps one log line per event in a locked bucket for a year, and emails the operator when a request
// fails, at most once in a quiet period, so an outage is found by an alert and not by a person.
//
// It runs only when another Worker does, so with no traffic it runs nothing (NFR-06). A line keeps
// what an operator needs to find a failure: the Worker, the time, the outcome, the method, the path
// without its query, the status, the exceptions and what the code logged. It never keeps headers or a
// query string, where a token or a code could be (NFR-05).

/** One event a Worker's tail sends, as much of it as the watch reads. */
export interface TailEvent {
  scriptName?: string | null;
  eventTimestamp?: number | null;
  outcome: string;
  event?: unknown;
  exceptions?: { name?: string; message?: string; timestamp?: number }[];
  logs?: { level?: string; message?: unknown; timestamp?: number }[];
}

/** One kept log line. */
export interface LogLine {
  at: string;
  worker: string;
  outcome: string;
  method?: string;
  path?: string;
  status?: number;
  exceptions: { name: string; message: string }[];
  logs: { level: string; message: string }[];
}

/** The part of an R2 bucket the watch writes and reads. */
export interface WatchBucket {
  put(key: string, value: string): Promise<unknown>;
  get(key: string): Promise<{ text(): Promise<string> } | null>;
}

/** The send_email binding, as much of it as an alert needs. */
export interface AlertMail {
  send(message: {
    from: { email: string; name: string };
    to: string;
    subject: string;
    text: string;
  }): Promise<unknown>;
}

export interface WatchEnv {
  LOGS: WatchBucket;
  /** Absent, nobody is emailed; the lines are still kept. */
  EMAIL?: AlertMail | undefined;
  ALERT_FROM?: string | undefined;
  ALERT_TO?: string | undefined;
}

/** Where kept lines go; the bucket's lock and expiry cover this prefix only. */
export const LOG_PREFIX = 'logs/';
/** When the last alert went, outside the lock so it can be written again. */
export const LAST_ALERT = 'state/last-alert';
/** After an alert, failures go unmailed this long, then the next one alerts again. */
export const QUIET = 15 * 60_000;
/** Failures an alert lists; the rest are counted. */
export const LISTED = 5;

/** A field of something read from the runtime, whatever its shape. */
function field(value: unknown, name: string): unknown {
  if (typeof value !== 'object' || value === null) return undefined;
  const entries: [string, unknown][] = Object.entries(value);
  return entries.find(([key]) => key === name)?.[1];
}

/** The method, path and status of a fetch event; nothing for any other kind. */
function request(event: unknown): Pick<LogLine, 'method' | 'path' | 'status'> {
  const req = field(event, 'request');
  const url = field(req, 'url');
  if (typeof url !== 'string') return {};
  let path: string;
  try {
    path = new URL(url).pathname;
  } catch {
    path = url.split(/[?#]/, 1)[0] ?? '';
  }
  const method = field(req, 'method');
  const status = field(field(event, 'response'), 'status');
  return {
    ...(typeof method === 'string' ? { method } : {}),
    path,
    ...(typeof status === 'number' ? { status } : {}),
  };
}

const text = (value: unknown): string =>
  typeof value === 'string' ? value : (JSON.stringify(value) ?? String(value));

/** One event as the line kept for it. */
export function lineFor(event: TailEvent, now: number): LogLine {
  return {
    at: new Date(event.eventTimestamp ?? now).toISOString(),
    worker: event.scriptName ?? 'unknown',
    outcome: event.outcome,
    ...request(event.event),
    exceptions: (event.exceptions ?? []).map((e) => ({
      name: e.name ?? 'Error',
      message: e.message ?? '',
    })),
    logs: (event.logs ?? []).map((l) => ({
      level: l.level ?? 'log',
      message: (Array.isArray(l.message) ? l.message : [l.message]).map(text).join(' '),
    })),
  };
}

/** A line is a failure when the Worker didn't finish, threw, or answered with a server error. */
export function failed(line: LogLine): boolean {
  return (
    line.outcome !== 'ok' ||
    line.exceptions.length > 0 ||
    (line.status !== undefined && line.status >= 500)
  );
}

/** The key a batch is kept under: by hour, so a day or an hour is read by its prefix. */
export function keyFor(lines: readonly LogLine[], now: number, id: string): string {
  const first = lines[0]?.at ?? new Date(now).toISOString();
  const day = first.slice(0, 10).replaceAll('-', '/');
  return `${LOG_PREFIX}${day}/${first.slice(11, 13)}/${first}-${id}.ndjson`;
}

/** The alert for failures, naming each Worker that failed and listing the first few. */
export function alertFor(failures: readonly LogLine[]): { subject: string; text: string } {
  const workers = [...new Set(failures.map((f) => f.worker))].toSorted();
  const n = failures.length;
  const listed = failures.slice(0, LISTED).map((f) => {
    const where = f.path === undefined ? '' : ` ${[f.method, f.path].filter(Boolean).join(' ')}`;
    const why =
      f.exceptions[0] === undefined
        ? f.status === undefined
          ? f.outcome
          : String(f.status)
        : `${f.exceptions[0].name}: ${f.exceptions[0].message}`;
    return `- ${f.at} ${f.worker}${where}: ${why}`;
  });
  const more = n > LISTED ? [`and ${n - LISTED} more`] : [];
  return {
    subject: `CMOKit: ${n} ${n === 1 ? 'failure' : 'failures'} on ${workers.join(', ')}`,
    text: [
      ...listed,
      ...more,
      '',
      `Failures in the next ${QUIET / 60_000} minutes send no alert. Every line is kept in the logs bucket under ${LOG_PREFIX}.`,
    ].join('\n'),
  };
}

/** Whether an alert goes now, given when the last one went. */
export function alertDue(last: number | undefined, now: number): boolean {
  return last === undefined || now - last >= QUIET;
}

/** Keeps every event's line, then alerts on failures unless one went in the quiet period. */
export async function watch(
  events: readonly TailEvent[],
  env: WatchEnv,
  now: number,
  id: string,
): Promise<{ kept: number; alerted: boolean }> {
  if (events.length === 0) return { kept: 0, alerted: false };
  const lines = events.map((event) => lineFor(event, now));
  await env.LOGS.put(
    keyFor(lines, now, id),
    lines.map((line) => JSON.stringify(line)).join('\n') + '\n',
  );
  const failures = lines.filter(failed);
  if (failures.length === 0 || !env.EMAIL || !env.ALERT_FROM || !env.ALERT_TO)
    return { kept: lines.length, alerted: false };
  const kept = await env.LOGS.get(LAST_ALERT);
  const last = kept ? Number(await kept.text()) : undefined;
  if (!alertDue(Number.isFinite(last) ? last : undefined, now))
    return { kept: lines.length, alerted: false };
  const { subject, text: body } = alertFor(failures);
  await env.EMAIL.send({
    from: { email: env.ALERT_FROM, name: 'CMOKit' },
    to: env.ALERT_TO,
    subject,
    text: body,
  });
  // Written once the alert went, so a send that fails is tried again by the next failure.
  await env.LOGS.put(LAST_ALERT, String(now));
  return { kept: lines.length, alerted: true };
}

/** The tail Worker: every hosted Worker names it as its tail consumer. */
export function createWatchWorker(): {
  tail(events: TailEvent[], env: WatchEnv): Promise<void>;
} {
  return {
    async tail(events, env) {
      await watch(events, env, Date.now(), crypto.randomUUID());
    },
  };
}
