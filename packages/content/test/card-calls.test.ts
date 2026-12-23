// A card's taps by their keys (ADR-0081): which calls carry a key, and what a tap made again gets while
// the first one runs, once it answered, and when it never answers within the wait.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cardCallKey, earlierCall } from '../src/card-calls.ts';

const KEY = 'k-0123456789abcdef0123';
const call = (meta: unknown, extra: object = {}) => ({
  method: 'tools/call',
  params: { name: 'piece_approve', arguments: {}, _meta: meta, ...extra },
});

test('a key is read only from a tool call, whole, with its tool', () => {
  assert.deepEqual(cardCallKey(call({ 'cmokit/key': KEY })), { key: KEY, tool: 'piece_approve' });
  assert.equal(
    cardCallKey({ method: 'tools/list', params: { _meta: { 'cmokit/key': KEY } } }),
    undefined,
  );
  assert.equal(cardCallKey({ method: 'tools/call' }), undefined, 'a call with no params');
  assert.equal(cardCallKey(call(undefined)), undefined, 'a call with no _meta');
  assert.equal(cardCallKey(call('cmokit/key')), undefined, '_meta that is not an object');
  assert.equal(cardCallKey(call({ 'cmokit/key': 42 })), undefined, 'a key that is not text');
  assert.equal(cardCallKey(call({ 'cmokit/key': 'short' })), undefined, 'a key too short');
  assert.equal(cardCallKey(call({ 'cmokit/key': 'k'.repeat(65) })), undefined, 'a key too long');
  assert.equal(cardCallKey(call({ 'cmokit/key': `${KEY} ` })), undefined, 'text after the key');
  assert.equal(cardCallKey(call({ 'cmokit/key': ` ${KEY}` })), undefined, 'text before the key');
  assert.equal(cardCallKey(call({ 'cmokit/key': KEY }, { name: 7 })), undefined, 'no tool named');
});

/** A brand's store whose card call under the key is in each state in turn, the last repeated. */
function store(states: ({ state: 'new' | 'running' } | { state: 'done'; answer: unknown })[]) {
  const asked: unknown[][] = [];
  return {
    asked,
    cardCallBegin: async (...args: unknown[]) => {
      asked.push(args);
      return states[Math.min(asked.length - 1, states.length - 1)]!;
    },
  };
}
const wait = { most: 30, every: 10 };

test('a tap made for the first time runs, and one made again gets the first answer', async () => {
  const fresh = store([{ state: 'new' }]);
  assert.equal(
    await earlierCall(fresh, 'ada', { key: KEY, tool: 'piece_approve' }, wait),
    undefined,
  );
  assert.deepEqual(fresh.asked, [['ada', KEY, 'piece_approve']]);
  const answered = store([{ state: 'done', answer: { saved: true } }]);
  assert.deepEqual(await earlierCall(answered, 'ada', { key: KEY, tool: 'piece_approve' }, wait), {
    result: { saved: true },
  });
});

test('a tap made again while the first runs waits for its answer, looking again each step', async () => {
  const running = store([{ state: 'running' }, { state: 'running' }, { state: 'done', answer: 1 }]);
  assert.deepEqual(await earlierCall(running, 'ada', { key: KEY, tool: 't' }, wait), { result: 1 });
  assert.equal(running.asked.length, 3);
});

test('a first tap still running past the wait gets a word to look again, and nothing runs', async () => {
  const stuck = store([{ state: 'running' }]);
  const answer = await earlierCall(stuck, 'ada', { key: KEY, tool: 't' }, wait);
  assert.deepEqual(answer, {
    result: {
      content: [{ type: 'text', text: 'CMOKit is still saving this tap. Look again in a moment.' }],
      isError: true,
    },
  });
  assert.equal(
    stuck.asked.length,
    wait.most / wait.every + 1,
    'it looks until the wait is up, once more at the end',
  );
});
