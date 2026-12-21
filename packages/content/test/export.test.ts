// What a customer's export makes of each stored row (HST-13): every expectation is derived from the row given.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readableRecords } from '../src/export.ts';

test('every table is exported but the schema bookkeeping, row for row', () => {
  const tables = {
    migrations: [{ version: 1, name: 'tables', at: 0 }],
    users: [{ person: 'ada' }, { person: 'bo' }],
    empty: [],
  };
  const records = readableRecords(tables);
  assert.deepEqual(Object.keys(records), ['users', 'empty']);
  assert.deepEqual(records.users, tables.users);
});

test('a credential or the hash of one is left out, and every other column kept', () => {
  const row = { vendor: 'luma', sealed: 'v1.sealed', hash: 'abc', name: 'Supper calendar' };
  assert.deepEqual(readableRecords({ connections: [row] }).connections, [
    { vendor: row.vendor, name: row.name },
  ]);
});

test('a time column reads as an ISO date, and any other number stays a number', () => {
  const at = Date.UTC(2026, 11, 21, 9, 30);
  const [row] = readableRecords({
    t: [{ at, joined_at: at + 1000, count: at, activated_at: null }],
  }).t!;
  assert.deepEqual(row, {
    at: new Date(at).toISOString(),
    joined_at: new Date(at + 1000).toISOString(),
    count: at,
    activated_at: null,
  });
});

test('text that holds JSON reads as JSON, and any other text stays as it is', () => {
  const record = { id: 'p1', beats: [{ beat: 1 }] };
  const [row] = readableRecords({
    t: [
      {
        record: JSON.stringify(record),
        list: ' ["a"]',
        plain: 'Warm, plain, short.',
        broken: '{ not json',
        bracketed: '[draft] notes',
        number: '42',
        quoted: '"{quoted}"',
      },
    ],
  }).t!;
  assert.deepEqual(row, {
    record,
    list: ['a'],
    plain: 'Warm, plain, short.',
    broken: '{ not json',
    bracketed: '[draft] notes',
    number: '42',
    quoted: '"{quoted}"',
  });
});
