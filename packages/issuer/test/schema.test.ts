// The issuer's tables are numbered migrations (ADR-0035), so a change to them reaches a database that
// already holds people, and a request never waits on migrating that another request started: a Worker
// drops a promise that settles after the request that made it has ended, so a shared one left every
// later sign-in failing until the Worker restarted.

import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { MIGRATIONS, ensureSchema, migrateIssuer, type IssuerMigration } from '../src/index.ts';
import { SCHEMA } from '../src/schema.ts';
import { report } from '../scripts/schema.ts';
import { stillNeeded } from './helpers.ts';

const T0 = 1_700_000_000_000;

/** A person as the tables first kept them. */
function addPerson(db: DatabaseSync, id: string): void {
  db.prepare(
    'INSERT INTO "user" (id, name, email, emailVerified, createdAt, updatedAt) VALUES (?, ?, ?, 1, ?, ?)',
  ).run(id, id, `${id}@example.com`, '2026-11-01', '2026-11-01');
}

const columns = (db: DatabaseSync, table: string) =>
  db
    .prepare(`SELECT name FROM pragma_table_info('${table}')`)
    .all()
    .map((row) => row.name);

const people = (db: DatabaseSync) =>
  db
    .prepare('SELECT id FROM "user"')
    .all()
    .map((row) => row.id);

const recorded = (db: DatabaseSync) =>
  db
    .prepare('SELECT version, name, at FROM migrations ORDER BY version')
    .all()
    .map((row) => ({ ...row }));

/** The next migration as a change to the tables would add it: a column on "user". */
const extra: IssuerMigration = {
  version: MIGRATIONS.length + 1,
  name: 'extra',
  statements: ['ALTER TABLE "user" ADD COLUMN "extra" text'],
};

test("after every migration, Better Auth needs nothing more for the issuer's configuration", async () => {
  assert.deepEqual(
    await stillNeeded(),
    [],
    'run scripts/schema.ts and add what it prints as the next migration',
  );
  assert.equal(report([]), 'The migrations are current.');
  assert.equal(
    report(['alter table "user" add column "a" text', 'alter table "user" add column "b" text']),
    'The next migration needs:\nalter table "user" add column "a" text;\nalter table "user" add column "b" text;',
  );
});

test('a database made before migrations were recorded keeps its people and is recorded at the first', async () => {
  const db = new DatabaseSync(':memory:');
  for (const statement of SCHEMA) db.exec(statement);
  addPerson(db, 'ada');
  assert.equal(await migrateIssuer(db, MIGRATIONS, () => T0), MIGRATIONS.length);
  assert.deepEqual(
    recorded(db),
    MIGRATIONS.map(({ version, name }) => ({ version, name, at: T0 })),
  );
  assert.deepEqual(people(db), ['ada']);
});

test('the sends kept by their address or network, unhashed, are forgotten', async () => {
  const db = new DatabaseSync(':memory:');
  await migrateIssuer(db, MIGRATIONS.slice(0, 1), () => T0);
  db.prepare('INSERT INTO "codeSend" (id, key, at) VALUES (?, ?, ?)').run(
    'sent',
    'email:ada@example.com',
    T0,
  );
  await migrateIssuer(db, MIGRATIONS, () => T0 + 1);
  assert.deepEqual(db.prepare('SELECT key FROM "codeSend"').all(), []);
  assert.deepEqual(recorded(db)[1], { version: 2, name: 'code sends hashed', at: T0 + 1 });
});

test('sign-in codes kept as sent are forgotten, and nothing else that is verified', async () => {
  const db = new DatabaseSync(':memory:');
  await migrateIssuer(db, MIGRATIONS.slice(0, 2), () => T0);
  const add = db.prepare(
    'INSERT INTO "verification" (id, identifier, value, expiresAt, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, ?)',
  );
  add.run(
    'code',
    'sign-in-otp-ada@example.com',
    '123456:0',
    '2026-12-21',
    '2026-12-21',
    '2026-12-21',
  );
  add.run('other', 'some-state', 'kept', '2026-12-21', '2026-12-21', '2026-12-21');
  await migrateIssuer(db, MIGRATIONS, () => T0 + 1);
  assert.deepEqual(
    db
      .prepare('SELECT id FROM "verification"')
      .all()
      .map((row) => row.id),
    ['other'],
  );
  assert.deepEqual(recorded(db)[2], { version: 3, name: 'sign-in codes keyed', at: T0 + 1 });
});

