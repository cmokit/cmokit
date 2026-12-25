// The voiceover card beat by beat (ADR-0091): which beats one take records, the teleprompter for just
// them, the end of the beat before as the person gets ready, the beat after once they listen back, and
// each beat's line on the list. Every expectation is worked out from the beats given.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  PRE_ROLL,
  beatsFor,
  beatsLower,
  firstRun,
  playStretch,
  retakeOf,
  headOf,
  onlyBeats,
  playOn,
  preRoll,
  rowOf,
  shortDate,
  stretchOf,
  type Heard,
  type Player,
} from '../apps/portal/retakes.ts';

const ended = () => undefined;

const LINK = 'https://app.example/media/acme/p1/voice-aaaaaaaa.m4a';
const heard = (
  beat: number,
  state: Heard['state'],
  play: string | null,
  from: string | null = null,
): Heard => ({
  beat,
  state,
  play,
  from,
  at: state === 'new' ? null : '2026-12-25T10:00:00.000Z',
});

test('one take records the first run of beats one after another', () => {
  assert.deepEqual(firstRun([4, 1, 2]), [1, 2]);
  assert.deepEqual(firstRun([3]), [3]);
  assert.deepEqual(firstRun([]), []);
  assert.equal(beatsLower([2, 3, 4]), 'beats 2 to 4');
  assert.equal(beatsLower([1]), 'beat 1');
});

test("the teleprompter for some beats keeps each one's seconds, the first from 0", () => {
  const beats = [0, 4.5, 9].map((from, i) => ({
    beat: i + 1,
    line: `Line ${i + 1}`,
    from,
    to: from + 4.5,
  }));
  assert.deepEqual(onlyBeats(beats, [2, 3]), [
    { line: 'Line 2', from: 0, to: 4.5 },
    { line: 'Line 3', from: 9 - 4.5, to: 9 + 4.5 - 4.5 },
  ]);
  assert.deepEqual(onlyBeats(beats, []), []);
});

test('a link plays its stretch of a recording, to its end where it names none', () => {
  assert.deepEqual(stretchOf(`${LINK}#t=5.012,9.513`), { src: LINK, from: 5.012, to: 9.513 });
  assert.deepEqual(stretchOf(`${LINK}#t=37`), { src: LINK, from: 37, to: null });
  assert.equal(stretchOf(LINK), null);
  assert.equal(stretchOf(null), null);
});

test('getting ready plays the end of the beat before, and listening back plays on into the beat after', () => {
  const list = [
    heard(1, 'recorded', `${LINK}#t=0.1,5`),
    heard(2, 'changed', null),
    heard(3, 'shared', `${LINK}#t=9,19`, 'Hook one'),
    heard(4, 'shared', `${LINK}#t=19`, 'Hook one'),
  ];
  assert.deepEqual(preRoll(list, 2), { src: LINK, from: 5 - PRE_ROLL, to: 5 });
  assert.deepEqual(
    preRoll([heard(1, 'recorded', `${LINK}#t=4,5`)], 2),
    { src: LINK, from: 4, to: 5 },
    'a beat shorter than the pre-roll plays whole',
  );
  assert.deepEqual(
    preRoll(list, 5),
    { src: LINK, from: 19, to: null },
    'a take that ends with it plays to its end',
  );
  assert.equal(preRoll(list, 1), null, 'the first beat has none before it');
  assert.equal(preRoll(list, 3), null, 'a beat before with no recording plays nothing');
  assert.deepEqual(playOn(list, 2), { src: LINK, from: 9, to: 19 });
  assert.equal(playOn(list, 4), null);
});

test("each beat's line says where its recording comes from, or that it is to record", () => {
  assert.equal(rowOf(heard(1, 'new', null)), 'New line, to record');
  assert.equal(rowOf(heard(1, 'changed', null)), 'Says something new');
  assert.equal(rowOf(heard(2, 'offered', LINK, 'Hook one')), 'Uses your recording for Hook one');
  assert.equal(rowOf(heard(2, 'offered', LINK)), 'Uses your recording for another Reel');
  assert.equal(rowOf(heard(2, 'shared', LINK, 'Hook one')), 'From Hook one');
  assert.equal(rowOf(heard(2, 'shared', LINK)), 'From another Reel');
  assert.equal(rowOf(heard(1, 'recorded', LINK)), 'Recorded Dec 25');
  assert.equal(rowOf({ ...heard(1, 'recorded', LINK), at: null }), 'Recorded');
  assert.equal(shortDate('2026-03-04T00:00:00Z'), 'Mar 4');
  assert.equal(shortDate('soon'), 'soon');
});

