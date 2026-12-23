// The issuer's part of the nightly backup (NFR-07), read from a database made by the issuer's own
// migrations, so a table added later is backed up without this test naming it.

import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { issuerBackup } from '../src/backup.ts';
import { migrateIssuer } from '../src/migrations.ts';

/** What the backup leaves out: what lasts minutes or days, signs a person in, or only counts toward a limit. */
const LEFT_OUT = ['codeSend', 'session', 'verification'];

test("the issuer's backup holds every table but sign-in sessions, verification values and code sends", async () => {
  const db = new DatabaseSync(':memory:');
  await migrateIssuer(db);
  const at = '2026-11-01T00:00:00.000Z';
  db.prepare(
    'INSERT INTO "user" (id, name, email, emailVerified, createdAt, updatedAt) VALUES (?, ?, ?, 1, ?, ?)',
  ).run('p1', 'Ada', 'ada@example.com', at, at);
  db.prepare('INSERT INTO "brand" (id, person, slug, name, addedAt) VALUES (?, ?, ?, ?, ?)').run(
    'b1',
    'p1',
    'acme',
    null,
    1,
  );
  db.prepare(
    'INSERT INTO "session" (id, expiresAt, token, createdAt, updatedAt, userId) VALUES (?, ?, ?, ?, ?, ?)',
  ).run('s1', at, 'live-token', at, at, 'p1');
  db.prepare(
    'INSERT INTO "verification" (id, identifier, value, expiresAt, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, ?)',
  ).run('v1', 'sign-in-otp-ada@example.com', '123456', at, at, at);
  db.prepare('INSERT INTO "codeSend" (id, key, at) VALUES (?, ?, ?)').run('c1', 'sent-hash', 1);

  const every = db
    .prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
    )
    .all()
    .map((row) => String(row.name));
  const { tables } = await issuerBackup(db);
  assert.deepEqual(
    Object.keys(tables),
    every.filter((name) => !LEFT_OUT.includes(name)),
  );
  assert.ok(Object.keys(tables).includes('emailAddress'), 'a table a migration added is in it');
  assert.deepEqual(
    tables.brand?.map((row) => [row.person, row.slug]),
    [['p1', 'acme']],
  );
  const kept = JSON.stringify(tables);
  for (const secret of ['live-token', '123456', 'sent-hash'])
    assert.equal(kept.includes(secret), false, secret);
});
