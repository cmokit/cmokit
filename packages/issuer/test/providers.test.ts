// Which Instagram account a person signed in with, read from the Pages they shared (ADR-0090).

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { instagramOf } from '../src/providers.ts';

const page = (instagram?: Record<string, unknown>) => ({
  id: 'p',
  ...(instagram ? { instagram_business_account: instagram } : {}),
});

test('the account is the first linked to one of the Pages shared, by its ID and its handle in lower case without the @', () => {
  const handle = '@Ada.Makes';
  assert.deepEqual(
    instagramOf({
      data: [page(), page({ id: '178', username: handle }), page({ id: '999', username: 'other' })],
    }),
    { id: '178', handle: handle.slice(1).toLowerCase(), page: { id: 'p', name: '', token: null } },
  );
});

test('an ID Meta sends as a number is read as the same string', () => {
  const id = 17841400000000;
  assert.equal(instagramOf({ data: [page({ id, username: 'ada' })] })?.id, String(id));
});

test('a Page whose Instagram account has no ID or no handle is passed over', () => {
  assert.deepEqual(
    instagramOf({
      data: [
        page({ username: 'noid' }),
        page({ id: '1', username: '' }),
        page({ id: '', username: 'empty' }),
        page({ id: '2', username: 7 }),
        page({ id: { not: 'an id' }, username: 'object' }),
        page({ id: '3', username: 'bo' }),
      ],
    }),
    { id: '3', handle: 'bo', page: { id: 'p', name: '', token: null } },
  );
});

test('the Page comes with its name and token, where Meta gave them', () => {
  const acme = { id: 'p-acme', name: 'Acme', access_token: 'page-token' };
  assert.deepEqual(
    instagramOf({ data: [{ ...acme, instagram_business_account: { id: '1', username: 'acme' } }] })
      ?.page,
    { id: acme.id, name: acme.name, token: acme.access_token },
  );
  assert.deepEqual(
    instagramOf({
      data: [
        {
          id: 7,
          name: 3,
          access_token: '',
          instagram_business_account: { id: '1', username: 'a' },
        },
      ],
    })?.page,
    { id: '', name: '', token: null },
    'what is not text is left out',
  );
  assert.equal(
    instagramOf({
      data: [{ id: 'p', access_token: 5, instagram_business_account: { id: '1', username: 'a' } }],
    })?.page.token,
    null,
  );
});

test('no Instagram account is found when no Page shared has one, or Meta sent no list', () => {
  assert.equal(instagramOf({ data: [page(), page()] }), null);
  assert.equal(instagramOf({ data: [] }), null);
  assert.equal(instagramOf({}), null);
  assert.equal(instagramOf({ data: 'not a list' }), null);
  assert.equal(instagramOf(null), null);
  assert.equal(instagramOf({ data: [null] }), null);
});
