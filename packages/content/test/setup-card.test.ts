import assert from 'node:assert/strict';
import { test } from 'node:test';
import { connectLabel, linkFor, rows, type Status } from '../apps/setup/rows.ts';

const status: Status = {
  access: 'active',
  connections: [
    { vendor: 'luma', label: 'Luma', calendar: 'Supper calendar', connected_at: '2026-11-09T12:00:00.000Z', page: 'https://app.example/events/connect?b=acme' },
  ],
  missing: [
    { what: 'instagram', vendor: 'instagram', label: 'Instagram', optional: true, link: 'https://app.example/waitlist' },
    { what: 'terms', label: 'CMOKit beta terms', link: 'https://content.example/customers/acme/terms?t=abc' },
  ],
};

test('the setup card puts what is needed first, then each connection by name, ready or missing', () => {
  assert.deepEqual(rows(status).map((r) => [r.label, r.state, r.optional]), [
    ['CMOKit beta terms', 'missing', false],
    ['Instagram', 'missing', true],
    ['Luma', 'ready', false],
  ]);
  const [terms, instagram, luma] = rows(status);
  assert.equal(luma.page, 'https://app.example/events/connect?b=acme', 'a ready row\'s Disconnect opens its page on the account page');
  assert.equal(luma.detail, 'Supper calendar');
  assert.equal(connectLabel(terms), 'Accept');
  assert.equal(connectLabel(instagram), 'Connect Instagram');
});

test('Connect opens the link from the status read just then, as each link works once', () => {
  assert.equal(linkFor(status, 'instagram'), 'https://app.example/waitlist');
  assert.equal(linkFor({ ...status, missing: [] }, 'instagram'), undefined, 'connected meanwhile');
});

test('a ready connection with no page on an account page has no Disconnect', () => {
  const [ready] = rows({ connections: [{ vendor: 'luma', calendar: 'Supper calendar', connected_at: '2026-11-09T12:00:00.000Z' }] });
  assert.equal(ready.page, undefined);
});

test('Instagram is one row: what it gives before it connects, and where its messages stand after', () => {
  const [missing] = rows({ missing: [{ what: 'instagram', vendor: 'instagram', label: 'Instagram', optional: true, link: 'https://app.example/instagram', about: 'Post, read results, and answer messages.' }] });
  assert.equal(missing.about, 'Post, read results, and answer messages.');
  assert.equal(connectLabel(missing), 'Connect Instagram');
  const connected = (messages: NonNullable<Parameters<typeof rows>[0]['connections']>[number]['messages']) =>
    rows({ connections: [{ vendor: 'instagram', label: 'Instagram', calendar: '@acme', connected_at: '2026-11-09T12:00:00.000Z', page: 'https://app.example/instagram', messages }] })[0]!;
  assert.equal(connected({ state: 'on' }).detail, '@acme, posts and messages');
  const reconnect = connected({ state: 'reconnect', link: 'https://app.example/instagram' });
  assert.equal(reconnect.detail, '@acme. Reconnect to add messages.');
  assert.deepEqual(reconnect.messages, { state: 'reconnect', link: 'https://app.example/instagram' });
  const allow = connected({ state: 'allow', step: 'In Instagram, turn on Allow access to messages.' });
  assert.equal(allow.detail, '@acme');
  assert.equal(allow.messages?.state, 'allow');
});
