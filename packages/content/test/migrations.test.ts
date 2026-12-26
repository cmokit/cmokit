import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  Customer,
  MIGRATIONS,
  aesGcmVault,
  migrate,
  schemaVersion,
  type Migration,
} from '../src/index.ts';
import { KEY, T0, eventsStandIn, sqlite } from './fixtures.ts';

const deps = () => ({ vault: aesGcmVault(KEY), events: eventsStandIn().events, now: () => T0 });

test('a new store reaches the latest version and records each migration once', () => {
  const sql = sqlite();
  new Customer(sql, deps());
  assert.equal(schemaVersion(sql), MIGRATIONS.length);
  assert.deepEqual(
    sql.all('SELECT version, name, at FROM migrations ORDER BY version').map((r) => ({ ...r })),
    MIGRATIONS.map((m) => ({ version: m.version, name: m.name, at: T0 })),
  );
  new Customer(sql, deps());
  assert.equal(
    sql.all('SELECT COUNT(*) AS n FROM migrations')[0]!.n,
    MIGRATIONS.length,
    'a second start runs nothing',
  );
});

// The last schema version before the migrations made the visit counts' table, which its adapter made
// itself until then.
const BEFORE_VISITS = MIGRATIONS.findIndex((m) => m.name.includes('visit counts'));

test("a new store's visits table is made by its migrations, with no adapter", () => {
  assert.ok(BEFORE_VISITS > 0, 'a migration makes the visit counts table');
  const sql = sqlite();
  const tables = () =>
    sql.all("SELECT name FROM sqlite_master WHERE type = 'table'").map(({ name }) => String(name));
  migrate(sql, MIGRATIONS.slice(0, BEFORE_VISITS));
  assert.ok(!tables().includes('visits'));
  migrate(sql, MIGRATIONS);
  assert.ok(tables().includes('visits'));
});

test('a store whose visits table its adapter made keeps every count when the migrations take it over', () => {
  const sql = sqlite();
  migrate(sql, MIGRATIONS.slice(0, BEFORE_VISITS));
  sql.all(`CREATE TABLE visits (day TEXT NOT NULL, page TEXT NOT NULL, source TEXT NOT NULL,
    count INTEGER NOT NULL, PRIMARY KEY (day, page, source))`);
  sql.all("INSERT INTO visits VALUES ('2026-12-01', '/join', '{}', 5)");
  migrate(sql, MIGRATIONS);
  assert.equal(schemaVersion(sql), MIGRATIONS.length);
  assert.deepEqual(
    sql.all('SELECT day, page, source, count FROM visits').map((r) => ({ ...r })),
    [{ day: '2026-12-01', page: '/join', source: '{}', count: 5 }],
  );
});

test('a store made before migrations were recorded upgrades and keeps every record', () => {
  const sql = sqlite();
  // The waitlist as it was first made, before the columns migration 2 adds.
  sql.all(
    'CREATE TABLE waitlist (email TEXT PRIMARY KEY, shown TEXT NOT NULL, joined_at INTEGER NOT NULL, code TEXT NOT NULL UNIQUE, referred_by TEXT, activated_at INTEGER)',
  );
  sql.all(
    "INSERT INTO waitlist (email, shown, joined_at, code) VALUES ('ada@example.com', 'ada@example.com', 1, 'c1')",
  );
  // The waitlist's columns as they are now, so migration 2 meets a store that already has some of them.
  sql.all('ALTER TABLE waitlist ADD COLUMN instagram TEXT');
  new Customer(sql, deps());
  assert.equal(schemaVersion(sql), MIGRATIONS.length);
  const [row] = sql.all(
    "SELECT email, instagram, page FROM waitlist WHERE email = 'ada@example.com'",
  );
  assert.deepEqual({ ...row }, { email: 'ada@example.com', instagram: null, page: null });
});

