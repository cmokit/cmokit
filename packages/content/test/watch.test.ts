import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  LAST_ALERT,
  LISTED,
  LOG_PREFIX,
  QUIET,
  alertDue,
  alertFor,
  createWatchWorker,
  failed,
  keyFor,
  lineFor,
  watch,
  type AlertMail,
  type LogLine,
  type TailEvent,
  type WatchBucket,
} from '../src/watch.ts';

/** The status a kept line names, read as text so the test trusts nothing it parses. */
const lineStatus = (line: string) => Number(/"status":(\d+)/.exec(line)?.[1]);

const NOW = Date.parse('2026-12-23T09:30:00.000Z');

function bucket(): WatchBucket & { kept: Map<string, string> } {
  const kept = new Map<string, string>();
  return {
    kept,
    put: async (key, value) => void kept.set(key, value),
    get: async (key) => (kept.has(key) ? { text: async () => kept.get(key)! } : null),
  };
}

type Sent = Parameters<AlertMail['send']>[0];

function mail(): AlertMail & { sent: Sent[] } {
  const sent: Sent[] = [];
  return {
    sent,
    send: async (message) => void sent.push(message),
  };
}

const fetchEvent = (url: string, status: number, extra: Partial<TailEvent> = {}): TailEvent => ({
  scriptName: 'cmokit-issuer',
  eventTimestamp: NOW - 1000,
  outcome: 'ok',
  event: {
    request: { url, method: 'POST', headers: { authorization: 'Bearer secret' } },
    response: { status },
  },
  ...extra,
});

test('a line keeps the Worker, time, outcome, method, path and status, and never the query or headers', () => {
  const line = lineFor(
    fetchEvent('https://auth.cmokit.ai/callback?code=one-time&state=s', 302, {
      logs: [{ level: 'warn', message: ['slow', { ms: 900 }] }],
    }),
    NOW,
  );
  assert.deepEqual(line, {
    at: new Date(NOW - 1000).toISOString(),
    worker: 'cmokit-issuer',
    outcome: 'ok',
    method: 'POST',
    path: '/callback',
    status: 302,
    exceptions: [],
    logs: [{ level: 'warn', message: 'slow {"ms":900}' }],
  });
  const kept = JSON.stringify(line);
  for (const secret of ['one-time', 'state=s', 'Bearer secret'])
    assert.equal(kept.includes(secret), false);
});

test('an event with no request, a bad URL, or nothing named keeps what it has', () => {
  assert.deepEqual(
    lineFor({ outcome: 'exception', exceptions: [{}], logs: [{ message: 'hi' }] }, NOW),
    {
      at: new Date(NOW).toISOString(),
      worker: 'unknown',
      outcome: 'exception',
      exceptions: [{ name: 'Error', message: '' }],
      logs: [{ level: 'log', message: 'hi' }],
    },
  );
  assert.equal(lineFor({ outcome: 'ok', event: { cron: '0 3 * * *' } }, NOW).path, undefined);
  assert.equal(lineFor({ outcome: 'ok', event: 'scheduled' }, NOW).path, undefined);
  const odd = lineFor({ outcome: 'ok', event: { request: { url: 'not a url?x=1#y' } } }, NOW);
  assert.equal(odd.path, 'not a url');
  assert.equal(odd.method, undefined);
  assert.equal(odd.status, undefined);
});

test('a failure is an outcome other than ok, an exception, or a server error', () => {
  const ok = lineFor(fetchEvent('https://mcp.cmokit.ai/mcp', 200), NOW);
  assert.equal(failed(ok), false);
  assert.equal(failed({ ...ok, status: 499 }), false, 'a client error is the client’s');
  assert.equal(failed({ ...ok, status: 500 }), true);
  assert.equal(failed({ ...ok, outcome: 'exceededCpu' }), true);
  assert.equal(failed({ ...ok, exceptions: [{ name: 'Error', message: 'boom' }] }), true);
  const { status: _, ...noStatus } = ok;
  assert.equal(failed(noStatus), false);
});

