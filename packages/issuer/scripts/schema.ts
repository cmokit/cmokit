// Prints what the issuer's next migration needs: the statements Better Auth would still run on a
// database brought to the latest migration in src/migrations.ts. Run it after changing auth.ts or
// upgrading Better Auth, and add what it prints as a new migration; a test fails until then.
//
//   node --conditions=cmokit-source --import ./scripts/tsx.ts packages/issuer/scripts/schema.ts

import { stillNeeded } from '../test/helpers.ts';

/** What to tell the person who ran it, for the statements Better Auth would still run. */
export function report(statements: readonly string[]): string {
  return statements.length
    ? `The next migration needs:\n${statements.join(';\n')};`
    : 'The migrations are current.';
}

if (import.meta.main) console.log(report(await stillNeeded()));
