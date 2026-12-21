// What a customer's export holds (HST-13, ADR-0030): every record the brand keeps, read from the same
// copy of its tables the nightly backup makes, so a table added later is exported without anyone
// remembering to list it. Each row is made readable, and nothing that opens anything is kept.

import type { Row } from './sql.ts';

/** Columns that hold a credential or a hash of one: kept sealed in the store, never exported (HST-04). */
const SECRET = new Set(['sealed', 'hash']);

/** The schema's own bookkeeping, which is no record of the customer's. */
const BOOKKEEPING = new Set(['migrations']);

/** A time kept as milliseconds, by its column's name: `at`, or a name that ends in `_at`. */
function isTime(column: string): boolean {
  return column === 'at' || column.endsWith('_at');
}

/** A text column that holds JSON is read as JSON; any other text stays as it is. */
function readText(value: string): unknown {
  if (!/^\s*[[{]/.test(value)) return value;
  try {
    return JSON.parse(value) as unknown;
  } catch {
    return value;
  }
}

function readCell(column: string, value: Row[string]): unknown {
  if (value === null) return null;
  if (typeof value === 'number' && isTime(column)) return new Date(value).toISOString();
  return typeof value === 'string' ? readText(value) : value;
}

/**
 * Every table but the schema's bookkeeping, each row with its credentials and hashes left out, its
 * times as ISO dates, and its JSON read as JSON.
 */
export function readableRecords(
  tables: Record<string, Row[]>,
): Record<string, Record<string, unknown>[]> {
  const records: Record<string, Record<string, unknown>[]> = {};
  for (const [table, rows] of Object.entries(tables)) {
    if (BOOKKEEPING.has(table)) continue;
    records[table] = rows.map((row) =>
      Object.fromEntries(
        Object.entries(row)
          .filter(([column]) => !SECRET.has(column))
          .map(([column, value]) => [column, readCell(column, value)]),
      ),
    );
  }
  return records;
}
