// Cutting a recorded run into its steps' clips (ADR-0057). A clip spans its step, starting half a
// second early in a flow's video, on the step in the recorder's, and never before the video does;
// the caption track is WebVTT as the W3C specification writes it (https://www.w3.org/TR/webvtt1/,
// § 4.1): the `WEBVTT` line, a blank line, and a cue timed `hh:mm:ss.ttt --> hh:mm:ss.ttt`
// followed by its text.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { captions, clipName, clipsOf, LEAD_IN } from '../../e2e/clips.ts';

const START = new Date('2026-12-05T12:00:00.000Z');
const at = (seconds: number) => new Date(START.getTime() + seconds * 1000);

test("a flow's step is a clip of its own span, from half a second before it starts", () => {
  assert.deepEqual(
    clipsOf(START, [
      { title: 'Ask Claude what is left to set up', startTime: at(0.2), duration: 4_000 },
      { title: 'Tap Connect on Meta ads', startTime: at(10), duration: 2_500 },
    ]),
    [
      { index: 1, title: 'Ask Claude what is left to set up', start: 0, end: 4.2 },
      { index: 2, title: 'Tap Connect on Meta ads', start: 9.5, end: 12.5 },
    ],
  );
});

test("a clip from the recorder's own film starts on its step, with no lead-in", () => {
  assert.deepEqual(
    clipsOf(START, [{ title: 'Boosts and their results', startTime: at(3.4), duration: 5_500 }], 0),
    [{ index: 1, title: 'Boosts and their results', start: 3.4, end: 8.9 }],
  );
});

test("across steps of every length and start, a film's clip is its step exactly, and a flow's starts its lead-in early", () => {
  for (const offset of [0, 0.1, 0.49, 0.5, 1, 3.4, 12.25, 90]) {
    for (const ms of [250, 1_000, 5_000, 5_500, 10_000, 11_000, 30_000]) {
      const steps = [
        { title: 'First', startTime: at(offset), duration: ms },
        { title: 'Second', startTime: at(offset + ms / 1000 + 2), duration: ms },
      ];
      for (const [i, clip] of clipsOf(START, steps, 0).entries()) {
        const from = (steps[i]!.startTime.getTime() - START.getTime()) / 1000;
        assert.equal(clip.start, from, `film, ${offset} s in`);
        assert.ok(Math.abs(clip.end - clip.start - ms / 1000) < 1e-9, `film, ${ms} ms long`);
      }
      for (const [i, clip] of clipsOf(START, steps).entries()) {
        const from = (steps[i]!.startTime.getTime() - START.getTime()) / 1000;
        assert.equal(clip.start, Math.max(0, from - LEAD_IN), `flow, ${offset} s in`);
        assert.equal(clip.end, from + ms / 1000, `flow, ${ms} ms long`);
      }
    }
  }
});

test('a clip is named for its run and screen, its place and its step', () => {
  const clip = {
    index: 3,
    title: 'Post it, and CMOKit finds the post on Instagram',
    start: 0,
    end: 1,
  };
  assert.equal(
    clipName('make-mobile', clip),
    'make-mobile-03-post-it-and-cmokit-finds-the-post-on-instagram',
  );
});

test("the caption track is one cue, the step's title, for the whole clip", () => {
  const clip = { index: 1, title: 'Approve and run', start: 61.25, end: 3_725.5 };
  assert.equal(captions(clip), 'WEBVTT\n\n00:00:00.000 --> 01:01:04.250\nApprove and run\n');
});
