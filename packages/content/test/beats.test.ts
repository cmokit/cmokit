// A row of beats, one at a time (apps/ui/beats.ts): the beat it opens on and goes to next, the line
// between its arrows, the strip, what comes after an upload, and the steps that get a clip.
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  START,
  STOP,
  beatOf,
  firstToGet,
  nextToGet,
  onTo,
  playable,
  stepsOf,
  stripOf,
  swipedTo,
} from '../apps/ui/beats.ts';

test('a row opens on the first beat still to get, or the first once every one is ready', () => {
  assert.equal(firstToGet([true, true, false, false]), 2);
  assert.equal(firstToGet([false, true]), 0);
  assert.equal(firstToGet([true, true]), 0, 'all ready');
  assert.equal(firstToGet([]), 0);
});

test('once a beat is got, the row goes on to the next still to get, round to the start', () => {
  const ready = [false, true, false, true];
  assert.equal(nextToGet(ready, 0), 2, 'past one already ready');
  assert.equal(nextToGet(ready, 2), 0, 'round to the start');
  assert.equal(nextToGet([true, true, true], 1), 1, 'none left: it stays');
  assert.equal(nextToGet([false], 0), 0, 'a row of one');
});

test('the line between the arrows counts beats from 1', () => {
  assert.equal(beatOf(2, 6), 'Beat 3 of 6');
  assert.equal(beatOf(0, 1), 'Beat 1 of 1');
});

test('the strip has a thumbnail for each beat, and the voiceover last where the row has it', () => {
  assert.deepEqual(stripOf([true, false], 1), [
    { name: 'Beat 1', ready: true, shown: false, label: 'Beat 1, ready' },
    { name: 'Beat 2', ready: false, shown: true, label: 'Beat 2, to record, shown' },
  ]);
  const withVoice = stripOf([true, true, false], 0, true);
  assert.deepEqual(
    withVoice.map((t) => t.label),
    ['Beat 1, ready, shown', 'Beat 2, ready', 'Voiceover, to record'],
  );
});

test('after an upload, the line and button go on to the next beat, or the voiceover after the last', () => {
  assert.deepEqual(onTo(2, 6, true), { line: 'Looks right? On to beat 4.', button: 'Next beat' });
  assert.deepEqual(onTo(1, 2, true), {
    line: 'Looks right? On to the voiceover.',
    button: 'Next',
  });
  assert.equal(onTo(1, 2, false), null, 'the last beat, with no voiceover after it');
  assert.equal(onTo(2, 2, true), null, 'the voiceover itself');
});

test("a screen recording's steps start and stop the recording around its own, a line a step", () => {
  const shot = 'Open a new chat in Claude.\n  Type the question, then hold on the cursor.  \n\n';
  assert.deepEqual(stepsOf(shot, true), [
    START,
    'Open a new chat in Claude.',
    'Type the question, then hold on the cursor.',
    STOP,
  ]);
  assert.deepEqual(stepsOf(null, true), [START, STOP], 'a piece that gives none');
  assert.deepEqual(stepsOf('Film it on your phone, held upright.', false), [
    'Film it on your phone, held upright.',
  ]);
  assert.deepEqual(stepsOf(null, false), []);
});

test('a clip kept on the account page plays from its link asked to play', () => {
  assert.equal(
    playable('https://app.example/media/acme/p1/up-1-a.mov'),
    'https://app.example/media/acme/p1/up-1-a.mov?play=1',
  );
  assert.equal(
    playable('https://app.example/media/x.mp4?v=2'),
    'https://app.example/media/x.mp4?v=2&play=1',
  );
});

test('a row shows the card it scrolls to, and holds the one an arrow goes to until it gets there', () => {
  assert.deepEqual(swipedTo(0, 390, 3, null), { at: 0, going: null });
  assert.deepEqual(swipedTo(200, 390, 3, null), { at: 1, going: null }, 'past halfway');
  assert.deepEqual(swipedTo(9000, 390, 3, null), { at: 2, going: null }, 'never past the last');
  assert.deepEqual(swipedTo(-20, 390, 3, null), { at: 0, going: null }, 'nor before the first');
  assert.deepEqual(
    swipedTo(2, 390, 3, 1),
    { at: 1, going: 1 },
    'on its way, it stays on the card gone to',
  );
  assert.deepEqual(swipedTo(389.5, 390, 3, 1), { at: 1, going: null }, 'there');
  assert.deepEqual(
    swipedTo(2, 390, 3, 1, true),
    { at: 0, going: null },
    'stopped short: the nearest',
  );
});
