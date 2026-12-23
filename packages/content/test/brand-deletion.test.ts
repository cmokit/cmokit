// Deleting a brand for everyone on it (brand-deletion.ts): who may, in what order its steps go, how a
// delete cut short is finished, and what the confirmation says goes with it.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  deleteBrand,
  goesWithIt,
  undeletable,
  type BrandDeletionDeps,
} from '../src/brand-deletion.ts';
import { Refusal } from '../src/customer.ts';

/** Stand-ins for the issuer's lists and the brands' stores, recording each step in order. */
function world(lists: Record<string, string[]>, users: Record<string, string[]>, owner?: string) {
  const steps: string[] = [];
  const deps: BrandDeletionDeps = {
    ...(owner ? { owner } : {}),
    brand: (slug) => ({
      isUser: async (person) => (users[slug] ?? []).includes(person),
      users: async () => [...(users[slug] ?? [])],
      erase: async () => {
        steps.push(`erase ${slug}`);
        users[slug] = [];
      },
    }),
    brands: async (person) => [...(lists[person] ?? [])],
    dropBrand: async (person, slug) => {
      steps.push(`drop ${person} ${slug}`);
      lists[person] = (lists[person] ?? []).filter((s) => s !== slug);
    },
    eraseClips: async (slug) => steps.push(`clips ${slug}`),
  };
  return { deps, steps, lists, users };
}

test('the other users lose the brand first, then its records and clips go, then the person loses it', async () => {
  const w = world(
    { ada: ['acme', 'beta'], bob: ['acme'], cy: ['acme', 'gamma'] },
    { acme: ['ada', 'bob', 'cy'], beta: ['ada'] },
  );
  const next = await deleteBrand(w.deps, 'ada', 'acme');
  assert.equal(next, 'beta', "the person's next brand is shown");
  assert.deepEqual(w.steps, [
    'drop bob acme',
    'drop cy acme',
    'erase acme',
    'clips acme',
    'drop ada acme',
  ]);
  assert.deepEqual(w.lists, { ada: ['beta'], bob: [], cy: ['gamma'] });
});

test('with no media, the records still go', async () => {
  const w = world({ ada: ['acme', 'beta'] }, { acme: ['ada'] });
  delete w.deps.eraseClips;
  assert.equal(await deleteBrand(w.deps, 'ada', 'acme'), 'beta');
  assert.deepEqual(w.steps, ['erase acme', 'drop ada acme']);
});

test('a delete cut short after the brand was erased is finished by deleting again', async () => {
  const w = world({ ada: ['acme', 'beta'], bob: [] }, { acme: [] });
  assert.equal(await deleteBrand(w.deps, 'ada', 'acme'), 'beta');
  assert.deepEqual(w.steps, ['erase acme', 'clips acme', 'drop ada acme']);
});

test("only a user deletes a brand, and never their last one or CMOKit's own", async () => {
  const notUser = world({ ada: ['acme', 'beta'] }, { acme: ['bob'] });
  await assert.rejects(deleteBrand(notUser.deps, 'ada', 'acme'), {
    message: 'Only a user of this brand can delete it.',
  });
  await assert.rejects(deleteBrand(notUser.deps, 'ada', 'acme'), Refusal);
  const last = world({ ada: ['acme'] }, { acme: ['ada'] });
  await assert.rejects(deleteBrand(last.deps, 'ada', 'acme'), /only brand/);
  const own = world({ ada: ['acme', 'beta'] }, { acme: ['ada'] }, 'acme');
  await assert.rejects(deleteBrand(own.deps, 'ada', 'acme'), /CMOKit's own waitlist/);
  const elsewhere = world({ ada: ['beta', 'gamma'] }, { acme: ['ada'] });
  await assert.rejects(deleteBrand(elsewhere.deps, 'ada', 'acme'), /not one of yours/);
  for (const w of [notUser, last, own, elsewhere])
    assert.deepEqual(w.steps, [], 'nothing was done');
});

test('a brand is deletable when it is one of several of the person, and not the owner', () => {
  assert.equal(undeletable('acme', ['acme', 'beta'], undefined), undefined);
  assert.equal(undeletable('acme', ['acme', 'beta'], 'beta'), undefined);
  assert.match(undeletable('acme', ['acme', 'beta'], 'acme') ?? '', /CMOKit's own/);
  assert.match(undeletable('acme', ['acme'], undefined) ?? '', /only brand/);
  assert.match(undeletable('acme', [], undefined) ?? '', /not one of yours/);
});

test('what goes with a brand names each connection and each other person, in plain lists', () => {
  const held = 'Its brand context, content, results and waitlist';
  assert.deepEqual(goesWithIt([], []), [held]);
  assert.deepEqual(goesWithIt(['Instagram'], ['Dana']), [
    held,
    'Its Instagram connection, disconnected',
    'Dana loses it too, here and in Claude',
  ]);
  assert.deepEqual(goesWithIt(['Instagram', 'Meta ads'], ['Dana', 'Eli']), [
    held,
    'Its Instagram and Meta ads connections, disconnected',
    'Dana and Eli lose it too, here and in Claude',
  ]);
  const three = ['Dana', 'Eli', 'Fay'];
  assert.equal(
    goesWithIt([], three)[1],
    `${three[0]}, ${three[1]}, and ${three[2]} lose it too, here and in Claude`,
  );
});