test("a person's brand kept twice is kept once, the first added, and can't be added twice again", async () => {
  const db = new DatabaseSync(':memory:');
  await migrateIssuer(db, MIGRATIONS.slice(0, 3), () => T0);
  addPerson(db, 'ada');
  addPerson(db, 'bo');
  const add = db.prepare(
    'INSERT INTO "brand" (id, person, slug, name, addedAt) VALUES (?, ?, ?, ?, ?)',
  );
  add.run('second', 'ada', 'acme', 'Acme again', T0 + 2);
  add.run('first', 'ada', 'acme', 'Acme', T0 + 1);
  add.run('own', 'bo', 'acme', 'Acme', T0 + 3);
  add.run('other', 'ada', 'beta', null, T0 + 4);
  await migrateIssuer(db, MIGRATIONS, () => T0 + 5);
  assert.deepEqual(
    db
      .prepare('SELECT id FROM "brand" ORDER BY id')
      .all()
      .map((row) => row.id),
    ['first', 'other', 'own'],
  );
  assert.throws(() => add.run('again', 'ada', 'acme', null, T0 + 6), /UNIQUE/);
  assert.deepEqual(recorded(db)[3], { version: 4, name: 'one brand row per person', at: T0 + 5 });
});

/** A statement as Better Auth's migrations write it: lower case, and run only when needed. */
const asBetterAuth = (statement: string) =>
  statement.toLowerCase().replace(' if not exists', '').replace(/\s+/g, ' ');

test("the email addresses table is the one Better Auth's schema for the issuer asks for", async () => {
  assert.deepEqual(
    (await stillNeeded(MIGRATIONS.slice(0, 4))).map(asBetterAuth),
    MIGRATIONS[4]!.statements.slice(0, 2).map(asBetterAuth),
  );
});

test('each address an account had proven becomes its primary, and no stand-in or unproven address does', async () => {
  const db = new DatabaseSync(':memory:');
  await migrateIssuer(db, MIGRATIONS.slice(0, 4), () => T0);
  const add = db.prepare(
    'INSERT INTO "user" (id, name, email, emailVerified, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, ?)',
  );
  add.run('ada', 'ada', 'Ada@Example.com', 1, '2026-11-01', '2026-11-01');
  add.run('cy', 'cy', 'instagram-cy@no-email.cmokit.invalid', 0, '2026-11-01', '2026-11-01');
  add.run('dee', 'dee', 'dee@example.com', 0, '2026-11-01', '2026-11-01');
  add.run('eve', 'eve', 'copied-eve@NO-EMAIL.cmokit.invalid', 1, '2026-11-01', '2026-11-01');
  await migrateIssuer(db, MIGRATIONS, () => T0 + 1);
  assert.deepEqual(
    db
      .prepare('SELECT person, address, "primary" FROM "emailAddress"')
      .all()
      .map((row) => ({ ...row })),
    [{ person: 'ada', address: 'ada@example.com', primary: 1 }],
  );
  assert.throws(
    () =>
      db
        .prepare(
          'INSERT INTO "emailAddress" (id, person, address, "primary", addedAt) VALUES (?, ?, ?, ?, ?)',
        )
        .run('again', 'dee', 'ada@example.com', 0, T0 + 2),
    /UNIQUE/,
    'an address belongs to one account',
  );
  assert.deepEqual(recorded(db)[4], { version: 5, name: 'email addresses', at: T0 + 1 });
});

test('a later migration reaches a database at an earlier one, keeps its records, and runs once', async () => {
  const db = new DatabaseSync(':memory:');
  await migrateIssuer(db, MIGRATIONS, () => T0);
  addPerson(db, 'ada');
  assert.ok(!columns(db, 'user').includes('extra'));
  const later = [...MIGRATIONS, extra];
  assert.equal(await migrateIssuer(db, later, () => T0 + 1), extra.version);
  assert.ok(columns(db, 'user').includes('extra'), 'the new column reached the database');
  assert.deepEqual(people(db), ['ada']);
  // Running again runs nothing.
  const ran: string[] = [];
  const watched = {
    exec: (query: string) => {
      ran.push(query);
      return db.exec(query);
    },
    prepare: (query: string) => db.prepare(query),
  };
  assert.equal(await migrateIssuer(watched, later, () => T0 + 2), extra.version);
  assert.deepEqual(
    ran.filter((query) => !query.startsWith('CREATE TABLE IF NOT EXISTS migrations')),
    [],
  );
  assert.deepEqual(
    recorded(db).map((row) => [row.version, row.at]),
    [...MIGRATIONS.map(({ version }) => [version, T0]), [extra.version, T0 + 1]],
  );
});

