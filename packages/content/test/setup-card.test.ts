import assert from 'node:assert/strict';
import { test } from 'node:test';
import { connectLabel, linkFor, rows, type Status } from '../apps/setup/rows.ts';

const status: Status = {
  access: 'active',
  connections: [{ vendor: 'luma', label: 'Luma', calendar: 'Table calendar', connected_at: '2026-11-09T12:00:00.000Z' }],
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
  assert.equal(luma.vendor, 'luma', 'a ready row disconnects its vendor');
  assert.equal(luma.detail, 'Table calendar');
  assert.equal(connectLabel(terms), 'Accept');
  assert.equal(connectLabel(instagram), 'Connect');
});

test('Connect opens the link from the status read just then, as each link works once', () => {
  assert.equal(linkFor(status, 'instagram'), 'https://app.example/waitlist');
  assert.equal(linkFor({ ...status, missing: [] }, 'instagram'), undefined, 'connected meanwhile');
});
