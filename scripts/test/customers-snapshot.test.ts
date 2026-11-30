import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compare, type Snapshot } from '../customers-snapshot.ts';

const before: Snapshot = {
  namespace: { id: 'ns1', script: 'cmokit-content' },
  objects: [{ id: 'a', hasStoredData: true }, { id: 'b', hasStoredData: false }],
};
const moved = (objects: Snapshot['objects'], id = 'ns1'): Snapshot => ({ namespace: { id, script: 'cmokit' }, objects });

test('a handover that keeps every object passes', () => {
  assert.deepEqual(compare(before, moved(before.objects), 'cmokit'), []);
});

test('new objects and objects gaining data are not losses', () => {
  assert.deepEqual(compare(before, moved([{ id: 'a', hasStoredData: true }, { id: 'b', hasStoredData: true }, { id: 'c', hasStoredData: true }]), 'cmokit'), []);
});

test('a missing object, an emptied object, a new namespace or the wrong owner fails', () => {
  assert.deepEqual(compare(before, moved([{ id: 'a', hasStoredData: false }]), 'cmokit'), ['1 of 2 objects are missing', '1 of 1 objects holding data no longer do']);
  assert.deepEqual(compare(before, moved(before.objects, 'ns2'), 'cmokit'), ['the namespace changed from ns1 to ns2']);
  assert.deepEqual(compare(before, before, 'cmokit'), ['the namespace belongs to cmokit-content, not cmokit']);
});