test('the card asks for the first beats where another Reel gives the rest, and names what changed once recorded', () => {
  const before = [
    heard(1, 'new', null),
    heard(2, 'offered', LINK, 'Hook one'),
    heard(3, 'offered', LINK, 'Hook one'),
  ];
  assert.deepEqual(headOf(before, [1]), {
    title: 'Record beat 1',
    line: 'Beats 2 and 3 say the same as Hook one, so they use that recording.',
  });
  assert.deepEqual(headOf(before.slice(0, 2), [1]), {
    title: 'Record beat 1',
    line: 'Beat 2 says the same as Hook one, so it uses that recording.',
  });
  assert.deepEqual(headOf([heard(1, 'new', null), heard(2, 'new', null)], [1, 2]), {
    title: 'Record beats 1 and 2',
    line: null,
  });
  const after = [
    heard(1, 'recorded', LINK),
    heard(2, 'changed', null),
    heard(3, 'shared', LINK, 'Hook one'),
  ];
  assert.deepEqual(headOf(after, [2]), {
    title: 'Your voiceover',
    line: 'Beat 2 says something new. Record just beat 2, and the rest stays as it is.',
  });
  assert.deepEqual(headOf(after, []), { title: 'Your voiceover', line: null });
});

test('a take of some beats sits where they do in the Reel, between the beat before and the one after', () => {
  const beats = [0, 4, 9].map((from, i) => ({
    beat: i + 1,
    line: `Line ${i + 1}`,
    from,
    to: from + 4,
  }));
  const list = [
    heard(1, 'recorded', `${LINK}#t=0.1,4`),
    heard(2, 'changed', null),
    heard(3, 'shared', `${LINK}#t=9,13`, 'Hook one'),
  ];
  // At 80%, each beat starts a quarter later.
  assert.deepEqual(retakeOf(list, beats, [2], 0.8), {
    place: { first: 2, of: 3, from: 4 / 0.8 },
    before: { stretch: { src: LINK, from: 4 - PRE_ROLL, to: 4 }, beat: 1 },
    after: { stretch: { src: LINK, from: 9, to: 13 }, beat: 3, from: 'Hook one' },
    matched: true,
    named: 'beat 2',
  });
  assert.deepEqual(retakeOf([heard(1, 'new', null)], beats.slice(0, 1), [1], 1), {
    place: { first: 1, of: 1, from: 0 },
    before: null,
    after: null,
    matched: false,
    named: 'beat 1',
  });
  assert.equal(retakeOf(list, beats, null, 1), null, 'a take of every beat');
  assert.equal(retakeOf(undefined, beats, [2], 1), null);
  assert.equal(retakeOf(list, null, [2], 1), null);
  assert.equal(retakeOf(list, beats, [7], 1), null, 'a beat the Reel has not');

  assert.deepEqual(beatsFor(beats, [3], 100), [{ line: 'Line 3', from: 0, to: 4 }]);
  assert.deepEqual(
    beatsFor(beats, null, 80),
    beats.map((b) => ({ ...b, from: b.from / 0.8, to: b.to / 0.8 })),
  );
  assert.equal(beatsFor(null, [1], 100), null);
});

test('a stretch plays on the one player from where it begins, to where it ends', () => {
  const calls: string[] = [];
  const player: Player = {
    src: '',
    muted: false,
    addEventListener: (event) => calls.push(event),
    play: async () => {
      calls.push('play');
    },
    pause: () => undefined,
  };
  const used = playStretch(player, { src: LINK, from: 2.5, to: 5 }, true, ended);
  assert.equal(used, player);
  assert.deepEqual([player.src, player.muted, calls], [`${LINK}#t=2.5,5`, true, ['ended', 'play']]);
  playStretch(player, { src: LINK, from: 9, to: null }, false, ended);
  assert.deepEqual([player.src, player.muted], [`${LINK}#t=9`, false]);
});
