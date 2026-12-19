import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { issuerBackup } from '../src/backup.ts';

test("the issuer's backup holds every table but sign-in sessions and verification values", async () => {
  const db = new DatabaseSync(':memory:');
  db.exec(
    'CREATE TABLE "user" (id TEXT, email TEXT); CREATE TABLE brand (person TEXT, slug TEXT); CREATE TABLE session (token TEXT); CREATE TABLE verification (value TEXT)',
  );
  db.exec(
    `INSERT INTO "user" VALUES ('p1', 'ada@example.com'); INSERT INTO brand VALUES ('p1', 'acme'); INSERT INTO session VALUES ('live'); INSERT INTO verification VALUES ('123456')`,
  );
  const { tables } = await issuerBackup(db);
  assert.deepEqual(Object.keys(tables), ['brand', 'user']);
  assert.deepEqual(tables.brand, [{ person: 'p1', slug: 'acme' }]);
  assert.equal(JSON.stringify(tables).includes('live'), false);
});
