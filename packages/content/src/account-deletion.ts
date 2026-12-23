// Deleting a person's CMOKit account (ADR-0053): each brand whose only user they are, with everything
// it holds; their entry on CMOKit's own waitlist, so they are not let in again by it; then their
// sign-in records and every token issued to them. Each step is safe to repeat, so a delete cut short
// is finished by deleting again.

import { Refusal, type Customer } from './customer.ts';
import { securityLine } from './security.ts';

/** What deleting an account reads and writes. */
export interface DeletionDeps {
  /** The brand that runs CMOKit's own waitlist, when the deployment names one. */
  owner?: string;
  /** A brand's store, by its slug. */
  brand(slug: string): Pick<Customer, 'isUser' | 'leave' | 'waitlistForget'>;
  /** The issuer's records of people. */
  people: {
    /** The brands the person is a user of. */
    customers(person: string): Promise<string[]>;
    /** Every address the person has proven. */
    emails(person: string): Promise<string[]>;
    /** The Instagram account the person last signed in with, where the issuer knows one. */
    instagram?(person: string): Promise<{ id: string; handle: string } | null>;
    /** Deletes the person's sign-in records and revokes every token issued to them. */
    deletePerson?(person: string): Promise<void>;
  };
  /** Records the deletion where a restore reads it, so a restore does it again; absent with no backups. */
  record?(
    person: string,
    brands: string[],
    emails: string[],
    instagram: string | null,
  ): Promise<unknown>;
  /** Deletes the clips, uploads and renders kept for a brand that was erased; absent with no media. */
  eraseClips?(slug: string): Promise<unknown>;
}

/**
 * Deletes the person's account. A user of CMOKit's own brand is refused, since deleting it would delete
 * CMOKit's waitlist.
 */
export async function deleteAccount(deps: DeletionDeps, person: string): Promise<void> {
  const { owner, people } = deps;
  if (!people.deletePerson)
    throw new Error('Deleting an account needs the issuer to delete people.');
  const brands = await people.customers(person);
  if (owner && brands.includes(owner) && (await deps.brand(owner).isUser(person))) {
    throw new Refusal("This account runs CMOKit's own waitlist, so it cannot be deleted here.");
  }
  const emails = await people.emails(person);
  const instagram = people.instagram ? await people.instagram(person) : null;
  // Recorded first, so a restore later does this again, even if the delete is cut short.
  await deps.record?.(person, brands, emails, instagram?.id ?? null);
  for (const slug of brands) {
    const { erased } = await deps.brand(slug).leave(person);
    if (erased) await deps.eraseClips?.(slug);
  }
  if (owner) {
    const waitlist = deps.brand(owner);
    await waitlist.waitlistForget(null, instagram?.id ?? null);
    for (const email of emails) await waitlist.waitlistForget(email, null);
  }
  await people.deletePerson(person);
  console.log(securityLine({ security: 'account_deleted', by: person, brands }, Date.now()));
}
