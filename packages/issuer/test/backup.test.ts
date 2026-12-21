import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { issuerBackup } from '../src/backup.ts';

test("the issuer's backup holds every table but sign-in sessions, verification values and code sends", async () => {
  const db = new DatabaseSync(':memory:');
  db.exec(
    'CREATE TABLE "user" (id TEXT, email TEXT); CREATE TABLE brand (person TEXT, slug TEXT); CREATE TABLE session (token TEXT); CREATE TABLE verification (value TEXT); CREATE TABLE "codeSend" (key TEXT, at INTEGER)',
  );
  db.exec(
    `INSERT INTO "user" VALUES ('p1', 'ada@example.com'); INSERT INTO brand VALUES ('p1', 'acme'); INSERT INTO session VALUES ('live'); INSERT INTO verification VALUES ('123456'); INSERT INTO "codeSend" VALUES ('sent-hash', 1)`,
  );
  const { tables } = await issuerBackup(db);
  assert.deepEqual(Object.keys(tables), ['brand', 'user']);
  assert.deepEqual(tables.brand, [{ person: 'p1', slug: 'acme' }]);
  assert.equal(JSON.stringify(tables).includes('live'), false);
  assert.equal(JSON.stringify(tables).includes('sent-hash'), false);
});
