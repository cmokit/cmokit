// Naming brands, and letting a person in without a checkout. A brand is named by a slug: lowercase
// letters, digits and hyphens. A new brand's slug comes from its name with a random end (ADR-0042); an
// activated person's first brand's comes from who they are, so activating them twice makes one brand
// (ADR-0043). A person is activated by a proven address on the list the deployment names, or by
// CMOKit's own waitlist, by that address or by the Instagram handle they proved there and then signed
// in with (ADR-0048).

const SLUG = /^[a-z0-9][a-z0-9-]{0,62}$/;

/** Whether a value names a brand: a lowercase letter or digit, then up to 62 of those or hyphens. */
export function isSlug(value: string): boolean {
  return SLUG.test(value);
}

/**
 * A new brand's slug, from its name, with a random 64-bit end so two brands never meet, even names
 * with no Latin letters, which all share the base "brand".
 */
export function brandSlug(name: string): string {
  const base = name
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/, '');
  const end = [...crypto.getRandomValues(new Uint8Array(8))]
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `${base || 'brand'}-${end}`;
}

/** How many fresh slugs a new brand tries before giving up; with a 64-bit end, a second is already never needed. */
const SLUG_TRIES = 3;

/**
 * Makes a new brand: claims a fresh slug, which makes the person its first user only if no brand
 * holds it yet, and tries another slug where one does, so a new brand never lands on an existing one.
 */
export async function newBrand(
  name: string,
  claim: (slug: string) => Promise<boolean>,
  slugOf: (name: string) => string = brandSlug,
): Promise<string> {
  for (let tried = 0; tried < SLUG_TRIES; tried++) {
    const slug = slugOf(name);
    if (await claim(slug)) return slug;
  }
  throw new Error(`Every slug tried for the new brand ${JSON.stringify(name)} was taken.`);
}

/** The addresses a list lets in without a checkout, split on commas and spaces and lowercased. */
export function activatedEmails(list: string | undefined): Set<string> {
  return new Set(
    (list ?? '')
      .split(/[\s,]+/)
      .map((a) => a.trim().toLowerCase())
      .filter(Boolean),
  );
}

/** An activated person's first brand's slug, the same every time, so activating them twice makes one brand. */
export async function activatedSlug(person: string): Promise<string> {
  const digest = new Uint8Array(
    await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`activated ${person}`)),
  );
  return `c${[...digest]
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .slice(0, 15)}`;
}

/** What letting a person in reads and writes: the issuer's records of them, and the brands' stores. */
export interface ActivationDeps {
  /** Addresses let in without a checkout, lowercased. */
  activated: Set<string>;
  /** CMOKit's own waitlist, whose activated people are let in, when the deployment names its brand. */
  waitlist?: {
    activated(email: string): Promise<boolean>;
    activatedInstagram(id: string, handle: string): Promise<boolean>;
  };
  /** The issuer's records of people. */
  people: {
    /** Every address the person has proven. */
    emails(person: string): Promise<string[]>;
    /** The Instagram account the person last signed in with, where the issuer knows one. */
    instagram?(person: string): Promise<{ id: string; handle: string } | null>;
    /** Puts the brand on the person's list. */
    addCustomer(person: string, slug: string): Promise<void>;
  };
  /** Makes the person a brand's first user; false when the brand already has one. */
  addFirstUser(slug: string, person: string): Promise<boolean>;
}

/**
 * Lets a person in, if they are activated, with one first brand of their own, and returns its slug;
 * undefined when they are not activated, or were let in before. Undefined in place of the function
 * when no list and no waitlist can activate anyone.
 */
export function activation(
  deps: ActivationDeps,
): ((person: string) => Promise<string | undefined>) | undefined {
  const { activated, waitlist, people } = deps;
  if (activated.size === 0 && !waitlist) return undefined;
  const byEmail = async (person: string): Promise<boolean> => {
    for (const email of await people.emails(person)) {
      if (activated.has(email.toLowerCase()) || (waitlist && (await waitlist.activated(email))))
        return true;
    }
    return false;
  };
  const byInstagram = async (person: string): Promise<boolean> => {
    if (!waitlist || !people.instagram) return false;
    const instagram = await people.instagram(person);
    return Boolean(
      instagram && (await waitlist.activatedInstagram(instagram.id, instagram.handle)),
    );
  };
  return async (person) => {
    if (!(await byEmail(person)) && !(await byInstagram(person))) return undefined;
    // The person's own brand, made once: activating them again never adds them back to it.
    const slug = await activatedSlug(person);
    if (!(await deps.addFirstUser(slug, person))) return undefined;
    await people.addCustomer(person, slug);
    return slug;
  };
}
