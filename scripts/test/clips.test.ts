// Cutting a recorded run into its steps' clips (ADR-0057). A clip spans its step, starting half a
// second early in a flow's video, on the step in the recorder's, and never before the video does;
// the caption track is WebVTT as the W3C specification writes it (https://www.w3.org/TR/webvtt1/,
// § 4.1): the `WEBVTT` line, a blank line, and a cue timed `hh:mm:ss.ttt --> hh:mm:ss.ttt`
// followed by its text.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { captions, clipName, clipsOf } from '../../e2e/clips.ts';

const START = new Date('2026-12-05T12:00:00.000Z');
const at = (seconds: number) => new Date(START.getTime() + seconds * 1000);

test('each step is a clip of its own span, from half a second before it starts', () => {
  assert.deepEqual(clipsOf(START, [
    { title: 'Ask Claude what is left to set up', startTime: at(0.2), duration: 4_000 },
    { title: 'Tap Connect on Meta ads', startTime: at(10), duration: 2_500 },
  ]), [
    { index: 1, title: 'Ask Claude what is left to set up', start: 0, end: 4.2 },
    { index: 2, title: 'Tap Connect on Meta ads', start: 9.5, end: 12.5 },
  ]);
});

test('a clip from the recorder\'s own film starts on its step, with no lead-in', () => {
  assert.deepEqual(clipsOf(START, [{ title: 'Boosts and their results', startTime: at(3.4), duration: 5_500 }], 0), [
    { index: 1, title: 'Boosts and their results', start: 3.4, end: 8.9 },
  ]);
});

test('a clip is named for its run and screen, its place and its step', () => {
  const clip = { index: 3, title: 'Post it, and CMOKit finds the post on Instagram', start: 0, end: 1 };
  assert.equal(clipName('make-mobile', clip), 'make-mobile-03-post-it-and-cmokit-finds-the-post-on-instagram');
});

test('the caption track is one cue, the step\'s title, for the whole clip', () => {
  const clip = { index: 1, title: 'Approve and run', start: 61.25, end: 3_725.5 };
  assert.equal(captions(clip), 'WEBVTT\n\n00:00:00.000 --> 01:01:04.250\nApprove and run\n');
});