test('a batch is kept under its first line’s day and hour', () => {
  const line = lineFor(fetchEvent('https://mcp.cmokit.ai/mcp', 200), NOW);
  assert.equal(keyFor([line], NOW, 'abc'), `${LOG_PREFIX}2026/12/23/09/${line.at}-abc.ndjson`);
  assert.equal(
    keyFor([], NOW, 'abc'),
    `${LOG_PREFIX}2026/12/23/09/${new Date(NOW).toISOString()}-abc.ndjson`,
  );
});

const failure = (worker: string, i: number, extra: Partial<LogLine>): LogLine => ({
  at: `2026-12-23T09:0${i}:00.000Z`,
  worker,
  outcome: 'ok',
  exceptions: [],
  logs: [],
  ...extra,
});

test('an alert names each Worker that failed, lists the first few, and counts the rest', () => {
  const failures = [
    failure('cmokit-issuer', 0, {
      method: 'GET',
      path: '/account',
      exceptions: [{ name: 'Error', message: 'promise from an ended request' }],
    }),
    failure('cmokit-content', 1, { method: 'POST', path: '/mcp', status: 503 }),
    failure('cmokit-content', 2, { outcome: 'exceededCpu' }),
    ...Array.from({ length: LISTED }, (_, i) => failure('cmokit-issuer', 3, { status: 500 + i })),
  ];
  const { subject, text } = alertFor(failures);
  assert.equal(subject, `CMOKit: ${failures.length} failures on cmokit-content, cmokit-issuer`);
  const lines = text.split('\n');
  assert.equal(lines.filter((l) => l.startsWith('- ')).length, LISTED);
  assert.equal(
    lines[0],
    '- 2026-12-23T09:00:00.000Z cmokit-issuer GET /account: Error: promise from an ended request',
  );
  assert.equal(lines[1], '- 2026-12-23T09:01:00.000Z cmokit-content POST /mcp: 503');
  assert.equal(lines[2], '- 2026-12-23T09:02:00.000Z cmokit-content: exceededCpu');
  assert.ok(lines.includes(`and ${failures.length - LISTED} more`));
  assert.match(text, new RegExp(`next ${QUIET / 60_000} minutes`));

  const one = alertFor([failure('cmokit-issuer', 0, { path: '/x', status: 500 })]);
  assert.equal(one.subject, 'CMOKit: 1 failure on cmokit-issuer');
  assert.equal(one.text.split('\n')[0], '- 2026-12-23T09:00:00.000Z cmokit-issuer /x: 500');
  assert.equal(one.text.includes(' more'), false);
});

test('an alert is due with none before, or once the quiet period has passed', () => {
  assert.equal(alertDue(undefined, NOW), true);
  assert.equal(alertDue(NOW - QUIET, NOW), true);
  assert.equal(alertDue(NOW - QUIET + 1, NOW), false);
});

test('the watch keeps every event, alerts on failures once in the quiet period, and again after it', async () => {
  const LOGS = bucket();
  const EMAIL = mail();
  const env = { LOGS, EMAIL, ALERT_FROM: 'alerts@cmokit.ai', ALERT_TO: 'operator@example.com' };
  const events = [
    fetchEvent('https://mcp.cmokit.ai/mcp', 200),
    fetchEvent('https://auth.cmokit.ai/token', 500),
  ];
  assert.deepEqual(await watch(events, env, NOW, 'a'), { kept: 2, alerted: true });
  const [key] = [...LOGS.kept.keys()].filter((k) => k.startsWith(LOG_PREFIX));
  const kept = LOGS.kept
    .get(key!)!
    .trimEnd()
    .split('\n')
    .map((l) => lineStatus(l));
  assert.deepEqual(kept, [200, 500]);
  assert.equal(EMAIL.sent.length, 1);
  assert.equal(EMAIL.sent[0]!.to, 'operator@example.com');
  assert.equal(LOGS.kept.get(LAST_ALERT), String(NOW));

  assert.deepEqual(await watch(events, env, NOW + QUIET - 1, 'b'), { kept: 2, alerted: false });
  assert.equal(EMAIL.sent.length, 1, 'quiet');
  assert.deepEqual(await watch(events, env, NOW + QUIET, 'c'), { kept: 2, alerted: true });
  assert.equal(EMAIL.sent.length, 2);
  assert.equal([...LOGS.kept.keys()].filter((k) => k.startsWith(LOG_PREFIX)).length, 3);
});

