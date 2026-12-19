// The issuer's tables are made once per database, and a request never waits on making them that
// another request started: a Worker drops a promise that settles after the request that made it has
// ended, so a shared one left every later sign-in failing until the Worker restarted.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SCHEMA, ensureSchema } from '../src/index.ts';

test('a request makes the tables itself when another request is still making them, and once they are made no one makes them again', async () => {
  const batches: string[] = [];
  let first = true;
  const db = {
    prepare: (statement: string) => statement,
    exec: () => undefined,
    batch: (statements: string[]) => {
      batches.push(`${statements.length}`);
      if (first) {
        first = false;
        return new Promise(() => {}); // the request that started it ended, so it never settles
      }
      return Promise.resolve([]);
    },
  };
  void ensureSchema(db);
  const later = await Promise.race([
    ensureSchema(db).then(() => 'made'),
    new Promise((done) => setTimeout(() => done('waited on the other request'), 100)),
  ]);
  assert.equal(later, 'made');
  await ensureSchema(db);
  assert.deepEqual(
    batches,
    [`${SCHEMA.length}`, `${SCHEMA.length}`],
    'made twice while unmade, then never again',
  );
});