test('pieces kept before beats were recorded gain an empty list of beats, and an experiment of null where they had none', () => {
  const sql = sqlite();
  migrate(sql, MIGRATIONS.slice(0, 3));
  const old = { id: 'p1', week: '2026-W46', offer: 'supper', status: 'approved', brief: 'b' };
  sql.all('INSERT INTO pieces (id, record) VALUES (?, ?)', 'p1', JSON.stringify(old));
  sql.all(
    'INSERT INTO pieces (id, record) VALUES (?, ?)',
    'p2',
    JSON.stringify({ ...old, id: 'p2', experiment: 'EXP-001' }),
  );
  migrate(sql, MIGRATIONS.slice(0, 5));
  const records = sql
    .all('SELECT record FROM pieces ORDER BY id')
    .map((r) => JSON.parse(r.record as string));
  assert.deepEqual(records[0], { ...old, experiment: null, beats: [], handoff: null, made: {} });
  assert.equal(records[1].experiment, 'EXP-001', 'an experiment already recorded is kept');
});

test('pieces kept before the make card gain no hand-off values, no steps made, and no on-screen text on their beats', () => {
  const sql = sqlite();
  migrate(sql, MIGRATIONS.slice(0, 4));
  const old = {
    id: 'p1',
    status: 'approved',
    experiment: null,
    beats: [{ beat: 1, need: 'a room', options: [] }],
  };
  sql.all('INSERT INTO pieces (id, record) VALUES (?, ?)', 'p1', JSON.stringify(old));
  migrate(sql, MIGRATIONS.slice(0, 5));
  const [record] = sql.all('SELECT record FROM pieces').map((r) => JSON.parse(r.record as string));
  assert.deepEqual(record, {
    ...old,
    beats: [{ beat: 1, need: 'a room', options: [], text: null }],
    handoff: null,
    made: {},
  });
});

test('a Markdown brief becomes fields, its beat sheet fills the beats, and an approval names who approved it', () => {
  const sql = sqlite();
  migrate(sql, MIGRATIONS.slice(0, 5));
  const markdown = [
    '# The quiet table',
    '',
    '**Emotion:** calm',
    '',
    '| Beat | Seconds | Shot | On-screen text | Spoken line |',
    '|---|---|---|---|---|',
    '| 1 (hook) | 0 to 2 | Close on coffee | Founders, breathe | (none) |',
    '| 2 | 2 to 6 | Wide on the table | | Sit with us |',
    '',
    'Post Thursday.',
  ].join('\n');
  const approved = {
    id: 'p1',
    status: 'approved',
    brief: markdown,
    approved: markdown,
    updated_at: '2026-11-10T00:00:00.000Z',
    beats: [{ beat: 1, need: 'the cup', options: ['m1'], text: null }],
    handoff: {
      hooks: [{ text: 'Founders, breathe', line: null }],
      caption: 'c',
      alt_text: [],
      story: null,
      comment_word: null,
      music: null,
    },
  };
  const drafted = {
    id: 'p2',
    status: 'drafted',
    brief: 'No title, no table',
    approved: null,
    updated_at: '2026-11-10T00:00:00.000Z',
    beats: [],
    handoff: null,
  };
  sql.all('INSERT INTO pieces (id, record) VALUES (?, ?)', 'p1', JSON.stringify(approved));
  sql.all('INSERT INTO pieces (id, record) VALUES (?, ?)', 'p2', JSON.stringify(drafted));
  sql.all(
    "INSERT INTO signals (piece, at, kind, person, data) VALUES ('p1', ?, 'approved', 'ada', '{}')",
    Date.parse('2026-11-11T09:00:00Z'),
  );
  migrate(sql, MIGRATIONS);
  const [one, two] = sql
    .all('SELECT record FROM pieces ORDER BY id')
    .map((r) => JSON.parse(r.record as string));
  assert.deepEqual(one.brief, {
    title: 'The quiet table',
    emotion: null,
    structure: null,
    seconds: null,
    promote: null,
    ai: null,
    flags: [],
    notes: '**Emotion:** calm\n\nPost Thursday.',
  });
  assert.deepEqual(one.approved, { by: 'ada', at: '2026-11-11T09:00:00.000Z' });
  assert.deepEqual(
    one.beats,
    [
      {
        beat: 1,
        need: 'the cup',
        options: ['m1'],
        text: 'Founders, breathe',
        seconds: { from: 0, to: 2 },
        line: null,
      },
      {
        beat: 2,
        need: 'Wide on the table',
        options: [],
        text: null,
        seconds: { from: 2, to: 6 },
        line: 'Sit with us',
      },
    ],
    'a beat keeps what it had, and the sheet fills only what it lacked',
  );
  assert.equal(one.handoff.hooks[0].frame, null);
  assert.deepEqual(two.brief, {
    title: 'Piece p2',
    emotion: null,
    structure: null,
    seconds: null,
    promote: null,
    ai: null,
    flags: [],
    notes: 'No title, no table',
  });
  assert.equal(two.approved, null);
  assert.equal(sql.all('SELECT COUNT(*) AS n FROM brand_proposals')[0]!.n, 0);
});

