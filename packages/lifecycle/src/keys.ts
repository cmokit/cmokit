// A lead's key (ADR-0077): a keyed hash of their address under a secret that the site's lifecycle
// makes on first use and keeps in a Durable Object of its own. The same address always gives the
// same key, so a lead is found again, but knowing someone's address is not enough to name their lead.
// Written against the SQL interface, so it runs on the Durable Object's storage and on Node's SQLite alike.

import type { Sql } from './sql.ts';

/** The object that keeps the secret. A lead's object is named `<sequence>:<key>`, so none can take it. */
export const KEYS = 'keys';

/** The secret leads' keys are made with: made once, then kept. */
export function keySecret(
  sql: Sql,
  random: () => Uint8Array = () => crypto.getRandomValues(new Uint8Array(32)),
): string {
  sql.all('CREATE TABLE IF NOT EXISTS secret (value TEXT NOT NULL)');
  const kept = sql.all('SELECT value FROM secret')[0]?.value;
  if (typeof kept === 'string') return kept;
  const made = hex(random());
  sql.all('INSERT INTO secret (value) VALUES (?)', made);
  return made;
}

/** A lead's key: HMAC-SHA-256 of their address, trimmed and lowercased, under the secret. */
export async function leadKey(secret: string, email: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const signed = await crypto.subtle.sign(
    'HMAC',
    key,
    new TextEncoder().encode(email.trim().toLowerCase()),
  );
  return hex(new Uint8Array(signed));
}

function hex(bytes: Uint8Array): string {
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}