test('a send that fails leaves the next failure free to alert', async () => {
  const LOGS = bucket();
  const EMAIL: AlertMail = {
    send: async () => {
      throw new Error('mail down');
    },
  };
  const env = { LOGS, EMAIL, ALERT_FROM: 'alerts@cmokit.ai', ALERT_TO: 'operator@example.com' };
  await assert.rejects(
    watch([fetchEvent('https://mcp.cmokit.ai/mcp', 500)], env, NOW, 'a'),
    /mail down/,
  );
  assert.equal(LOGS.kept.has(LAST_ALERT), false);
  assert.equal(
    [...LOGS.kept.keys()].filter((k) => k.startsWith(LOG_PREFIX)).length,
    1,
    'still kept',
  );
});

test('with no failures, no mail set up, or no events, nothing is sent', async () => {
  const LOGS = bucket();
  const EMAIL = mail();
  const full = { LOGS, EMAIL, ALERT_FROM: 'alerts@cmokit.ai', ALERT_TO: 'operator@example.com' };
  const failing = [fetchEvent('https://mcp.cmokit.ai/mcp', 500)];
  assert.deepEqual(await watch([fetchEvent('https://mcp.cmokit.ai/mcp', 200)], full, NOW, 'a'), {
    kept: 1,
    alerted: false,
  });
  for (const env of [
    { LOGS },
    { LOGS, EMAIL, ALERT_FROM: 'alerts@cmokit.ai' },
    { LOGS, EMAIL, ALERT_TO: 'operator@example.com' },
  ])
    assert.deepEqual(await watch(failing, env, NOW, 'b'), { kept: 1, alerted: false });
  assert.deepEqual(await watch([], full, NOW, 'c'), { kept: 0, alerted: false });
  assert.equal(EMAIL.sent.length, 0);

  // A stored time that isn't a number is no time: the alert goes.
  LOGS.kept.set(LAST_ALERT, 'garbled');
  assert.deepEqual(await watch(failing, full, NOW, 'd'), { kept: 1, alerted: true });
});

test('the tail Worker keeps the events it is sent', async () => {
  const LOGS = bucket();
  await createWatchWorker().tail([fetchEvent('https://mcp.cmokit.ai/mcp', 200)], { LOGS });
  assert.equal([...LOGS.kept.keys()].filter((k) => k.startsWith(LOG_PREFIX)).length, 1);
});

test('a method or status of another type is left out, and exactly as many failures as are listed adds no count', () => {
  const odd = lineFor(
    {
      outcome: 'ok',
      event: {
        request: { url: 'https://mcp.cmokit.ai/mcp', method: 5 },
        response: { status: '500' },
      },
    },
    NOW,
  );
  assert.equal('method' in odd, false);
  assert.equal('status' in odd, false);
  const listed = Array.from({ length: LISTED }, (_, i) =>
    failure('cmokit-issuer', i, { status: 500 }),
  );
  assert.equal(alertFor(listed).text.includes(' more'), false);
});

test('an alert comes from CMOKit at the sender address', async () => {
  const EMAIL = mail();
  await watch(
    [fetchEvent('https://mcp.cmokit.ai/mcp', 500)],
    { LOGS: bucket(), EMAIL, ALERT_FROM: 'alerts@cmokit.ai', ALERT_TO: 'operator@example.com' },
    NOW,
    'a',
  );
  assert.deepEqual(EMAIL.sent[0]!.from, { email: 'alerts@cmokit.ai', name: 'CMOKit' });
});
