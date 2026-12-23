// What the issuer's tests share: what Better Auth's own migrations still want for the issuer's
// configuration once every migration in migrations.ts has run, which scripts/schema.ts prints and a
// test holds to nothing.

import { DatabaseSync } from 'node:sqlite';
import { getMigrations } from 'better-auth/db/migration';
import { createAuth } from '../src/auth.ts';
import { MIGRATIONS, migrateIssuer, type IssuerMigration } from '../src/migrations.ts';

/**
 * The statements Better Auth would still run, with every plugin the issuer can turn on, on a database
 * brought to the latest migration, or to the last of those given: what the next migration needs.
 */
export async function stillNeeded(
  migrations: readonly IssuerMigration[] = MIGRATIONS,
): Promise<string[]> {
  const database = new DatabaseSync(':memory:');
  await migrateIssuer(database, migrations);
  const auth = createAuth({
    issuer: 'https://auth.example',
    audience: 'https://content.example/mcp',
    secret: 'a'.repeat(32),
    database,
    providers: {
      google: { id: 'g', secret: 'g' },
      github: { id: 'h', secret: 'h' },
      facebook: { id: 'f', secret: 'f' },
      instagram: { id: 'i', secret: 'i', config: 'c' },
    },
    mail: { sendCode: async () => {} },
  });
  const sql = await (await getMigrations(auth.options)).compileMigrations();
  return sql
    .split(/;\s*(?:\n|$)/)
    .map((statement) => statement.trim().replace(/\s+/g, ' '))
    .filter(Boolean);
}
