// One clock for every length a card or page shows (apps/ui/clock.ts): whole seconds gone by.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clock } from '../apps/ui/clock.ts';
import { clock as prompterClock } from '../apps/portal/teleprompter.ts';

test('a length shows the whole seconds gone by, half a second included', () => {
  assert.equal(clock(0), '0:00');
  assert.equal(clock(6.5), '0:06', 'half a second past six is still six');
  assert.equal(clock(6.49), '0:06');
  assert.equal(clock(59.5), '0:59', 'a minute is not reached early');
  assert.equal(clock(60), '1:00');
  assert.equal(clock(65.9), '1:05');
  assert.equal(clock(-3), '0:00', 'never below zero');
});

test('the player and the teleprompter show a length with the same clock', () => {
  assert.equal(prompterClock, clock);
});
