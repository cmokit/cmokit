import assert from 'node:assert/strict';
import { test } from 'node:test';
import { connectionRows, listed } from '../src/connection-rows.ts';

const events = { label: 'Acme Events', name: null, link: '/events/connect?b=acme' };

test('names are listed as a sentence lists them', () => {
  assert.equal(listed([]), '');
  assert.equal(listed(['Ada']), 'Ada');
  assert.equal(listed(['Ada', 'Bob']), 'Ada and Bob');
  assert.equal(listed(['Ada', 'Bob', 'Cy']), 'Ada, Bob, and Cy');
  assert.equal(listed(['Ada', 'Bob', 'Cy', 'Di']), 'Ada, Bob, Cy, and Di');
});

test('only the event platform has a row where the server has no Meta app', () => {
  assert.deepEqual(connectionRows({ events }), [
    {
      vendor: 'events',
      label: 'Acme Events',
      state: 'Not connected. Only for brands that sell events.',
      connected: false,
      link: '/events/connect?b=acme',
    },
  ]);
});

test('each row says whether it is connected and as what, Instagram, then Meta ads, then events', () => {
  const rows = connectionRows({
    instagram: { handle: 'acme.makes', link: '/instagram/connect?b=acme' },
    meta: { adAccounts: ['Acme ads'], link: '/meta/connect?b=acme' },
    events: { ...events, name: 'Supper calendar' },
  });
  assert.deepEqual(
    rows.map((r) => [r.vendor, r.label, r.state, r.connected, r.link]),
    [
      ['instagram', 'Instagram', 'Connected as @acme.makes', true, '/instagram/connect?b=acme'],
      ['meta', 'Meta ads', 'Connected, ad account Acme ads', true, '/meta/connect?b=acme'],
      ['events', 'Acme Events', 'Connected as Supper calendar', true, '/events/connect?b=acme'],
    ],
  );
});

test('nothing connected reads Not connected, and Meta ads shared with no ad account says so', () => {
  const rows = connectionRows({
    instagram: { handle: null, link: '/i' },
    meta: { adAccounts: null, link: '/m' },
    events,
  });
  assert.deepEqual(
    rows.map((r) => [r.state, r.connected]),
    [
      ['Not connected', false],
      ['Not connected', false],
      ['Not connected. Only for brands that sell events.', false],
    ],
  );
  const [none] = connectionRows({ meta: { adAccounts: [], link: '/m' }, events });
  assert.deepEqual(
    [none?.state, none?.connected],
    ['Connected, but Meta shared no ad account', true],
  );
});

test('several ad accounts are named in a list', () => {
  for (const names of [
    ['A', 'B'],
    ['A', 'B', 'C'],
  ]) {
    const [row] = connectionRows({ meta: { adAccounts: names, link: '/m' }, events });
    assert.equal(row?.state, `Connected, ad accounts ${listed(names)}`);
  }
});