test('an experiment design written in words gains its metric, win bar and tiebreakers as fields, and keeps the words and read date', () => {
  const sql = sqlite();
  migrate(sql, MIGRATIONS.slice(0, 6));
  const design = {
    variable: 'the hook',
    held: 'the rest',
    metric: 'Waitlist joins per dollar, read from the boost',
    prediction: 'p',
    vehicle: 'paid',
    read_on: '2026-12-14',
    detects: 'd',
    win_bar: 'at least 3 joins and at least 1.5 times the joins per dollar of the next hook',
    tiebreakers: ['hook rate', 'completion rate', 'link taps per dollar', 'vibes'],
    certainty: 'directional',
  };
  const running = {
    id: 'EXP-002',
    status: 'running',
    goal: { result: 'joins' },
    design,
    history: [],
  };
  sql.all('INSERT INTO experiments (id, record) VALUES (?, ?)', 'EXP-002', JSON.stringify(running));
  sql.all(
    'INSERT INTO experiments (id, record) VALUES (?, ?)',
    'EXP-003',
    JSON.stringify({ id: 'EXP-003', status: 'proposed', goal: null, design: null, history: [] }),
  );
  migrate(sql, MIGRATIONS);
  const [two, three] = sql
    .all('SELECT record FROM experiments ORDER BY id')
    .map((r) => JSON.parse(r.record as string));
  assert.deepEqual(two.design.metric, { count: 'goal', per: 'dollar' });
  assert.deepEqual(two.design.win_bar, { at_least: 3, times: 1.5 });
  assert.deepEqual(
    two.design.tiebreakers,
    [
      { count: 'hook_rate', per: 'piece' },
      { count: 'completion_rate', per: 'piece' },
      { count: 'link_clicks', per: 'dollar' },
    ],
    "what can't be read is dropped",
  );
  assert.equal(two.design.read_on, undefined, 'CMOKit sets the read date now');
  assert.deepEqual(two.design.written, {
    metric: design.metric,
    win_bar: design.win_bar,
    tiebreakers: design.tiebreakers,
    read_on: '2026-12-14',
  });
  assert.equal(three.design, null, 'an undesigned experiment is left as it is');
});

