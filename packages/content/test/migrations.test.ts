import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Customer, MIGRATIONS, aesGcmVault, migrate, schemaVersion, type Migration } from '../src/index.ts';
import { KEY, T0, eventsStandIn, sqlite } from './fixtures.ts';

const deps = () => ({ vault: aesGcmVault(KEY), events: eventsStandIn().events, now: () => T0 });

test('a new store reaches the latest version and records each migration once', () => {
  const sql = sqlite();
  new Customer(sql, deps());
  assert.equal(schemaVersion(sql), MIGRATIONS.length);
  assert.deepEqual(sql.all('SELECT version, name, at FROM migrations ORDER BY version').map((r) => ({ ...r })), MIGRATIONS.map((m) => ({ version: m.version, name: m.name, at: T0 })));
  new Customer(sql, deps());
  assert.equal(sql.all('SELECT COUNT(*) AS n FROM migrations')[0]!.n, MIGRATIONS.length, 'a second start runs nothing');
});

test('a store made before migrations were recorded upgrades and keeps every record', () => {
  const sql = sqlite();
  // The waitlist as it was first made, before the columns migration 2 adds.
  sql.all('CREATE TABLE waitlist (email TEXT PRIMARY KEY, shown TEXT NOT NULL, joined_at INTEGER NOT NULL, code TEXT NOT NULL UNIQUE, referred_by TEXT, activated_at INTEGER)');
  sql.all("INSERT INTO waitlist (email, shown, joined_at, code) VALUES ('ada@example.com', 'ada@example.com', 1, 'c1')");
  // The waitlist's columns as they are now, so migration 2 meets a store that already has some of them.
  sql.all('ALTER TABLE waitlist ADD COLUMN instagram TEXT');
  new Customer(sql, deps());
  assert.equal(schemaVersion(sql), MIGRATIONS.length);
  const [row] = sql.all("SELECT email, instagram, page FROM waitlist WHERE email = 'ada@example.com'");
  assert.deepEqual({ ...row }, { email: 'ada@example.com', instagram: null, page: null });
});

test('pieces kept before beats were recorded gain an empty list of beats, and an experiment of null where they had none', () => {
  const sql = sqlite();
  migrate(sql, MIGRATIONS.slice(0, 3));
  const old = { id: 'p1', week: '2026-W46', offer: 'table', status: 'approved', brief: 'b' };
  sql.all('INSERT INTO pieces (id, record) VALUES (?, ?)', 'p1', JSON.stringify(old));
  sql.all('INSERT INTO pieces (id, record) VALUES (?, ?)', 'p2', JSON.stringify({ ...old, id: 'p2', experiment: 'EXP-001' }));
  new Customer(sql, deps());
  const records = sql.all('SELECT record FROM pieces ORDER BY id').map((r) => JSON.parse(r.record as string));
  assert.deepEqual(records[0], { ...old, experiment: null, beats: [], handoff: null, made: {} });
  assert.equal(records[1].experiment, 'EXP-001', 'an experiment already recorded is kept');
});

test('pieces kept before the make card gain no hand-off values, no steps made, and no on-screen text on their beats', () => {
  const sql = sqlite();
  migrate(sql, MIGRATIONS.slice(0, 4));
  const old = { id: 'p1', status: 'approved', experiment: null, beats: [{ beat: 1, need: 'a room', options: [] }] };
  sql.all('INSERT INTO pieces (id, record) VALUES (?, ?)', 'p1', JSON.stringify(old));
  new Customer(sql, deps());
  const [record] = sql.all('SELECT record FROM pieces').map((r) => JSON.parse(r.record as string));
  assert.deepEqual(record, { ...old, beats: [{ beat: 1, need: 'a room', options: [], text: null }], handoff: null, made: {} });
});

test('a migration that fails is rolled back and the store stays at the last version that finished', () => {
  const sql = sqlite();
  const migrations: Migration[] = [
    { version: 1, name: 'one', up: (s) => void s.all('CREATE TABLE one (id TEXT)') },
    { version: 2, name: 'two', up: (s) => { s.all('CREATE TABLE two (id TEXT)'); throw new Error('broken'); } },
  ];
  assert.throws(() => migrate(sql, migrations), /broken/);
  assert.equal(schemaVersion(sql), 1);
  assert.equal(sql.all("SELECT name FROM sqlite_master WHERE name = 'two'").length, 0, 'nothing of the failed migration is kept');
});

test('migrations must be numbered 1, 2, 3 in order', () => {
  assert.throws(() => migrate(sqlite(), [{ version: 2, name: 'skips one', up: () => {} }]), /numbered 1, 2, 3/);
});

test('records newer than the code are refused, not run against', () => {
  const sql = sqlite();
  migrate(sql, [{ version: 1, name: 'one', up: () => {} }, { version: 2, name: 'two', up: () => {} }]);
  assert.throws(() => migrate(sql, [{ version: 1, name: 'one', up: () => {} }]), /newer than this code/);
});
