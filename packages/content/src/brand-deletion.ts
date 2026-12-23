// Deleting a brand (HST-13, HST-21): any user of it erases it for everyone on it, from the account
// page. Its records go, its Meta tokens are revoked at Meta, its clips are erased, and every user loses
// it from their list, here and in Claude. A person's last brand is not deleted here, since deleting
// their account is how it goes, and nor is CMOKit's own brand, which runs CMOKit's waitlist. Each step
// is safe to repeat, so a delete cut short is finished by deleting again.

import { Refusal, type Customer } from './customer.ts';
import { securityLine } from './security.ts';

/** What deleting a brand reads and writes. */
export interface BrandDeletionDeps {
  /** The brand that runs CMOKit's own waitlist, when the deployment names one. */
  owner?: string;
  /** A brand's store, by its slug. */
  brand(slug: string): Pick<Customer, 'isUser' | 'users' | 'erase'>;
  /** The brands the person is a user of, by slug. */
  brands(person: string): Promise<string[]>;
  /** Takes the brand off the person's list. */
  dropBrand(person: string, slug: string): Promise<void>;
  /** Deletes the clips, uploads and renders kept for the brand; absent with no media. */
  eraseClips?(slug: string): Promise<unknown>;
}

/** Why a brand cannot be deleted here, or undefined when it can. */
export function undeletable(
  slug: string,
  mine: readonly string[],
  owner: string | undefined,
): string | undefined {
  if (owner !== undefined && slug === owner)
    return "This brand runs CMOKit's own waitlist, so it cannot be deleted here.";
  if (!mine.includes(slug)) return 'That brand is not one of yours.';
  if (mine.length < 2)
    return 'This is your only brand. Delete your account to delete it with everything else.';
  return undefined;
}

/**
 * Deletes the brand for everyone on it, and returns the slug of the person's brand to show next.
 * The other users lose it first, then its records and clips go, then the person loses it, so a delete
 * cut short before the end is finished by deleting again.
 */
export async function deleteBrand(
  deps: BrandDeletionDeps,
  person: string,
  slug: string,
): Promise<string> {
  const mine = await deps.brands(person);
  const refused = undeletable(slug, mine, deps.owner);
  if (refused) throw new Refusal(refused);
  const brand = deps.brand(slug);
  const users = await brand.users();
  // A brand with no users left is one a delete cut short already erased, so it is finished here.
  if (users.length > 0 && !users.includes(person))
    throw new Refusal('Only a user of this brand can delete it.');
  for (const user of users) if (user !== person) await deps.dropBrand(user, slug);
  await brand.erase();
  await deps.eraseClips?.(slug);
  await deps.dropBrand(person, slug);
  console.log(
    securityLine({ security: 'brand_deleted', by: person, brand: slug, users }, Date.now()),
  );
  const [next = slug] = mine.filter((b) => b !== slug);
  return next;
}

/** A list in words, with a comma before the last: Ada, Bob, and Cy. */
function listed(items: readonly string[]): string {
  if (items.length < 3) return items.join(' and ');
  return `${items.slice(0, -1).join(', ')}, and ${items.at(-1) ?? ''}`;
}

/**
 * What the confirmation says goes with the brand: everything it holds, the connections it has, each
 * disconnected, and the other people on it, who lose it too.
 */
export function goesWithIt(connected: readonly string[], others: readonly string[]): string[] {
  const lines = ['Its brand context, content, results and waitlist'];
  if (connected.length > 0)
    lines.push(
      `Its ${listed(connected)} ${connected.length === 1 ? 'connection' : 'connections'}, disconnected`,
    );
  if (others.length > 0)
    lines.push(
      `${listed(others)} ${others.length === 1 ? 'loses' : 'lose'} it too, here and in Claude`,
    );
  return lines;
}
