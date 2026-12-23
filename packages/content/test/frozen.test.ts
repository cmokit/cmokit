// What migrations 6 and 7 call (ADR-0030): each reading of an old record, case by case, with what it
// reads derived from the record given.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { briefFromMarkdown6, fillSheet6, fromWritten7, waitlistColumns2 } from '../src/frozen.ts';

const sheetOf = (header: string, row: string) =>
  briefFromMarkdown6('p1', `# T\n| ${header}\n|---|---|---|---|---\n| ${row}`).sheet;

const metricOf = (
  metric: string,
  vehicle = 'trial_reels',
  goal: { result: string } | null = null,
) => fromWritten7({ metric, win_bar: '', tiebreakers: [] }, vehicle, goal).metric;

const designOf = (win_bar: string, tiebreakers: string[] = []) =>
  fromWritten7({ metric: 'sends', win_bar, tiebreakers }, 'organic', null);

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
      'Evening | 9 people',
      '  | Time | Beat | Shot | On-screen text | Spoken line |',
      '  |:---|---|---|---|---|',
      '  | 0.5 to 2.25 | Beat 1 | Wide of the wheel | Spin it | Here we go |',
      '| 3-5 | 2 | (none) | (b) and more | Next |',
      '| 5–8 | 12 | Close | a (c) | |',
      '| 10 - 12 | 0 | Skipped | x | y |',
      '| 9 to 9 | 2 | Duplicate | x | y |',
      '| 7 to 3 | 3 | Backwards |',
      '| 4 to 4 | 5 | Still |',
      '| 1.25 to 10 | 6 | Long |',
      '| 10 to 12 | 7 | Late |',
      '| | Four |',
      '| 1.5 to 2 |',
      'Do 3 takes | each one.',
      'Then | 8 more takes',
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
    { beat: 5, seconds: null, text: null, line: null, need: 'Still' },
    { beat: 6, seconds: { from: 1.25, to: 10 }, text: null, line: null, need: 'Long' },
    { beat: 7, seconds: { from: 10, to: 12 }, text: null, line: null, need: 'Late' },
  ]);
  assert.equal(
    brief.notes,
    '| a quote, not a table\nShoot in the evening.\nEvening | 9 people\nDo 3 takes | each one.\nThen | 8 more takes',
    'the table is gone and every other line stays',
  );
});

test('a beat sheet is read from rows without their closing pipes, and its columns by any of their names', () => {
  assert.deepEqual(
    sheetOf('Slide | Seconds | Need | Text | Voice', '1 | 2-4 | A need | A text | A voice'),
    [{ beat: 1, seconds: { from: 2, to: 4 }, text: 'A text', line: 'A voice', need: 'A need' }],
  );
  assert.deepEqual(sheetOf('Second | Frame | Shot | On-screen | Line', '0-1 | 2 | S | T | L'), [
    { beat: 2, seconds: { from: 0, to: 1 }, text: 'T', line: 'L', need: 'S' },
  ]);
  assert.deepEqual(
    sheetOf('Spoken | Text | Beat | Shot | Time', 'Words | On it | 1'),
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
  type Beat = Parameters<typeof fillSheet6>[0][number];
  const beat = (n: number, more: Partial<Beat> = {}): Beat => ({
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
  assert.deepEqual(metricOf('joins per $', 'trial_reels', { result: 'joins' }), {
    count: 'goal',
    per: 'dollar',
  });
  assert.deepEqual(metricOf('Waitlist Joins per dollar', 'organic', { result: 'waitlist_joins' }), {
    count: 'goal',
    per: 'dollar',
  });
  assert.deepEqual(metricOf('sends per reach', 'paid'), { count: 'shares', per: 'reach' });
  assert.deepEqual(metricOf('sends', 'paid'), { count: 'shares', per: 'dollar' });
  assert.deepEqual(metricOf('skip rate'), { count: 'hook_rate', per: 'piece' });
  assert.deepEqual(metricOf('Hook rate per dollar'), { count: 'hook_rate', per: 'piece' });
  assert.deepEqual(metricOf('completion'), { count: 'completion_rate', per: 'piece' });
  assert.deepEqual(metricOf('link taps'), { count: 'link_clicks', per: 'reach' });
  assert.deepEqual(metricOf('Link clicks'), { count: 'link_clicks', per: 'reach' });
  for (const name of ['saves', 'likes', 'comments', 'follows'])
    assert.deepEqual(metricOf(`${name.toUpperCase()} per reach`), { count: name, per: 'reach' });
  assert.deepEqual(metricOf('something new'), { count: 'shares', per: 'reach' });
  assert.deepEqual(metricOf('something new', 'paid', { result: 'joins' }), {
    count: 'goal',
    per: 'dollar',
  });
});

test("an old design's win bar and tiebreakers are read, with the defaults where the words say nothing", () => {
  assert.deepEqual(designOf('at least 12 and 2.25 times').win_bar, { at_least: 12, times: 2.25 });
  assert.deepEqual(designOf('At least 4, 3x the next').win_bar, { at_least: 4, times: 3 });
  assert.deepEqual(designOf('at least 3 and 12x').win_bar, { at_least: 3, times: 12 });
  assert.deepEqual(designOf('clearly better').win_bar, { at_least: 3, times: 1.5 });
  assert.deepEqual(designOf('', ['saves', 'nothing we know', 'hook rate']).tiebreakers, [
    { count: 'saves', per: 'reach' },
    { count: 'hook_rate', per: 'piece' },
  ]);
});

test('migration 2 adds the waitlist columns a store lacks, passes over those it has, and fails on any other error', () => {
  const db = new DatabaseSync(':memory:');
  const sql = { all: (query: string) => db.prepare(query).all() };
  db.exec('CREATE TABLE waitlist (email TEXT PRIMARY KEY)');
  db.exec('ALTER TABLE waitlist ADD COLUMN source TEXT');
  waitlistColumns2(sql);
  const columns = () =>
    db
      .prepare("SELECT name FROM pragma_table_info('waitlist')")
      .all()
      .map((row) => row.name);
  assert.deepEqual(columns(), [
    'email',
    'source',
    'instagram',
    'instagram_id',
    'engaged',
    'instagram_user',
    'declined_at',
    'page',
  ]);
  waitlistColumns2(sql);
  assert.equal(columns().length, 8, 'a second run adds nothing');

  // A store with no waitlist table at all is a real failure, which the migration does not hide.
  const empty = new DatabaseSync(':memory:');
  assert.throws(
    () => waitlistColumns2({ all: (query: string) => empty.prepare(query).all() }),
    /no such table: waitlist/,
  );
  // Nor does it hide a failure that is not an Error.
  assert.throws(
    () =>
      waitlistColumns2({
        all: () => {
          throw 'database is locked';
        },
      }),
    (thrown) => thrown === 'database is locked',
  );
});
