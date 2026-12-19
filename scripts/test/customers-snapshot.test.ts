import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compare, type Snapshot } from '../customers-snapshot.ts';

const before: Snapshot = {
  namespace: { id: 'ns1' },
  objects: [
    { id: 'a', hasStoredData: true },
    { id: 'b', hasStoredData: false },
  ],
};
const later = (objects: Snapshot['objects'], id = 'ns1'): Snapshot => ({
  namespace: { id },
  objects,
});

test('a deploy that keeps every object passes', () => {
  assert.deepEqual(compare(before, later(before.objects)), []);
});

test('new objects and objects gaining data are not losses', () => {
  assert.deepEqual(
    compare(
      before,
      later([
        { id: 'a', hasStoredData: true },
        { id: 'b', hasStoredData: true },
        { id: 'c', hasStoredData: true },
      ]),
    ),
    [],
  );
});

test('a missing object, an emptied object or a new namespace fails', () => {
  assert.deepEqual(compare(before, later([{ id: 'a', hasStoredData: false }])), [
    '1 of 2 objects are missing',
    '1 of 1 objects holding data no longer do',
  ]);
  assert.deepEqual(compare(before, later(before.objects, 'ns2')), [
    'the namespace changed from ns1 to ns2',
  ]);
});
