// An account's email addresses (ADR-0082): none, or several, each proven, one of them primary, each
// held by one account, and `user.email` holding the primary.

import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import {
  addresses,
  holder,
  makePrimary,
  mirror,
  moveAddresses,
  prove,
  removeAddress,
  standsIn,
} from '../src/addresses.ts';
import { createIssuer } from '../src/index.ts';
import { standIn } from '../src/providers.ts';

const T0 = 1_700_000_000_000;

async function records() {
  const db = await createIssuer({
    issuer: 'https://auth.example',
    audience: 'https://content.example/mcp',
    secret: 'a'.repeat(32),
    database: new DatabaseSync(':memory:'),
    providers: {},
  }).adapter();
  const person = async (id: string, email = standIn('instagram', id)) => {
    await db.create({
      model: 'user',
      forceAllowId: true,
      data: {
        id,
        name: id,
        email,
        emailVerified: false,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    });
    return id;
  };
  const userEmail = async (id: string) =>
    (await db.findOne<{ email: string; emailVerified: boolean }>({
      model: 'user',
      where: [{ field: 'id', value: id }],
    }))!;
  return { db, person, userEmail };
}

test('the first address an account proves is its primary, and user.email follows it', async () => {
  const { db, person, userEmail } = await records();
  const ada = await person('ada');
  assert.deepEqual(await addresses(db, ada), []);
  await prove(db, ada, ' Ada@Example.com ', T0);
  await prove(db, ada, 'ada@work.example', T0 + 1);
  assert.deepEqual(await addresses(db, ada), ['ada@example.com', 'ada@work.example']);
  assert.equal((await userEmail(ada)).email, 'ada@example.com');
  assert.equal((await userEmail(ada)).emailVerified, true);
  assert.deepEqual(await holder(db, ' ADA@work.example '), {
    person: ada,
    key: 'ada@example.com',
  });
  assert.equal(await holder(db, 'nobody@example.com'), undefined);
});

test('an address another account holds stays theirs, and a stand-in is never an address', async () => {
  const { db, person, userEmail } = await records();
  const ada = await person('ada');
  const bo = await person('bo');
  await prove(db, ada, 'ada@example.com', T0);
  await prove(db, bo, 'ada@example.com', T0 + 1);
  await prove(db, bo, standIn('instagram', 'bo'), T0 + 2);
  assert.deepEqual(await addresses(db, bo), []);
  assert.equal((await userEmail(bo)).email, standIn('instagram', 'bo'));
  assert.equal(standsIn('X@NO-EMAIL.cmokit.invalid'), true);
  assert.equal(standsIn('x@example.com'), false);
});

test('joining keeps the primary of the account joined, and an account with none takes the other', async () => {
  const { db, person, userEmail } = await records();
  const ada = await person('ada');
  const old = await person('old');
  // The joined account's primary was proved after the joining account's addresses: it stays first.
  await prove(db, old, 'ada@home.example', T0 + 2);
  await prove(db, old, 'ada@work.example', T0 + 1);
  await prove(db, ada, 'ada@example.com', T0 + 3);
  assert.deepEqual(await addresses(db, old), ['ada@home.example', 'ada@work.example']);
  assert.equal(await moveAddresses(db, old, ada), false);
  assert.deepEqual(await addresses(db, ada), [
    'ada@example.com',
    'ada@work.example',
    'ada@home.example',
  ]);
  assert.deepEqual(await addresses(db, old), []);

  const cy = await person('cy');
  assert.equal(await moveAddresses(db, ada, cy), true);
  await db.delete({ model: 'user', where: [{ field: 'id', value: ada }] });
  await mirror(db, cy);
  assert.deepEqual(await addresses(db, cy), [
    'ada@example.com',
    'ada@work.example',
    'ada@home.example',
  ]);
  assert.equal((await userEmail(cy)).email, 'ada@example.com');

  // Nothing to move, and no primary to follow.
  const dee = await person('dee');
  assert.equal(await moveAddresses(db, await person('eve'), dee), false);
  await mirror(db, dee);
  assert.equal((await userEmail(dee)).email, standIn('instagram', 'dee'));
});

test('a person makes another of their addresses primary, and removes any but the primary', async () => {
  const { db, person, userEmail } = await records();
  const ada = await person('ada');
  const bo = await person('bo');
  await prove(db, ada, 'ada@example.com', T0);
  await prove(db, ada, 'ada@work.example', T0 + 1);
  await prove(db, bo, 'bo@example.com', T0 + 2);

  assert.equal(await makePrimary(db, ada, 'bo@example.com'), false, 'not hers');
  assert.equal(await makePrimary(db, ada, ' ADA@work.example '), true);
  assert.deepEqual(await addresses(db, ada), ['ada@work.example', 'ada@example.com']);
  assert.equal((await userEmail(ada)).email, 'ada@work.example');
  assert.deepEqual(await addresses(db, bo), ['bo@example.com'], "another's primary is untouched");

  assert.equal(await removeAddress(db, ada, 'ada@work.example'), false, 'the primary stays');
  assert.equal(await removeAddress(db, ada, 'bo@example.com'), false, 'not hers');
  assert.equal(await removeAddress(db, ada, 'Ada@Example.com'), true);
  assert.deepEqual(await addresses(db, ada), ['ada@work.example']);
  assert.equal(await removeAddress(db, ada, 'ada@example.com'), false, 'already gone');
});

test("an address another account's unproven sign-in still carries can't be made primary", async () => {
  const { db, person, userEmail } = await records();
  const ada = await person('ada');
  await person('other', 'ada@work.example');
  await prove(db, ada, 'ada@example.com', T0);
  await db.create({
    model: 'emailAddress',
    data: { person: ada, address: 'ada@work.example', primary: false, addedAt: T0 + 1 },
  });
  assert.equal(await makePrimary(db, ada, 'ada@work.example'), false);
  assert.equal((await userEmail(ada)).email, 'ada@example.com');
  assert.equal(await makePrimary(db, ada, 'ada@example.com'), true, 'her own primary again');
});