test("a piece whose film step was done has every beat's clip got at that time, and the film step is gone", () => {
  const sql = sqlite();
  migrate(sql, MIGRATIONS.slice(0, 7));
  const beats = [
    { beat: 1, need: 'a', options: [] },
    { beat: 2, need: 'b', options: [] },
  ];
  const old = {
    id: 'p1',
    week: '2026-W46',
    offer: 'supper',
    status: 'approved',
    beats,
    made: { film: '2026-12-01T10:00:00.000Z', build: '2026-12-01T11:00:00.000Z' },
  };
  sql.all('INSERT INTO pieces (id, record) VALUES (?, ?)', 'p1', JSON.stringify(old));
  sql.all(
    'INSERT INTO pieces (id, record) VALUES (?, ?)',
    'p2',
    JSON.stringify({ ...old, id: 'p2', made: {} }),
  );
  migrate(sql, MIGRATIONS.slice(0, 8));
  const [one, two] = sql
    .all('SELECT record FROM pieces ORDER BY id')
    .map((r) => JSON.parse(r.record as string));
  assert.deepEqual(one.made, { build: '2026-12-01T11:00:00.000Z' });
  assert.deepEqual(one.captured, { 1: '2026-12-01T10:00:00.000Z', 2: '2026-12-01T10:00:00.000Z' });
  assert.deepEqual(two.captured, {}, 'nothing got where the film step was not done');
});

test('the find-the-track step is dropped, and a done add-the-track step stays done', () => {
  const sql = sqlite();
  migrate(sql, MIGRATIONS.slice(0, 8));
  const old = {
    id: 'p1',
    week: '2026-W46',
    offer: 'supper',
    status: 'approved',
    beats: [],
    captured: {},
    made: { track: '2026-12-01T10:00:00.000Z', music: '2026-12-01T11:00:00.000Z' },
  };
  sql.all('INSERT INTO pieces (id, record) VALUES (?, ?)', 'p1', JSON.stringify(old));
  migrate(sql, MIGRATIONS.slice(0, 9));
  const [piece] = sql.all('SELECT record FROM pieces').map((r) => JSON.parse(r.record as string));
  assert.deepEqual(piece.made, { music: '2026-12-01T11:00:00.000Z' });
});

test('pieces kept before the upload page have no voiceover', () => {
  const sql = sqlite();
  migrate(sql, MIGRATIONS.slice(0, 9));
  const old = {
    id: 'p1',
    week: '2026-W46',
    offer: 'supper',
    status: 'approved',
    kind: 'reel',
    beats: [],
    captured: {},
    made: {},
  };
  sql.all('INSERT INTO pieces (id, record) VALUES (?, ?)', 'p1', JSON.stringify(old));
  migrate(sql, MIGRATIONS.slice(0, 10));
  const [piece] = sql.all('SELECT record FROM pieces').map((r) => JSON.parse(r.record as string));
  assert.deepEqual(piece, { ...old, voice: null });
});

test("pieces kept before CMOKit rendered Reels follow the brand's default and have no render", () => {
  const sql = sqlite();
  migrate(sql, MIGRATIONS.slice(0, 10));
  const old = {
    id: 'p1',
    week: '2026-W46',
    offer: 'supper',
    status: 'approved',
    kind: 'reel',
    beats: [],
    captured: {},
    made: {},
    voice: null,
  };
  sql.all('INSERT INTO pieces (id, record) VALUES (?, ?)', 'p1', JSON.stringify(old));
  migrate(sql, MIGRATIONS.slice(0, 11));
  const [piece] = sql.all('SELECT record FROM pieces').map((r) => JSON.parse(r.record as string));
  assert.deepEqual(piece, { ...old, maker: null, render: null });
});

test('pieces kept before the upload page took questions for Claude have none waiting', () => {
  const sql = sqlite();
  migrate(sql, MIGRATIONS.slice(0, 11));
  const old = {
    id: 'p1',
    week: '2026-W46',
    offer: 'supper',
    status: 'approved',
    kind: 'reel',
    beats: [],
    captured: {},
    made: {},
    voice: null,
    maker: null,
    render: null,
  };
  sql.all('INSERT INTO pieces (id, record) VALUES (?, ?)', 'p1', JSON.stringify(old));
  migrate(sql, MIGRATIONS.slice(0, 12));
  const [piece] = sql.all('SELECT record FROM pieces').map((r) => JSON.parse(r.record as string));
  assert.deepEqual(piece, { ...old, left: null });
});

