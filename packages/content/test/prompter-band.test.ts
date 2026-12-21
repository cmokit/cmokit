// The teleprompter read to the beats (ADR-0059) shows the line to say now whole, whatever its length and
// however little time its beat has: a line is never cut off to fit its beat's time.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { BeatPrompter } from '../apps/portal/upload.tsx';
import {
  COUNTDOWN,
  reading,
  SIZE,
  SPEED,
  scaled,
  type Paced,
} from '../apps/portal/teleprompter.ts';

/** A line of `count` words. */
const words = (count: number, word = 'every') =>
  Array.from({ length: count }, (_, i) => `${word}${i}`).join(' ');

/** The reading band's opening tag and everything in it, up to the next beat's dimmed line. */
function band(html: string): { tag: string; inside: string } {
  const at = html.indexOf('data-band');
  assert.ok(at > 0, 'the band is drawn');
  const open = html.lastIndexOf('<div', at);
  const close = html.indexOf('>', at);
  return { tag: html.slice(open, close + 1), inside: html.slice(close + 1) };
}

test("a beat's whole line shows in the band, however long it runs past its beat's time", () => {
  for (const count of [3, 12, 26, 31, 60]) {
    // Each beat is given a quarter of the time its line takes to read at the normal speed.
    const seconds = reading(words(count), SPEED.normal) / 4;
    const beats: Paced[] = [0, 1, 2].map((k) => ({
      line: words(count, `b${k}w`),
      from: k * seconds,
      to: (k + 1) * seconds,
    }));
    const html = renderToStaticMarkup(
      createElement(BeatPrompter, {
        beats,
        running: false,
        recording: true,
        count: null,
        onEnd: () => {},
      }),
    );
    const { tag, inside } = band(html);
    assert.ok(
      inside.includes(beats[0]!.line),
      `${count} words: every word of the line is in the band`,
    );
    assert.doesNotMatch(
      tag,
      /overflow-hidden/,
      `${count} words: the band never hides what spills over`,
    );
    assert.doesNotMatch(
      tag,
      /(^|\s)h-\[/,
      `${count} words: the band has no fixed height to cut the line to`,
    );
  }
});

test('while practicing, each beat in the bar is a button that goes to it; while recording, none is', () => {
  const beats: Paced[] = [0, 1, 2, 3].map((k) => ({
    line: `Line ${k}`,
    from: k * 3,
    to: (k + 1) * 3,
  }));
  const render = (recording: boolean) =>
    renderToStaticMarkup(
      createElement(BeatPrompter, {
        beats,
        running: false,
        recording,
        count: null,
        onEnd: () => {},
      }),
    );
  const practicing = render(false);
  assert.deepEqual(
    [...practicing.matchAll(/aria-label="Go to beat (\d+)"/g)].map((m) => Number(m[1])),
    beats.map((_, k) => k + 1),
  );
  assert.doesNotMatch(render(true), /Go to beat/);
});

/** Four beats of a few words each, three seconds apart. */
const four: Paced[] = [0, 1, 2, 3].map((k) => ({
  line: `Line ${k}`,
  from: k * 3,
  to: (k + 1) * 3,
}));

test("at any text size, a beat's whole line shows in the band, at that size", () => {
  for (let textSize = SIZE.least; textSize <= SIZE.most; textSize += 25) {
    const beats: Paced[] = [0, 1].map((k) => ({
      line: words(31, `b${k}w`),
      from: k * 2,
      to: (k + 1) * 2,
    }));
    const html = renderToStaticMarkup(
      createElement(BeatPrompter, {
        beats,
        running: false,
        recording: false,
        count: null,
        textSize,
        onEnd: () => {},
      }),
    );
    assert.ok(
      band(html).inside.includes(beats[0]!.line),
      `${textSize}%: the whole line is in the band`,
    );
    assert.match(
      html,
      new RegExp(`font-size:${scaled(1.5, textSize)}rem`),
      `${textSize}%: the text is drawn at its size`,
    );
  }
});

test('counting down shows the number left and says it is starting, and a tap on the text does nothing then', () => {
  for (let count = COUNTDOWN; count > 0; count--) {
    const html = renderToStaticMarkup(
      createElement(BeatPrompter, {
        beats: four,
        running: false,
        recording: false,
        count,
        onTap: () => {},
        onEnd: () => {},
      }),
    );
    assert.ok(html.includes(`>${count}</span>`), `${count} is shown`);
    assert.ok(html.includes(`Starting in ${count}`), `it says it starts in ${count}`);
  }
  const done = renderToStaticMarkup(
    createElement(BeatPrompter, {
      beats: four,
      running: false,
      recording: false,
      count: 0,
      onEnd: () => {},
    }),
  );
  assert.doesNotMatch(done, /Starting in/);
});

/** The teleprompter of four beats, running or not, paused under way or not, and with a tap on its text or not. */
const tapAt = (running: boolean, stilled: boolean, tap: boolean) =>
  renderToStaticMarkup(
    createElement(BeatPrompter, {
      beats: four,
      running,
      recording: false,
      count: null,
      stilled,
      ...(tap ? { onTap: () => {} } : {}),
      onEnd: () => {},
    }),
  );

test('the text is a button that pauses while it runs and plays once paused, with a word under it while it runs', () => {
  const running = tapAt(true, false, true);
  assert.match(running, /aria-label="Tap the text to pause"/);
  assert.match(running, />Tap the text to pause<\/p>/);
  assert.doesNotMatch(running, /Paused\. Tap to play\./);
  const stilled = tapAt(false, true, true);
  assert.match(stilled, /aria-label="Tap the text to play"/);
  assert.match(stilled, /Paused\. Tap to play\./);
  assert.doesNotMatch(stilled, />Tap the text to pause<\/p>/);
  // Not yet started, it neither says it is paused nor shows the word under it.
  const ready = tapAt(false, false, true);
  assert.doesNotMatch(ready, /Paused\. Tap to play\.|>Tap the text to pause</);
  // With nothing to tell, the text is no button.
  assert.doesNotMatch(tapAt(true, false, false), /Tap the text/);
});
