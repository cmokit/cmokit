// The issuer's Worker as the Workers runtime runs it between requests: a request that ends takes
// its unfinished work with it, so whatever it started on the database never settles. Better Auth
// runs on a stand-in for D1 over Node's SQLite, which can be held, as an ended request's work is.

import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { test } from 'node:test';

// The Worker imports the Workers runtime's entrypoint class; on Node it is a stand-in.
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === 'cloudflare:workers') {
      return {
        url: 'data:text/javascript,export class WorkerEntrypoint { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }',
        shortCircuit: true,
      };
    }
    return next(specifier, context);
  },
});

const { createIssuerWorker } = await import('../src/worker.ts');
type Env = import('../src/worker.ts').IssuerEnv;

const AUDIENCE = 'https://content.example/mcp';

/** A value as D1 binds it: true and false as 1 and 0, a date as its ISO text, nothing as null. */
function bound(value: unknown): SQLInputValue {
  if (typeof value === 'boolean') return Number(value);
  if (value instanceof Date) return value.toISOString();
  if (value === undefined || value === null) return null;
  if (
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'bigint' ||
    value instanceof Uint8Array
  )
    return value;
  throw new Error(`D1 binds no ${typeof value}`);
}

/**
 * D1 over Node's SQLite: each call answers after the call that sent it returns, as D1 does. While
 * `held`, nothing answers, as nothing does for a request that has ended.
 */
function d1() {
  const db = new DatabaseSync(':memory:');
  const state = { held: false };
  const later = <T>(work: () => T): Promise<T> =>
    state.held ? new Promise<T>(() => {}) : Promise.resolve().then(work);
  const run = (query: string, values: unknown[]) => {
    const statement = db.prepare(query);
    const params = values.map(bound);
    if (statement.columns().length) return { results: statement.all(...params), meta: {} };
    const done = statement.run(...params);
    return {
      results: [],
      meta: { changes: Number(done.changes), last_row_id: Number(done.lastInsertRowid) },
    };
  };
  interface Statement {
    query: string;
    values: unknown[];
    bind(...values: unknown[]): Statement;
    first(): Promise<unknown>;
    all(): Promise<unknown>;
    run(): Promise<unknown>;
  }
  const statement = (query: string, values: unknown[] = []): Statement => ({
    query,
    values,
    bind: (...more) => statement(query, more),
    first: () => later(() => run(query, values).results[0] ?? null),
    all: () => later(() => run(query, values)),
    run: () => later(() => run(query, values)),
  });
  const database = {
    prepare: (query: string) => statement(query),
    exec: (query: string) => later(() => db.exec(query)),
    batch: (statements: Statement[]) =>
      later(() => statements.map((each) => run(each.query, each.values))),
  };
  return { database, state };
}

test('a request that ends while the issuer is being set up leaves nothing for later requests to wait on', async () => {
  const { Issuer } = createIssuerWorker();
  const { database, state } = d1();
  const unused = {
    idFromName: (name: string) => name,
    get: () => ({ fetch: () => Promise.resolve(new Response(null, { status: 404 })) }),
  };
  const env: Env = {
    DB: database,
    CREDENTIAL_KEY: 'test-credential-key-of-the-content-server',
    OAUTH_KV: {
      list: () => Promise.resolve({ keys: [], list_complete: true }),
      delete: () => Promise.resolve(),
    },
    IDENTITIES: unused,
    PEOPLE: unused,
    ISSUER_URL: 'https://auth.example',
    AUDIENCE,
  };
  const request = () => new Issuer({ waitUntil() {}, passThroughOnException() {} }, env);

  // The first request makes the issuer, and ends before Better Auth has read the database.
  state.held = true;
  void request().validateToken(AUDIENCE, 'a-token');
  await new Promise((done) => setTimeout(done, 50));
  state.held = false;

  let timer: ReturnType<typeof setTimeout> | undefined;
  const later = await Promise.race([
    request()
      .validateToken(AUDIENCE, 'a-token')
      .then((valid) => ({ answered: valid })),
    new Promise((done) => {
      timer = setTimeout(() => done('waited on the request that ended'), 2000);
    }),
  ]);
  clearTimeout(timer);
  assert.deepEqual(later, { answered: null }, 'the next request answers on its own');
});
