import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SPEEDS, advance, clock, pace, reading, words } from '../apps/portal/teleprompter.ts';

test('the teleprompter reads at a steady pace in words a minute', () => {
  const script = 'one two three\nfour  five six';
  assert.equal(words(script), 6);
  assert.equal(words('  '), 0);
  assert.equal(reading(script, 'Normal'), (6 / SPEEDS.Normal) * 60);
  assert.ok(reading(script, 'Slow') > reading(script, 'Normal') && reading(script, 'Normal') > reading(script, 'Fast'), 'slower takes longer');
  assert.equal(pace(script, 'Normal', 600), 600 / reading(script, 'Normal'), 'the last line reaches the band as the last word is read');
  assert.equal(pace('', 'Normal', 600), 600 / reading('x', 'Normal'), 'an empty script still moves');
  assert.equal(pace(script, 'Fast', -10), 0);
});

test('the script advances with time and stops at its end', () => {
  assert.equal(advance(0, 20, 0.5, 100), 10);
  assert.equal(advance(95, 20, 1, 100), 100, 'stops at the end');
  assert.equal(advance(40, 20, -1, 100), 40, 'time never runs back');
  assert.equal(advance(0, 20, 1, -5), 0);
});

test('a take\'s length reads as minutes and seconds', () => {
  assert.equal(clock(0), '0:00');
  assert.equal(clock(14.7), '0:14');
  assert.equal(clock(65), '1:05');
  assert.equal(clock(-3), '0:00');
});