test('a migration that fails leaves nothing of itself, and the database stays at the last that finished', async () => {
  const db = new DatabaseSync(':memory:');
  await migrateIssuer(db, MIGRATIONS, () => T0);
  const broken: IssuerMigration = {
    version: MIGRATIONS.length + 1,
    name: 'broken',
    statements: [
      'ALTER TABLE "user" ADD COLUMN "half" text',
      'ALTER TABLE "nowhere" ADD COLUMN "x" text',
    ],
  };
  await assert.rejects(migrateIssuer(db, [...MIGRATIONS, broken]), { message: /nowhere/ });
  assert.ok(!columns(db, 'user').includes('half'), 'the first statement was rolled back');
  assert.deepEqual(
    recorded(db).map((row) => row.version),
    MIGRATIONS.map(({ version }) => version),
  );
});

test('a request that loses the race to run a migration finds it recorded and goes on', async () => {
  const db = new DatabaseSync(':memory:');
  const later = [...MIGRATIONS, extra];
  await migrateIssuer(db, later, () => T0);
  // This request read the version before the other request recorded the migration.
  let stale = true;
  const racing = {
    exec: (query: string) => db.exec(query),
    prepare: (query: string) => {
      if (stale && query.startsWith('SELECT MAX(version)')) {
        stale = false;
        return { get: () => ({ version: MIGRATIONS.length }), run: () => undefined };
      }
      return db.prepare(query);
    },
  };
  assert.equal(await migrateIssuer(racing, later, () => T0 + 1), extra.version);
  assert.deepEqual(
    recorded(db).map((row) => [row.version, row.at]),
    [...MIGRATIONS.map(({ version }) => [version, T0]), [extra.version, T0]],
    'recorded once, by the request that won',
  );
});

test('records newer than the code, and migrations out of order, are refused', async () => {
  const db = new DatabaseSync(':memory:');
  await migrateIssuer(db, [...MIGRATIONS, extra]);
  await assert.rejects(migrateIssuer(db), {
    message: `The issuer's database is at version ${extra.version}, newer than this code's ${MIGRATIONS.length}; deploy the newer code.`,
  });
  await assert.rejects(migrateIssuer(new DatabaseSync(':memory:'), [extra]), {
    message: `Migration extra is numbered ${extra.version}; migrations are numbered 1, 2, 3 and on, in order.`,
  });
});

test('on D1, the migrations table is made before it is read', async () => {
  // D1 runs a statement after the call that sends it returns, as the Worker sees it.
  let made = false;
  const batches: number[] = [];
  const db = {
    exec: (query: string) =>
      new Promise((done) =>
        setTimeout(() => {
          if (query.includes('migrations')) made = true;
          done(undefined);
        }, 5),
      ),
    prepare: (query: string) => ({
      first: async () => {
        if (!made) throw new Error('D1_ERROR: no such table: migrations');
        return { version: null };
      },
      bind: () => query,
    }),
    batch: async (statements: unknown[]) => {
      batches.push(statements.length);
      return [];
    },
  };
  assert.equal(await migrateIssuer(db), MIGRATIONS.length);
  assert.deepEqual(
    batches,
    MIGRATIONS.map(({ statements }) => statements.length + 1),
  );
});

test('a request migrates D1 itself when another request is still migrating it, and once it is migrated no one does again', async () => {
  const batches: number[] = [];
  let migrated = false;
  let first = true;
  const sent: unknown[][] = [];
  const statement = (query: string) => ({
    query,
    first: async () => ({
      version: migrated && query.startsWith('SELECT MAX') ? MIGRATIONS.length : null,
    }),
    bind: (...values: unknown[]) => ({ query, values }),
  });
  const db = {
    exec: async () => undefined,
    prepare: statement,
    batch: (statements: unknown[]) => {
      batches.push(statements.length);
      sent.push(statements);
      if (first) {
        first = false;
        return new Promise(() => {}); // the request that started it ended, so it never settles
      }
      if (batches.length > MIGRATIONS.length) migrated = true;
      return Promise.resolve([]);
    },
  };
  void ensureSchema(db);
  const later = await Promise.race([
    ensureSchema(db).then(() => 'migrated'),
    new Promise((done) => setTimeout(() => done('waited on the other request'), 100)),
  ]);
  assert.equal(later, 'migrated');
  await ensureSchema(db);
  assert.deepEqual(
    batches,
    [SCHEMA.length + 1, ...MIGRATIONS.map(({ statements }) => statements.length + 1)],
    'each migration and its record in one batch, made twice while unmade, then never again',
  );
  const [batch = []] = sent;
  assert.deepEqual(
    batch.slice(0, -1).map((each) => Object(each).query),
    [...SCHEMA],
  );
  const last: unknown = batch.at(-1);
  assert.deepEqual(Object(last).values.slice(0, 2), [1, 'tables']);
});
