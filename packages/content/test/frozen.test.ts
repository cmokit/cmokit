// What migrations 6 and 7 call (ADR-0030): each reading of an old record, case by case, with what it
// reads derived from the record given.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { briefFromMarkdown6, fillSheet6, fromWritten7 } from '../src/frozen.ts';

const EMPTY_BRIEF = {
  emotion: null,
  structure: null,
  seconds: null,
  promote: null,
  ai: null,
  flags: [],
};

test("a brief's title is its first heading, trimmed, and without one it is the piece's", () => {
  const titled = briefFromMarkdown6('p1', 'Intro # not a title\n#   Wheel night   \nThe rest.');
  assert.deepEqual(titled.brief, {
    title: 'Wheel night',
    ...EMPTY_BRIEF,
    notes: 'Intro # not a title\nThe rest.',
  });
  assert.equal(briefFromMarkdown6('p2', '#nospace\nWords.').brief.title, 'Piece p2');
  assert.equal(briefFromMarkdown6('p2', '#nospace\nWords.').brief.notes, '#nospace\nWords.');
  assert.deepEqual(briefFromMarkdown6('p3', '# Only a title\n\n\n').brief.notes, null);
  assert.equal(
    briefFromMarkdown6('p4', 'One.\n\n\n\nTwo.').brief.notes,
    'One.\n\nTwo.',
    'runs of blank lines close up to one',
  );
});

test('a beat sheet is read from the table that has a beat column, and taken out of the notes', () => {
  const { brief, sheet } = briefFromMarkdown6(
    'p1',
    [
      '# Wheel night',
      '| a quote, not a table',
      'Shoot in the evening.',
      '  | Time | Beat | Shot | On-screen text | Spoken line |',
      '  |:---|---|---|---|---|',
      '  | 0.5 to 2.25 | Beat 1 | Wide of the wheel | Spin it | Here we go |',
      '| 3-5 | 2 | (none) | (b) and more | Next |',
      '| 5–8 | 12 | Close | a (c) | |',
      '| 10 - 12 | 0 | Skipped | x | y |',
      '| 9 to 9 | 2 | Duplicate | x | y |',
      '| 7 to 3 | 3 | Backwards |',
      '| | Four |',
      'Do 3 takes | each one.',
    ].join('\n'),
  );
  assert.deepEqual(sheet, [
    {
      beat: 1,
      seconds: { from: 0.5, to: 2.25 },
      text: 'Spin it',
      line: 'Here we go',
      need: 'Wide of the wheel',
    },
    { beat: 2, seconds: { from: 3, to: 5 }, text: '(b) and more', line: 'Next', need: null },
    { beat: 12, seconds: { from: 5, to: 8 }, text: 'a (c)', line: null, need: 'Close' },
    { beat: 3, seconds: null, text: null, line: null, need: 'Backwards' },
  ]);
  assert.equal(
    brief.notes,
    '| a quote, not a table\nShoot in the evening.\nDo 3 takes | each one.',
    'the table is gone and every other line stays',
  );
});

test('a beat sheet is read from rows without their closing pipes, and its columns by any of their names', () => {
  const read = (header: string, row: string) =>
    briefFromMarkdown6('p1', `# T\n| ${header}\n|---|---|---|---|---\n| ${row}`).sheet;
  assert.deepEqual(
    read('Slide | Seconds | Need | Text | Voice', '1 | 2-4 | A need | A text | A voice'),
    [{ beat: 1, seconds: { from: 2, to: 4 }, text: 'A text', line: 'A voice', need: 'A need' }],
  );
  assert.deepEqual(read('Second | Frame | Shot | On-screen | Line', '0-1 | 2 | S | T | L'), [
    { beat: 2, seconds: { from: 0, to: 1 }, text: 'T', line: 'L', need: 'S' },
  ]);
  assert.deepEqual(
    read('Spoken | Text | Beat | Shot | Time', 'Words | On it | 1'),
    [{ beat: 1, seconds: null, text: 'On it', line: 'Words', need: null }],
    'a row short of the header has nothing in its missing cells',
  );
});