/** A beat with a spoken line, as kept before the voiceover was put together beat by beat. */
const lineBeat = (n: number) => ({ beat: n, line: `Line ${n}`, options: [] });
/** A voiceover as kept then: one file, who and when, the take's starts if any, and the script. */
const voiceWas = (starts?: number[]) => ({
  link: 'https://app.example/media/acme/p1/voice-aaaaaaaa.m4a',
  by: 'ada',
  at: '2026-12-01T10:00:00.000Z',
  ...(starts ? { starts } : {}),
  script: 'Line 1 Line 2 Line 3',
});

test('a voiceover kept before is one take: of every beat when it kept a start for each, else of the whole script', () => {
  const at = MIGRATIONS.findIndex((m) => m.name.includes('beat by beat'));
  assert.ok(at > 0, 'a migration puts the voiceover together beat by beat');
  const sql = sqlite();
  migrate(sql, MIGRATIONS.slice(0, at));
  const pieces = {
    marked: {
      id: 'p1',
      beats: [lineBeat(1), lineBeat(2), lineBeat(3)],
      voice: voiceWas([0, 4.5, 9]),
    },
    short: { id: 'p2', beats: [lineBeat(1), lineBeat(2), lineBeat(3)], voice: voiceWas([0, 4.5]) },
    plain: { id: 'p3', beats: [lineBeat(1)], voice: voiceWas() },
    none: { id: 'p4', beats: [], voice: null },
  };
  for (const piece of Object.values(pieces))
    sql.all('INSERT INTO pieces (id, record) VALUES (?, ?)', piece.id, JSON.stringify(piece));
  migrate(sql, MIGRATIONS.slice(0, at + 1));
  const after = Object.fromEntries(
    sql.all('SELECT id, record FROM pieces').map((r) => [r.id, JSON.parse(String(r.record))]),
  );
  const { marked, short, plain, none } = pieces;
  // Nothing is lost: each take keeps the file, who, when, the starts and the script as they were.
  assert.deepEqual(after.p1.voice, { takes: [{ ...marked.voice, beats: [1, 2, 3] }] });
  assert.deepEqual(after.p2.voice, { takes: [{ ...short.voice, beats: [] }] });
  assert.deepEqual(after.p3.voice, { takes: [{ ...plain.voice, beats: [] }] });
  assert.equal(after.p4.voice, none.voice);
  for (const id of ['p1', 'p2', 'p3', 'p4'])
    assert.deepEqual(
      { ...after[id], voice: undefined },
      {
        ...pieces[(['marked', 'short', 'plain', 'none'] as const)[Number(id[1]) - 1]!],
        voice: undefined,
      },
    );
});

test('a migration that fails is rolled back and the store stays at the last version that finished', () => {
  const sql = sqlite();
  const migrations: Migration[] = [
    { version: 1, name: 'one', up: (s) => void s.all('CREATE TABLE one (id TEXT)') },
    {
      version: 2,
      name: 'two',
      up: (s) => {
        s.all('CREATE TABLE two (id TEXT)');
        throw new Error('broken');
      },
    },
  ];
  assert.throws(() => migrate(sql, migrations), /broken/);
  assert.equal(schemaVersion(sql), 1);
  assert.equal(
    sql.all("SELECT name FROM sqlite_master WHERE name = 'two'").length,
    0,
    'nothing of the failed migration is kept',
  );
});

test('migrations must be numbered 1, 2, 3 in order', () => {
  assert.throws(
    () => migrate(sqlite(), [{ version: 2, name: 'skips one', up: () => {} }]),
    /numbered 1, 2, 3/,
  );
});

test('records newer than the code are refused, not run against', () => {
  const sql = sqlite();
  migrate(sql, [
    { version: 1, name: 'one', up: () => {} },
    { version: 2, name: 'two', up: () => {} },
  ]);
  assert.throws(
    () => migrate(sql, [{ version: 1, name: 'one', up: () => {} }]),
    /newer than this code/,
  );
});
