import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CUT_SHORT, FAILED, RECORDINGS, outcome, recordingType } from '../apps/portal/recording.ts';

test('a take is recorded in the first type the browser makes, best first', () => {
  // Every set of types a browser might make, from none to all of them.
  for (let mask = 0; mask < 2 ** RECORDINGS.length; mask++) {
    const makes: string[] = RECORDINGS.filter((_, i) => mask & (2 ** i));
    const first = RECORDINGS.find((type) => makes.includes(type));
    assert.equal(
      recordingType((type) => makes.includes(type)),
      first,
      `makes ${makes.join(', ') || 'none'}`,
    );
  }
  assert.equal(
    recordingType(() => false),
    undefined,
    'a browser that names none chooses its own',
  );
});

test('a take the person stopped is kept to listen back', () => {
  for (const size of [1, 4096, 25 * 1024 ** 2]) {
    assert.deepEqual(outcome({ size, failed: false, stopped: true }), {
      keep: true,
      problem: null,
    });
  }
});

test('a take the microphone cut short is kept, and says it ends early', () => {
  for (const size of [1, 4096]) {
    assert.deepEqual(outcome({ size, failed: false, stopped: false }), {
      keep: true,
      problem: CUT_SHORT,
    });
  }
});

test('a take that failed or holds nothing is not kept, and says so', () => {
  for (const stopped of [true, false]) {
    assert.deepEqual(
      outcome({ size: 4096, failed: true, stopped }),
      { keep: false, problem: FAILED },
      'the recorder failed',
    );
    assert.deepEqual(
      outcome({ size: 0, failed: false, stopped }),
      { keep: false, problem: FAILED },
      'nothing recorded',
    );
    assert.deepEqual(
      outcome({ size: Number.NaN, failed: false, stopped }),
      { keep: false, problem: FAILED },
      'no size',
    );
  }
});
