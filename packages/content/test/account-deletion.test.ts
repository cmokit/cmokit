import assert from 'node:assert/strict';
import { test } from 'node:test';
import { deleteAccount, type DeletionDeps } from '../src/account-deletion.ts';
import { Refusal } from '../src/customer.ts';

/**
 * A person's brands and records, with each step of a delete kept in order. `only` names the brands
 * whose only user they are, which leaving erases.
 */
function world(options: {
  brands: string[];
  only?: string[];
  emails?: string[];
  instagram?: { id: string; handle: string } | null;
  owner?: string;
  usersOfOwner?: string[];
}) {
  const steps: string[] = [];
  const deps: DeletionDeps = {
    ...(options.owner ? { owner: options.owner } : {}),
    brand: (slug) => ({
      isUser: async (person) => (options.usersOfOwner ?? []).includes(person),
      leave: async (person) => {
        steps.push(`${person} leaves ${slug}`);
        return { erased: (options.only ?? []).includes(slug) };
      },
      waitlistForget: async (email, instagram) =>
        void steps.push(`${slug} forgets ${email ?? `instagram ${instagram}`}`),
    }),
    people: {
      customers: async () => options.brands,
      emails: async () => options.emails ?? [],
      instagram: async () => options.instagram ?? null,
      deletePerson: async (person) => void steps.push(`delete ${person}`),
    },
    record: async (person, brands, emails, instagram) =>
      void steps.push(
        `record ${person}: ${brands.join(',')} / ${emails.join(',')} / ${instagram ?? 'none'}`,
      ),
    eraseClips: async (slug) => void steps.push(`erase clips of ${slug}`),
  };
  return { deps, steps };
}

test('deleting an account records it, leaves each brand, erases the clips of the brands it was alone in, forgets the person on the waitlist, then deletes their sign-in', async () => {
  const { deps, steps } = world({
    brands: ['acme', 'globex'],
    only: ['acme'],
    emails: ['ada@example.com', 'ada@work.example'],
    instagram: { id: '42', handle: 'adacooks' },
    owner: 'cmokit',
  });
  await deleteAccount(deps, 'ada');
  assert.deepEqual(steps, [
    'record ada: acme,globex / ada@example.com,ada@work.example / 42',
    'ada leaves acme',
    'erase clips of acme',
    'ada leaves globex',
    'cmokit forgets instagram 42',
    'cmokit forgets ada@example.com',
    'cmokit forgets ada@work.example',
    'delete ada',
  ]);
});

test("a user of CMOKit's own brand is refused before anything is deleted", async () => {
  const { deps, steps } = world({
    brands: ['acme', 'cmokit'],
    owner: 'cmokit',
    usersOfOwner: ['ada'],
  });
  await assert.rejects(deleteAccount(deps, 'ada'), (error) => {
    assert.ok(error instanceof Refusal);
    assert.equal(
      error.message,
      "This account runs CMOKit's own waitlist, so it cannot be deleted here.",
    );
    return true;
  });
  assert.deepEqual(steps, []);
});

test("a person listed for CMOKit's own brand who is not its user is deleted", async () => {
  const { deps, steps } = world({ brands: ['cmokit'], owner: 'cmokit', usersOfOwner: ['bo'] });
  await deleteAccount(deps, 'ada');
  assert.equal(steps.at(-1), 'delete ada');
});

test('with no waitlist, no backups, no media and no Instagram, a delete still leaves each brand and deletes the sign-in', async () => {
  const { deps, steps } = world({ brands: ['acme'], only: ['acme'], emails: ['ada@example.com'] });
  await deleteAccount(
    {
      brand: (slug) => deps.brand(slug),
      people: {
        customers: (p) => deps.people.customers(p),
        emails: (p) => deps.people.emails(p),
        deletePerson: (p) => deps.people.deletePerson!(p),
      },
    },
    'ada',
  );
  assert.deepEqual(steps, ['ada leaves acme', 'delete ada']);
});

test('a delete records no Instagram account for a person who never signed in with one', async () => {
  const { deps, steps } = world({ brands: [], emails: ['ada@example.com'], owner: 'cmokit' });
  await deleteAccount(deps, 'ada');
  assert.deepEqual(steps, [
    'record ada:  / ada@example.com / none',
    'cmokit forgets instagram null',
    'cmokit forgets ada@example.com',
    'delete ada',
  ]);
});

test('an issuer that cannot delete people deletes nothing', async () => {
  const { deps, steps } = world({ brands: ['acme'], only: ['acme'] });
  const people = {
    customers: (p: string) => deps.people.customers(p),
    emails: (p: string) => deps.people.emails(p),
  };
  await assert.rejects(deleteAccount({ ...deps, people }, 'ada'), /delete people/);
  assert.deepEqual(steps, []);
});

test("a user of CMOKit's own brand who isn't listed for it is deleted from the brands they are listed for", async () => {
  const { deps, steps } = world({ brands: ['acme'], owner: 'cmokit', usersOfOwner: ['ada'] });
  await deleteAccount(deps, 'ada');
  assert.deepEqual(steps.slice(0, 2), ['record ada: acme /  / none', 'ada leaves acme']);
  assert.equal(steps.at(-1), 'delete ada');
});
