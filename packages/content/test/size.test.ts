// A file's size as a person reads it (size.ts): the largest unit it reaches, one decimal at most.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileSize } from '../src/size.ts';

const KB = 1024;
const MB = 1024 * KB;
const GB = 1024 * MB;

test('a size reads in the largest of KB, MB and GB it reaches', () => {
  assert.equal(fileSize(340 * KB), '340 KB');
  assert.equal(fileSize(1.5 * MB), '1.5 MB');
  assert.equal(fileSize(2 * GB), '2 GB');
  assert.equal(fileSize(100 * MB), '100 MB');
  assert.equal(fileSize(GB), '1 GB');
});

test('a size keeps at most one decimal, and drops a trailing .0', () => {
  const bytes = 345.67 * KB;
  assert.equal(fileSize(bytes), `${Math.round((bytes / KB) * 10) / 10} KB`);
  assert.equal(fileSize(3 * MB + 1), '3 MB');
  assert.equal(fileSize(2.25 * GB), '2.3 GB');
});

test('a size that rounds up to the next unit reads in it', () => {
  assert.equal(fileSize(MB - 1), '1 MB');
  assert.equal(fileSize(GB - 1), '1 GB');
  assert.equal(fileSize(1023.94 * KB), '1023.9 KB');
});

test('a size under a kilobyte, or none, reads in KB, and GB is the largest unit', () => {
  assert.equal(fileSize(0), '0 KB');
  assert.equal(fileSize(512), '0.5 KB');
  assert.equal(fileSize(-5), '0 KB');
  assert.equal(fileSize(2048 * GB), '2048 GB');
});
