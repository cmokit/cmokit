// Numbered schema migrations for the issuer's database (ADR-0035), as each brand's records have
// (ADR-0030), so a change to the issuer's tables reaches the database already holding its people.
//
// Each migration has a number, a name and its statements, runs once, all its statements and its
// record together, and is recorded in the database's `migrations` table with when it ran. Numbers only
// grow; a migration that has shipped is never edited, only followed by another. A database made
// before migrations were recorded runs them all from the first, so each is written to be safe on
// tables that already have what it adds.

import { NO_EMAIL } from './providers.ts';
import { SCHEMA } from './schema.ts';

export interface IssuerMigration {
  readonly version: number;
  readonly name: string;
  readonly statements: readonly string[];
}

/**
 * The issuer's tables, as numbered migrations, oldest first. After a change to auth.ts or an upgrade
 * of Better Auth, scripts/schema.ts prints what the next migration needs, and a test fails until it is
 * added here.
 */
export const MIGRATIONS: readonly IssuerMigration[] = [
  { version: 1, name: 'tables', statements: SCHEMA },
  // Sends were kept by their address or network, unhashed; the hourly counts start again.
  { version: 2, name: 'code sends hashed', statements: ['DELETE FROM "codeSend"'] },
  // Sign-in codes were kept as sent; one still unused is asked for again.
  {
    version: 3,
    name: 'sign-in codes keyed',
    statements: [`DELETE FROM "verification" WHERE "identifier" LIKE 'sign-in-otp-%'`],
  },
  // Two adds at once could give a person the same brand twice; the first added is kept, and the
  // index makes a second row impossible.
  {
    version: 4,
    name: 'one brand row per person',
    statements: [
      `DELETE FROM "brand" WHERE EXISTS (SELECT 1 FROM "brand" AS kept WHERE kept."person" = "brand"."person" AND kept."slug" = "brand"."slug" AND (kept."addedAt" < "brand"."addedAt" OR (kept."addedAt" = "brand"."addedAt" AND kept."id" < "brand"."id")))`,
      'CREATE UNIQUE INDEX IF NOT EXISTS "brand_person_slug_idx" ON "brand" ("person", "slug")',
    ],
  },
  // An account has no email address or several, each proven, one of them primary (ADR-0082). Each
  // address an account had already proven is kept as its primary; a stand-in is never an address.
  {
    version: 5,
    name: 'email addresses',
    statements: [
      'CREATE TABLE IF NOT EXISTS "emailAddress" ("id" text not null primary key, "person" text not null references "user" ("id") on delete cascade, "address" text not null unique, "primary" integer not null, "addedAt" integer not null)',
      'CREATE INDEX IF NOT EXISTS "emailAddress_person_idx" ON "emailAddress" ("person")',
      `INSERT OR IGNORE INTO "emailAddress" ("id", "person", "address", "primary", "addedAt") SELECT lower(hex(randomblob(16))), "id", lower("email"), 1, CAST(strftime('%s', 'now') AS INTEGER) * 1000 FROM "user" WHERE "emailVerified" = 1 AND lower("email") NOT LIKE '%@${NO_EMAIL}'`,
    ],
  },
];

/** D1 in the Worker: a migration runs as one batch, which is one transaction. */
interface D1Like {
  batch(statements: unknown[]): Promise<unknown>;
  prepare(query: string): { first(): Promise<unknown>; bind(...values: unknown[]): unknown };
  /** Answers once the statement has run, which in the Worker is later than the call. */
  exec(query: string): Promise<unknown>;
}
/** Node's SQLite, in tests and on a person's own computer. */
interface NodeLike {
  prepare(query: string): { get(): unknown; run(...values: (string | number)[]): unknown };
  exec(query: string): unknown;
}
type Database = D1Like | NodeLike;

const VERSION = 'SELECT MAX(version) AS version FROM migrations';
const RECORD = 'INSERT INTO migrations (version, name, at) VALUES (?, ?, ?)';

async function versionOf(db: Database): Promise<number> {
  const row: unknown =
    'batch' in db ? await db.prepare(VERSION).first() : db.prepare(VERSION).get();
  const version: unknown = Object(row).version;
  return typeof version === 'number' ? version : 0;
}

/** Runs one migration's statements and records it, all or nothing. */
async function apply(db: Database, migration: IssuerMigration, at: number): Promise<void> {
  const { version, name, statements } = migration;
  if ('batch' in db) {
    await db.batch([
      ...statements.map((statement) => db.prepare(statement)),
      db.prepare(RECORD).bind(version, name, at),
    ]);
    return;
  }
  db.exec('BEGIN');
  try {
    for (const statement of statements) db.exec(statement);
    db.prepare(RECORD).run(version, name, at);
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

/**
 * Brings the database to the latest migration and returns the version reached. Two requests that
 * both find a migration missing both try it; the one that loses finds it recorded and goes on.
 * Records newer than this code are refused.
 */
export async function migrateIssuer(
  database: Database,
  migrations: readonly IssuerMigration[] = MIGRATIONS,
  now: () => number = Date.now,
): Promise<number> {
  migrations.forEach((migration, i) => {
    if (migration.version !== i + 1)
      throw new Error(
        `Migration ${migration.name} is numbered ${migration.version}; migrations are numbered 1, 2, 3 and on, in order.`,
      );
  });
  await database.exec(
    'CREATE TABLE IF NOT EXISTS migrations (version INTEGER PRIMARY KEY, name TEXT NOT NULL, at INTEGER NOT NULL)',
  );
  let version = await versionOf(database);
  if (version > migrations.length)
    throw new Error(
      `The issuer's database is at version ${version}, newer than this code's ${migrations.length}; deploy the newer code.`,
    );
  for (const migration of migrations.slice(version)) {
    try {
      await apply(database, migration, now());
    } catch (error) {
      if ((await versionOf(database)) < migration.version) throw error;
    }
    version = migration.version;
  }
  return version;
}