test('a table with no beat column, or no beat it can read, stays in the notes', () => {
  const table = '| Shot | Text |\n|---|---|\n| Wide | Spin |';
  assert.deepEqual(briefFromMarkdown6('p1', `# T\n${table}`), {
    brief: { title: 'T', ...EMPTY_BRIEF, notes: table },
    sheet: [],
  });
  const unread = '| Beat | Text |\n|---|---|\n| intro | Spin |';
  assert.deepEqual(briefFromMarkdown6('p1', `# T\n${unread}`).brief.notes, unread);
  const pipes = '| a | b |\n| - | c |';
  assert.deepEqual(
    briefFromMarkdown6('p1', `# T\n${pipes}`).sheet,
    [],
    'a line of single dashes is no separator',
  );
});

test('an old beat sheet fills only what each beat lacks, adds the beats it names that the piece lacks, and sorts them', () => {
  const beat = (n: number, more: object = {}) => ({
    beat: n,
    seconds: null,
    need: null,
    text: null,
    line: null,
    options: [`media ${n}`],
    ...more,
  });
  const merged = fillSheet6(
    [beat(3, { line: 'kept line', shot: 'kept shot' }), beat(1), beat(2, { text: 'kept text' })],
    [
      { beat: 4, seconds: null, need: 'new', text: 'new text', line: null },
      {
        beat: 3,
        seconds: { from: 1, to: 2 },
        need: 'need 3',
        text: 'text 3',
        line: 'sheet line',
        shot: 'sheet shot',
      },
      {
        beat: 2,
        seconds: null,
        need: 'need 2',
        text: 'sheet text',
        line: null,
        shot: 'from sheet',
      },
    ],
    (line) => ({ ...line, options: ['fresh'] }),
  );
  assert.deepEqual(merged, [
    beat(1),
    beat(2, { text: 'kept text', need: 'need 2', shot: 'from sheet' }),
    beat(3, {
      seconds: { from: 1, to: 2 },
      need: 'need 3',
      text: 'text 3',
      line: 'kept line',
      shot: 'kept shot',
    }),
    { beat: 4, seconds: null, need: 'new', text: 'new text', line: null, options: ['fresh'] },
  ]);
  assert.ok(!('shot' in merged[0]!), 'a beat with no shot gains none');
});

test("an old design's words are read into its metric, win bar and tiebreakers", () => {
  const read = (metric: string, vehicle = 'trial_reels', goal: { result: string } | null = null) =>
    fromWritten7({ metric, win_bar: '', tiebreakers: [] }, vehicle, goal).metric;
  assert.deepEqual(read('joins per $', 'trial_reels', { result: 'joins' }), {
    count: 'goal',
    per: 'dollar',
  });
  assert.deepEqual(read('waitlist joins per dollar', 'organic', { result: 'waitlist_joins' }), {
    count: 'goal',
    per: 'dollar',
  });
  assert.deepEqual(read('sends per reach', 'paid'), { count: 'shares', per: 'reach' });
  assert.deepEqual(read('sends', 'paid'), { count: 'shares', per: 'dollar' });
  assert.deepEqual(read('skip rate'), { count: 'hook_rate', per: 'piece' });
  assert.deepEqual(read('Hook rate per dollar'), { count: 'hook_rate', per: 'piece' });
  assert.deepEqual(read('completion'), { count: 'completion_rate', per: 'piece' });
  assert.deepEqual(read('link taps'), { count: 'link_clicks', per: 'reach' });
  assert.deepEqual(read('Link clicks'), { count: 'link_clicks', per: 'reach' });
  for (const name of ['saves', 'likes', 'comments', 'follows'])
    assert.deepEqual(read(`${name} per reach`), { count: name, per: 'reach' });
  assert.deepEqual(read('something new'), { count: 'shares', per: 'reach' });
  assert.deepEqual(read('something new', 'paid', { result: 'joins' }), {
    count: 'goal',
    per: 'dollar',
  });
});

test("an old design's win bar and tiebreakers are read, with the defaults where the words say nothing", () => {
  const read = (win_bar: string, tiebreakers: string[] = []) =>
    fromWritten7({ metric: 'sends', win_bar, tiebreakers }, 'organic', null);
  assert.deepEqual(read('at least 12 and 2.25 times').win_bar, { at_least: 12, times: 2.25 });
  assert.deepEqual(read('At least 4, 3x the next').win_bar, { at_least: 4, times: 3 });
  assert.deepEqual(read('clearly better').win_bar, { at_least: 3, times: 1.5 });
  assert.deepEqual(read('', ['saves', 'nothing we know', 'hook rate']).tiebreakers, [
    { count: 'saves', per: 'reach' },
    { count: 'hook_rate', per: 'piece' },
  ]);
});
