import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decodeCall, encodeCall, encodeResult } from '../src/wire.ts';

const across = (args: unknown[]) => decodeCall(JSON.parse(encodeCall(args)));

test('an argument left out arrives left out, and null arrives null', () => {
  const args = across(['ada', 'p1', 'seen', undefined]);
  assert.equal(args.length, 4);
  assert.equal(args[3], undefined, 'Approve all sends no accept, and the object sees none');
  assert.deepEqual(across(['ada', null]), ['ada', null], 'a null the caller meant stays null');
  assert.deepEqual(across([undefined, 'x', undefined]), [undefined, 'x', undefined]);
});

test('a plain array, as the restore path sends, is taken as it is', () => {
  assert.deepEqual(decodeCall(['a', null]), ['a', null]);
});

test('a result of undefined comes back undefined, and null comes back null', () => {
  assert.equal(
    (JSON.parse(JSON.stringify(encodeResult(undefined))) as { result?: unknown }).result,
    undefined,
  );
  assert.equal(
    (JSON.parse(JSON.stringify(encodeResult(null))) as { result?: unknown }).result,
    null,
  );
});
