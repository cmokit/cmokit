// An account's email addresses (ADR-0082): none, or several, each proven, and one of them primary.
// The issuer keeps them in a table of its own, `emailAddress`, beside Better Auth's `user` table. An
// address is in the table only once proven, and belongs to one person. Better Auth's one email column,
// `user.email`, holds the primary address, which is how Better Auth finds the account: an account
// with no address holds a value at NO_EMAIL there, which is never an address.

import type { Adapter } from './auth.ts';
import { NO_EMAIL } from './providers.ts';

interface AddressRow {
  id: string;
  person: string;
  address: string;
  primary: boolean;
  addedAt: number;
}

/** Whether a value is the stand-in an account with no address holds, rather than an address. */
export function standsIn(value: string): boolean {
  return value.toLowerCase().endsWith(`@${NO_EMAIL}`);
}

/**
 * The person who holds an address, and the value Better Auth knows their account by, which is their
 * primary address: a code or a provider at any of their addresses signs in to that account.
 */
export async function holder(
  db: Adapter,
  address: string,
): Promise<{ person: string; key: string } | undefined> {
  const row = await db.findOne<AddressRow>({
    model: 'emailAddress',
    where: [{ field: 'address', value: address.trim().toLowerCase() }],
  });
  if (!row) return undefined;
  const user = await db.findOne<{ email: string }>({
    model: 'user',
    where: [{ field: 'id', value: row.person }],
  });
  return user ? { person: row.person, key: user.email } : undefined;
}

/** A person's addresses, the primary first, then in the order they were added. */
export async function addresses(db: Adapter, person: string): Promise<string[]> {
  const rows = await db.findMany<AddressRow>({
    model: 'emailAddress',
    where: [{ field: 'person', value: person }],
  });
  return rows
    .toSorted((a, b) => Number(b.primary) - Number(a.primary) || a.addedAt - b.addedAt)
    .map((r) => r.address);
}

async function primaryOf(db: Adapter, person: string): Promise<AddressRow | null> {
  return db.findOne<AddressRow>({
    model: 'emailAddress',
    where: [
      { field: 'person', value: person },
      { field: 'primary', value: true },
    ],
  });
}

/** Makes `user.email` the person's primary address, when they have one. */
export async function mirror(db: Adapter, person: string): Promise<void> {
  const primary = await primaryOf(db, person);
  if (!primary) return;
  await db.update({
    model: 'user',
    where: [{ field: 'id', value: person }],
    update: { email: primary.address, emailVerified: true },
  });
}

/**
 * Keeps an address a person just proved. The first address an account proves is its primary. An
 * address another person holds is left theirs; a stand-in is never an address.
 */
export async function prove(
  db: Adapter,
  person: string,
  value: string,
  now: number,
): Promise<void> {
  const address = value.trim().toLowerCase();
  if (standsIn(address)) return;
  const held = () =>
    db.findOne<AddressRow>({
      model: 'emailAddress',
      where: [{ field: 'address', value: address }],
    });
  if (await held()) return;
  const first = !(await primaryOf(db, person));
  try {
    await db.create({
      model: 'emailAddress',
      data: { person, address, primary: first, addedAt: now },
    });
  } catch (error) {
    // The same address proved at the same moment: it is kept once.
    if (!(await held())) throw error;
    return;
  }
  if (first) await mirror(db, person);
}

/**
 * Moves every address of an account that is joining another (ADR-0082). The account it joins keeps
 * its primary; one with none takes the joining account's, and true says `user.email` must follow it
 * once the joining account is deleted.
 */
export async function moveAddresses(db: Adapter, from: string, into: string): Promise<boolean> {
  const theirs = await primaryOf(db, from);
  const keeps = Boolean(await primaryOf(db, into));
  await db.updateMany({
    model: 'emailAddress',
    where: [{ field: 'person', value: from }],
    update: { person: into, primary: false },
  });
  if (keeps || !theirs) return false;
  await db.update({
    model: 'emailAddress',
    where: [{ field: 'id', value: theirs.id }],
    update: { primary: true },
  });
  return true;
}

async function ownAddress(db: Adapter, person: string, value: string): Promise<AddressRow | null> {
  return db.findOne<AddressRow>({
    model: 'emailAddress',
    where: [
      { field: 'person', value: person },
      { field: 'address', value: value.trim().toLowerCase() },
    ],
  });
}

/** Makes one of a person's addresses their primary, on the account page; false when it is not theirs. */
export async function makePrimary(db: Adapter, person: string, value: string): Promise<boolean> {
  const row = await ownAddress(db, person, value);
  if (!row) return false;
  // Another account's unproven sign-in may still carry the address as its own, which Better Auth keeps once.
  const taken = await db.findOne<{ id: string }>({
    model: 'user',
    where: [{ field: 'email', value: row.address }],
  });
  if (taken && taken.id !== person) return false;
  await db.updateMany({
    model: 'emailAddress',
    where: [{ field: 'person', value: person }],
    update: { primary: false },
  });
  await db.update({
    model: 'emailAddress',
    where: [{ field: 'id', value: row.id }],
    update: { primary: true },
  });
  await mirror(db, person);
  return true;
}

/**
 * Removes one of a person's addresses, on the account page; false when it is not theirs or is their
 * primary, which they make another primary to remove. An account with a second address has another way
 * in, so this never removes the last one.
 */
export async function removeAddress(db: Adapter, person: string, value: string): Promise<boolean> {
  const row = await ownAddress(db, person, value);
  if (!row || row.primary) return false;
  await db.delete({ model: 'emailAddress', where: [{ field: 'id', value: row.id }] });
  return true;
}
