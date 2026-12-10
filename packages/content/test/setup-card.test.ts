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
  assert.equal(connectLabel(instagram), 'Connect');
});

test('Connect opens the link from the status read just then, as each link works once', () => {
  assert.equal(linkFor(status, 'instagram'), 'https://app.example/waitlist');
  assert.equal(linkFor({ ...status, missing: [] }, 'instagram'), undefined, 'connected meanwhile');
});

test('a ready connection with no page on an account page has no Disconnect', () => {
  const [ready] = rows({ connections: [{ vendor: 'luma', calendar: 'Supper calendar', connected_at: '2026-11-09T12:00:00.000Z' }] });
  assert.equal(ready.page, undefined);
});

test('Instagram messages show their two steps, the first done by the row\'s button', () => {
  const steps = ['Let CMOKit read messages.', 'In Instagram, turn on Allow access to messages.'];
  const [messages] = rows({ missing: [{ what: 'instagram messages', vendor: 'instagram_messages', label: 'Instagram messages', optional: true, link: 'https://app.example/messages', steps }] });
  assert.deepEqual(messages.steps, steps);
  assert.equal(connectLabel(messages), 'Turn on messages');
  assert.equal(rows(status)[1]!.steps, undefined, 'a connection with only its link lists no steps');
});
