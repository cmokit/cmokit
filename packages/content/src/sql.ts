// The SQL interface the content server's Durable Object is written against (ADR-0030), so its logic
// runs on a Durable Object's SQLite storage and, in tests, on Node's.

export type Row = Record<string, string | number | null>;

export interface Sql {
  /** Runs a statement and returns the rows it yields. */
  all(query: string, ...params: (string | number | null)[]): Row[];
  /**
   * Runs `fn` as one transaction: every statement in it is kept, or, if it throws, none is. On a
   * Durable Object this is the storage's `transactionSync`, since its SQL refuses `BEGIN`.
   */
  transaction<T>(fn: () => T): T;
}
