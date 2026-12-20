// Versioned schema migrations for a store written against the SQL interface (ADR-0030, NFR-08).
//
// Each migration has a number and a name, runs once, in a transaction of its own, and is recorded in
// the store's `migrations` table with when it ran. Numbers only grow; a migration that has shipped is
// never edited, only followed by another. A store made before migrations were recorded runs them all
// from the first, so each is written to be safe on records that already have what it adds.
//
// A Durable Object runs them in its constructor, which is synchronous and finishes before the object
// answers any request, so no request can see a store part way through.

import type { Sql } from './sql.ts';

export interface Migration {
  readonly version: number;
  readonly name: string;
  up(sql: Sql): void;
}

/** The version the store's records are at: the highest migration recorded, or 0 for none. */
export function schemaVersion(sql: Sql): number {
  sql.all(
    'CREATE TABLE IF NOT EXISTS migrations (version INTEGER PRIMARY KEY, name TEXT NOT NULL, at INTEGER NOT NULL)',
  );
  return Number(sql.all('SELECT MAX(version) AS version FROM migrations')[0]?.version ?? 0);
}

/**
 * Runs every migration above the store's version, in order, each in its own transaction, and returns
 * the version reached. A migration that throws is rolled back and stops the run, so the store stays at
 * the last version that finished, and the error is thrown on.
 */
export function migrate(
  sql: Sql,
  migrations: readonly Migration[],
  now: () => number = Date.now,
): number {
  migrations.forEach((migration, i) => {
    if (!Number.isInteger(migration.version) || migration.version !== i + 1) {
      throw new Error(
        `Migration ${migration.name} is numbered ${migration.version}; migrations are numbered 1, 2, 3 and on, in order.`,
      );
    }
  });
  let version = schemaVersion(sql);
  if (version > migrations.length) {
    throw new Error(
      `These records are at version ${version}, newer than this code's ${migrations.length}; deploy the newer code.`,
    );
  }
  for (const migration of migrations.slice(version)) {
    sql.transaction(() => applyMigration(sql, migration, now));
    version = migration.version;
  }
  return version;
}

/**
 * Runs one migration and records it, inside whatever transaction the caller holds: a rebuild runs
 * every migration and fills the store in one transaction, so a failure leaves the store as it was.
 */
export function applyMigration(sql: Sql, migration: Migration, now: () => number): void {
  migration.up(sql);
  sql.all(
    'INSERT INTO migrations (version, name, at) VALUES (?, ?, ?)',
    migration.version,
    migration.name,
    now(),
  );
}
