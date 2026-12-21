// The issuer's part of the nightly backup (NFR-07): every table Better Auth keeps in D1 (ADR-0035), as
// stored, but sign-in sessions and one-time verification values, which last minutes or days, sign a
// person in to whoever holds them, and are made again by signing in, and the last hour's code sends,
// which only count toward the hourly limits. A restore signs everyone out.

type Row = Record<string, string | number | null>;

/** D1 in the Worker, or Node's SQLite in tests: each answers a prepared statement's `all()`. */
interface Database {
  prepare(query: string): { all(): unknown };
}

/** Tables left out of the backup, as above. */
const NOT_BACKED_UP = ['session', 'verification', 'codeSend'] as const;

async function rows(db: Database, query: string): Promise<Row[]> {
  const result = (await db.prepare(query).all()) as Row[] | { results: Row[] };
  return (Array.isArray(result) ? result : result.results).map((row) => ({ ...row }));
}

/** Every row of every table the issuer keeps, but those in NOT_BACKED_UP. */
export async function issuerBackup(db: Database): Promise<{ tables: Record<string, Row[]> }> {
  const tables: Record<string, Row[]> = {};
  const names = await rows(
    db,
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' AND name NOT LIKE 'd1_%' ORDER BY name",
  );
  for (const { name } of names) {
    if ((NOT_BACKED_UP as readonly string[]).includes(name as string)) continue;
    tables[name as string] = await rows(db, `SELECT * FROM "${name}"`);
  }
  return { tables };
}
