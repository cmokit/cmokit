import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import {
  activatedEmails,
  activatedSlug,
  activation,
  brandSlug,
  isSlug,
  type ActivationDeps,
} from '../src/brands.ts';

test('a slug is a lowercase letter or digit, then up to 62 of those or hyphens', () => {
  for (const slug of ['a', 'acme', 'acme-2', '9lives', `a${'b'.repeat(62)}`])
    assert.equal(isSlug(slug), true, slug);
  for (const value of ['', '-acme', 'Acme', 'acme_2', 'acme.com', `a${'b'.repeat(63)}`])
    assert.equal(isSlug(value), false, value);
});

test('the activated list is split on commas and spaces, lowercased, with blanks dropped', () => {
  assert.deepEqual(
    activatedEmails(' Ada@Example.com,bo@example.com\n  kim@example.com,, '),
    new Set(['ada@example.com', 'bo@example.com', 'kim@example.com']),
  );
  assert.deepEqual(activatedEmails(undefined), new Set());
  assert.deepEqual(activatedEmails(' , '), new Set());
});

/** A person's records and the brands made for them, with every call kept in order. */
function people(
  records: Record<string, { emails: string[]; instagram?: { id: string; handle: string } }>,
  options: { taken?: string[]; waitlist?: { emails: string[]; instagram: string[] } } = {},
) {
  const calls: string[] = [];
  const firstUsers = new Map<string, string>(options.taken?.map((slug) => [slug, 'someone']));
  const deps: ActivationDeps = {
    activated: new Set(),
    people: {
      emails: async (person) => records[person]?.emails ?? [],
      instagram: async (person) => {
        calls.push(`instagram ${person}`);
        return records[person]?.instagram ?? null;
      },
      addCustomer: async (person, slug) => void calls.push(`list ${slug} for ${person}`),
    },
    addFirstUser: async (slug, person) => {
      if (firstUsers.has(slug)) return false;
      firstUsers.set(slug, person);
      calls.push(`first user of ${slug} is ${person}`);
      return true;
    },
    ...(options.waitlist
      ? {
          waitlist: {
            activated: async (email) => options.waitlist!.emails.includes(email),
            activatedInstagram: async (id, handle) =>
              options.waitlist!.instagram.includes(`${id} ${handle}`),
          },
        }
      : {}),
  };
  return { deps, calls };
}

test('nothing can activate anyone with no list and no waitlist', () => {
  const { deps } = people({});
  assert.equal(activation(deps), undefined);
});

test('a person with an address on the list, in any case, gets one first brand of their own', async () => {
  const { deps, calls } = people({ ada: { emails: ['lin@example.com', 'Ada@Example.com'] } });
  const activate = activation({ ...deps, activated: activatedEmails('ada@example.com') })!;
  const slug = await activatedSlug('ada');
  assert.equal(await activate('ada'), slug);
  assert.deepEqual(calls, [`first user of ${slug} is ada`, `list ${slug} for ada`]);
  // Activating them again makes nothing more, and names no brand.
  assert.equal(await activate('ada'), undefined);
  assert.equal(calls.length, 2);
});

test('a person on no list and not activated on the waitlist is let in nowhere', async () => {
  const { deps, calls } = people(
    { bo: { emails: ['bo@example.com'], instagram: { id: '7', handle: 'bo' } } },
    { waitlist: { emails: ['ada@example.com'], instagram: ['8 ada'] } },
  );
  const activate = activation({ ...deps, activated: activatedEmails('ada@example.com') })!;
  assert.equal(await activate('bo'), undefined);
  assert.deepEqual(calls, ['instagram bo']);
});

test('a person activated on the waitlist by an address they proved is let in', async () => {
  const { deps, calls } = people(
    { kim: { emails: ['kim@example.com'] } },
    { waitlist: { emails: ['kim@example.com'], instagram: [] } },
  );
  const slug = await activatedSlug('kim');
  assert.equal(await activation(deps)!('kim'), slug);
  assert.ok(!calls.includes('instagram kim'), 'an activated address needs no Instagram look');
});

test('a person activated on the waitlist by the Instagram account they signed in with is let in', async () => {
  const { deps } = people(
    { kim: { emails: ['kim@example.com'], instagram: { id: '42', handle: 'kimcooks' } } },
    { waitlist: { emails: [], instagram: ['42 kimcooks'] } },
  );
  assert.equal(await activation(deps)!('kim'), await activatedSlug('kim'));
  // The same handle with another account's id is not the same person.
  const other = people(
    { kim: { emails: [], instagram: { id: '43', handle: 'kimcooks' } } },
    { waitlist: { emails: [], instagram: ['42 kimcooks'] } },
  );
  assert.equal(await activation(other.deps)!('kim'), undefined);
});

test('Instagram is not looked at without a waitlist, nor where the issuer knows no Instagram', async () => {
  const listOnly = people({ kim: { emails: [], instagram: { id: '42', handle: 'kimcooks' } } });
  const activate = activation({ ...listOnly.deps, activated: activatedEmails('ada@example.com') })!;
  assert.equal(await activate('kim'), undefined);
  assert.deepEqual(listOnly.calls, []);
  const noInstagram = people({}, { waitlist: { emails: [], instagram: ['42 kimcooks'] } });
  const rest = {
    emails: (person: string) => noInstagram.deps.people.emails(person),
    addCustomer: (person: string, slug: string) =>
      noInstagram.deps.people.addCustomer(person, slug),
  };
  assert.equal(await activation({ ...noInstagram.deps, people: rest })!('kim'), undefined);
});

test('a person whose first brand already has a first user is not listed for it', async () => {
  const slug = await activatedSlug('ada');
  const { deps, calls } = people({ ada: { emails: ['ada@example.com'] } }, { taken: [slug] });
  const activate = activation({ ...deps, activated: activatedEmails('ada@example.com') })!;
  assert.equal(await activate('ada'), undefined);
  assert.deepEqual(calls, []);
});

test("a new brand's slug ends in 16 hex digits, every time", () => {
  for (let i = 0; i < 64; i++) assert.match(brandSlug('Acme'), /^acme-[0-9a-f]{16}$/);
});

test("an activated person's slug is c and the first 15 hex digits of a hash of who they are", async () => {
  for (const person of ['ada', 'bo', 'person-7'])
    assert.equal(
      await activatedSlug(person),
      `c${createHash('sha256').update(`activated ${person}`).digest('hex').slice(0, 15)}`,
    );
});
