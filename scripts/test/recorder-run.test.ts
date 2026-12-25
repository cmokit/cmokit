// The recorder's run (ADR-0058): which beats of a piece ask for a clip and what keeps one from playing,
// then playing, cutting and keeping each clip, with the network, the browser run and ffmpeg stood in
// for. The piece is a real one, saved on a brand of the content server's tests, so the beats it reads
// are the ones a brand keeps.

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { readyCustomer } from '../../packages/content/test/fixtures.ts';
import {
  askFrom,
  askProblem,
  beatsFrom,
  chosen,
  clipRequests,
  here,
  isCut,
  recordPiece,
  stockLinks,
  type Ask,
  type Outside,
} from '../../e2e/recorder/run.ts';

const APP = 'https://app.example';
const SERVER = 'https://mcp.example';
const STOCK = 'https://cdn.example/wheel.mp4';
const EXAMPLE = {
  boosts: [
    {
      status: 'proposed',
      budget: 10,
      days: 7,
      caption: null,
      results: null,
      change: null,
      ring: true,
    },
  ],
};
const CHAT = { title: null, asked: 'What should I post?', answer: 'Wheel night.', tap: null };

/** The address a fetch was asked for. */
const urlOf = (input: string | URL | Request) =>
  input instanceof Request ? input.url : input.toString();

const option = (media: string, source = 'screen', state = 'option') => ({
  media,
  source,
  state,
  ...(state === 'option' ? {} : { why: 'Not this one' }),
});

/** A brand whose piece p1 has a beat for each case the recorder meets, and its copy for the stack. */
async function brand(beats: object[]) {
  const { customer } = await readyCustomer();
  await customer.pieceSave('ada', {
    signal: 'planned',
    week: '2026-W46',
    offer: 'supper',
    format: 'teaser',
    kind: 'reel',
    destination: 'https://supper.example/',
  });
  await customer.pieceSave('ada', { id: 'p1', signal: 'media', beats });
  const [piece] = await customer.piecesList();
  return { piece: piece!, copy: await customer.snapshot() };
}

const BEATS = [
  {
    beat: 1,
    need: 'the brief',
    options: [option('moment: brief p1'), option('film it', 'film')],
  },
  { beat: 2, need: 'a question', options: [option('moment: question')] },
  { beat: 3, need: 'the studio', options: [option('moment: stock'), option(STOCK, 'stock')] },
  { beat: 4, need: 'boosts', options: [option('moment: boosts p1')] },
  { beat: 5, need: 'old', options: [option('moment: status', 'screen', 'dropped')] },
  { beat: 6, need: 'again', options: [option(`${APP}/media/acme/p1/6-status.mp4`)] },
  { beat: 7, need: 'another piece', options: [option(`${APP}/media/acme/p9/7-status.mp4`)] },
  { beat: 8, need: 'the plan', options: [option('moment: plan')] },
  { beat: 9, need: 'a chat', chat: CHAT, options: [option('moment: answer')] },
  { beat: 10, need: 'example boosts', example: EXAMPLE, options: [option('moment: boosts p1')] },
];

test('the recorder is run with a piece, a brand slug if any, and its token', () => {
  assert.equal(askProblem(undefined, undefined, 't'), 'Name the piece, as its id.');
  assert.equal(askProblem('P1!', undefined, 't'), 'Name the piece, as its id.');
  assert.equal(askProblem('p1', 'Acme', 't'), "Acme is not a brand's slug.");
  assert.equal(
    askProblem('p1', 'acme', undefined),
    'OPERATOR_TOKEN is needed to read the brand and keep its clips.',
  );
  assert.equal(askProblem('p1', '', 't'), undefined);
  assert.equal(askProblem('p1', 'acme', 't'), undefined);
});

test("each beat's screen option asks for a moment, or says what keeps it from playing", async () => {
  const saved = await brand(BEATS);
  // A beat's seconds come from the brief's beat sheet; beat 1 runs three seconds.
  const piece = {
    ...saved.piece,
    beats: saved.piece.beats.map((b) => (b.beat === 1 ? { ...b, seconds: { from: 0, to: 3 } } : b)),
  };
  const { asked, problems } = clipRequests(piece, 'p1', APP);
  assert.deepEqual(
    asked.map((r) => [r.beat, r.moment, r.file]),
    [
      [1, 'brief p1', '1-brief_p1'],
      [3, 'stock', '3-stock'],
      [6, 'status', '6-status'],
      [8, 'plan', '8-plan'],
      [9, 'answer', '9-answer'],
      [10, 'boosts p1', '10-boosts_p1'],
    ],
  );
  assert.deepEqual(asked.find((r) => r.beat === 10)?.example, EXAMPLE);
  assert.equal(asked.find((r) => r.beat === 1)?.seconds, 3);
  assert.equal(asked.find((r) => r.moment === 'plan')?.week, piece.week);
  assert.deepEqual(asked.find((r) => r.moment === 'answer')?.chat, CHAT);
  assert.deepEqual(
    asked.filter(isCut).map((r) => r.beat),
    [3],
  );
  assert.deepEqual(problems, [
    "Beat 2: question replays the beat's chat, and the beat keeps none.",
    "Beat 4: boosts shows the beat's example, and the beat keeps none.",
  ]);
  assert.deepEqual(
    stockLinks([
      {
        media: `${STOCK}?t=1 is the one`,
        source: 'stock',
        watched: false,
        state: 'option',
        why: null,
      },
      { media: STOCK, source: 'stock', watched: false, state: 'dropped', why: null },
      {
        media: 'https://cdn.example/still.jpg',
        source: 'stock',
        watched: false,
        state: 'option',
        why: null,
      },
    ]),
    [`${STOCK}?t=1`],
  );
});

test('a beat whose stock moment has no stock video, or names an unknown moment, is a problem', async () => {
  const { piece } = await brand([
    { beat: 1, need: 'stock', options: [option('moment: stock')] },
    { beat: 2, need: 'brief', options: [option('moment: brief')] },
  ]);
  assert.deepEqual(clipRequests(piece, 'p1', APP).problems, [
    "Beat 1: stock cuts the beat's stock clips, and it has no stock option that links to a video file.",
    'Beat 2: brief needs the piece it shows, as brief <piece>.',
  ]);
});

const ASK: Ask = {
  piece: 'p1',
  brand: 'acme',
  token: 'secret',
  by: 'a test',
  server: SERVER,
  app: APP,
};

interface Stand {
  /** Moments whose played clip does not fill the frame. */
  partial?: string[];
  /** Moments the server refuses to keep. */
  refused?: string[];
  stock?: 'unreachable' | 'refused' | 'unreadable' | 'unjoinable';
  browser?: number;
  played?: boolean;
}

/** The world outside the recorder, which records what it was asked. */
function outside(copy: unknown, work: string, stand: Stand = {}) {
  const said: string[] = [];
  const ran: { command: string; args: string[]; env?: NodeJS.ProcessEnv }[] = [];
  const kept: string[] = [];
  const fake: Outside = {
    work,
    env: { OPERATOR_TOKEN: 'secret', PATH: '/bin' },
    say: (line) => void said.push(line),
    fills: (clip) => !(stand.partial ?? []).some((m) => clip.includes(`-${m}`)),
    fetch: async (input, init) => {
      const url = new URL(urlOf(input));
      if (url.href.startsWith(STOCK)) {
        if (stand.stock === 'unreachable') throw new Error('offline');
        return new Response('video', { status: stand.stock === 'refused' ? 403 : 200 });
      }
      assert.equal(new Headers(init?.headers).get('authorization'), 'Bearer secret');
      if (url.pathname === '/operator/snapshot') return Response.json(copy);
      if (url.pathname === '/operator/media')
        return new Response('clip', {
          status: url.searchParams.get('path')?.includes('6-') ? 200 : 404,
        });
      const moment = url.searchParams.get('moment') ?? '';
      kept.push(moment);
      return (stand.refused ?? []).includes(moment)
        ? Response.json({ error: 'too large' }, { status: 413 })
        : Response.json({ link: `${APP}/media/acme/p1/x.mp4`, bytes: 2048 });
    },
    run: (command, args, env) => {
      ran.push({ command, args, ...(env ? { env } : {}) });
      if (command === 'npx' && stand.played !== false) {
        const dir = join(work, 'clips');
        mkdirSync(dir, { recursive: true });
        const moments: { file: string }[] = JSON.parse(env?.RECORD_MOMENTS ?? '[]');
        for (const { file } of moments)
          writeFileSync(join(dir, `reel-${file}-01-step.mp4`), 'clip');
      }
      if (command === 'ffmpeg') {
        const joining = args.includes('concat');
        if (stand.stock === (joining ? 'unjoinable' : 'unreadable')) return 1;
        writeFileSync(args.at(-1) ?? '', 'part');
      }
      return command === 'npx' ? (stand.browser ?? 0) : 0;
    },
  };
  return { fake, said, ran, kept };
}

/** A brand whose every beat's moment can play. */
const PLAYABLE = BEATS.filter((b) => ![2, 4].includes(b.beat));

test('every moment is played or cut, then kept, and the stack never sees the token', async () => {
  const { copy, piece } = await brand(PLAYABLE);
  const work = mkdtempSync(join(tmpdir(), 'recorder-'));
  try {
    const { fake, said, ran, kept } = outside(copy, work);
    assert.equal(await recordPiece(ASK, fake), true);
    const browser = ran.find((r) => r.command === 'npx');
    assert.equal(browser?.env?.OPERATOR_TOKEN, undefined);
    const played: { moment: string }[] = JSON.parse(browser?.env?.RECORD_MOMENTS ?? '[]');
    assert.deepEqual(
      played.map((r) => r.moment),
      clipRequests(piece, 'p1', APP)
        .asked.filter((r) => !isCut(r))
        .map((r) => r.moment),
    );
    // The clip a beat links to is downloaded for the stack; the one it can't read is left out.
    assert.deepEqual(Object.keys(JSON.parse(readFileSync(join(work, 'media.json'), 'utf8'))), [
      `${APP}/media/acme/p1/6-status.mp4`,
    ]);
    assert.deepEqual(
      kept.toSorted(),
      clipRequests(piece, 'p1', APP)
        .asked.map((r) => r.moment)
        .toSorted(),
    );
    assert.deepEqual(said, [
      '### Clips for piece p1',
      ...clipRequests(piece, 'p1', APP).asked.map(
        (r) => `- Beat ${r.beat}, ${r.moment}: kept, 2 KB.`,
      ),
    ]);
    assert.ok(existsSync(join(work, 'stock-3', 'stock.mp4')));
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

test('a run that names beats plays and keeps only theirs, and says the rest keep their clips', async () => {
  const { copy } = await brand(PLAYABLE);
  const work = mkdtempSync(join(tmpdir(), 'recorder-'));
  try {
    const { fake, said, ran, kept } = outside(copy, work);
    assert.equal(await recordPiece({ ...ASK, beats: [1, 6] }, fake), true);
    const browser = ran.find((r) => r.command === 'npx');
    const played: { beat: number }[] = JSON.parse(browser?.env?.RECORD_MOMENTS ?? '[]');
    assert.deepEqual(
      played.map((r) => r.beat),
      [1, 6],
    );
    assert.deepEqual(kept.toSorted(), ['brief p1', 'status']);
    assert.deepEqual(said.slice(0, 2), [
      '### Clips for piece p1',
      '- Only beats 1, 6; every other beat keeps its clip.',
    ]);
    assert.ok(!existsSync(join(work, 'stock-3')));
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
  const one = mkdtempSync(join(tmpdir(), 'recorder-'));
  try {
    const { fake, said } = outside(copy, one);
    assert.equal(await recordPiece({ ...ASK, beats: [1] }, fake), true);
    assert.equal(said[1], '- Only beat 1; every other beat keeps its clip.');
  } finally {
    rmSync(one, { recursive: true, force: true });
  }
});

test('a beat whose clip did not play, fill the frame, get cut or get kept fails the run, naming it', async () => {
  const { copy } = await brand(BEATS);
  const cases: [Stand, string][] = [
    [{ played: false, browser: 1 }, "- Beat 1, brief p1: not recorded; the run's log says why."],
    [{ partial: ['plan'] }, '- Beat 8, plan: not kept: it does not fill the 1080 by 1920 frame.'],
    [{ refused: ['answer'] }, '- Beat 9, answer: not kept: too large.'],
    [
      { stock: 'unreachable' },
      '- Beat 3, stock: not cut: cdn.example could not be reached: offline.',
    ],
    [{ stock: 'refused' }, '- Beat 3, stock: not cut: cdn.example refused the download (403).'],
    [
      { stock: 'unreadable' },
      '- Beat 3, stock: not cut: ffmpeg could not read the video from cdn.example.',
    ],
    [{ stock: 'unjoinable' }, '- Beat 3, stock: not cut: ffmpeg could not join the parts.'],
  ];
  for (const [stand, line] of cases) {
    const work = mkdtempSync(join(tmpdir(), 'recorder-'));
    try {
      const { fake, said } = outside(copy, work, stand);
      assert.equal(await recordPiece(ASK, fake), false, line);
      assert.ok(said.includes(line), `${line}\n${said.join('\n')}`);
      assert.ok(
        said.includes("- Beat 2: question replays the beat's chat, and the beat keeps none."),
      );
    } finally {
      rmSync(work, { recursive: true, force: true });
    }
  }
});

test('a piece with no moment to record says so; a missing copy or piece stops the run', async () => {
  const work = mkdtempSync(join(tmpdir(), 'recorder-'));
  try {
    const none = await brand([{ beat: 1, need: 'film', options: [option('film it', 'film')] }]);
    const quiet = outside(none.copy, work);
    assert.equal(await recordPiece({ ...ASK, brand: undefined }, quiet.fake), true);
    assert.deepEqual(quiet.said, [
      '### Clips for piece p1',
      '- No beat has a screen option that asks for a moment.',
    ]);
    const blocked = await brand([
      { beat: 2, need: 'question', options: [option('moment: question')] },
    ]);
    const stuck = outside(blocked.copy, work);
    assert.equal(await recordPiece(ASK, stuck.fake), false);
    assert.equal(stuck.said.at(-1), '');
    await assert.rejects(
      recordPiece({ ...ASK, piece: 'p9' }, quiet.fake),
      /The brand has no piece p9\./,
    );
    const down = outside(none.copy, work);
    down.fake.fetch = async () => new Response('down for maintenance', { status: 503 });
    await assert.rejects(
      recordPiece(ASK, down.fake),
      /The server answered 503 for the copy: down for maintenance/,
    );
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

/** Runs a program without blocking this process, so a server in it can answer the program. */
async function run(command: string, args: string[], env: NodeJS.ProcessEnv) {
  const child = spawn(command, args, { env });
  let stdout = '';
  let stderr = '';
  child.stdout.on('data', (chunk: Buffer) => (stdout += chunk.toString()));
  child.stderr.on('data', (chunk: Buffer) => (stderr += chunk.toString()));
  const status = await new Promise<number | null>((resolve) => child.on('close', resolve));
  return { status, stdout, stderr };
}

test('a run names the beats to record as numbers, in any order, or none for every beat', () => {
  assert.equal(beatsFrom(undefined), undefined);
  assert.equal(beatsFrom(' '), undefined);
  assert.deepEqual(beatsFrom('1'), [1]);
  assert.deepEqual(beatsFrom('3, 1 3'), [1, 3]);
  assert.deepEqual(beatsFrom('999'), [999]);
  for (const text of ['0', '1000', 'one', '1.5', '-2', '2a'])
    assert.deepEqual(
      beatsFrom(text),
      { problem: `${text} is not a list of beat numbers, such as 1 or 1, 3.` },
      text,
    );
  assert.equal(
    askFrom(['p1'], { OPERATOR_TOKEN: 't', RECORD_BEATS: 'first' }),
    'first is not a list of beat numbers, such as 1 or 1, 3.',
  );
  assert.deepEqual(askFrom(['p1'], { OPERATOR_TOKEN: 't', RECORD_BEATS: '1' }), {
    piece: 'p1',
    brand: undefined,
    token: 't',
    by: 'a local run',
    server: 'https://mcp.cmokit.ai',
    app: 'https://app.cmokit.ai',
    beats: [1],
  });
});

test('naming beats keeps only their clips and problems, and says which named beat asks for none', async () => {
  const { piece } = await brand(BEATS);
  const all = clipRequests(piece, 'p1', APP);
  assert.equal(chosen(all, undefined), all);
  // Beat 6 holds a clip of this piece and would be recorded again; naming 1 and 2 leaves it alone.
  const some = chosen(all, [1, 2, 5, 7]);
  assert.deepEqual(
    some.asked.map((r) => r.beat),
    [1],
  );
  assert.deepEqual(some.problems, [
    "Beat 2: question replays the beat's chat, and the beat keeps none.",
    'Beat 5: it has no screen option that asks for a moment or holds a clip of this piece.',
    'Beat 7: it has no screen option that asks for a moment or holds a clip of this piece.',
  ]);
  assert.ok(all.asked.some((r) => r.beat === 6));
});

test('the arguments and environment name the piece, brand, servers and who runs it', () => {
  assert.equal(askFrom([], {}), 'Name the piece, as its id.');
  assert.deepEqual(askFrom(['p1'], { OPERATOR_TOKEN: 't' }), {
    piece: 'p1',
    brand: undefined,
    token: 't',
    by: 'a local run',
    server: 'https://mcp.cmokit.ai',
    app: 'https://app.cmokit.ai',
  });
  const env = {
    OPERATOR_TOKEN: 't',
    RECORDER: 'run 7',
    RECORD_SERVER: SERVER,
    RECORD_APP: APP,
  };
  assert.deepEqual(askFrom(['p1', 'acme'], env), { ...ASK, token: 't', by: 'run 7' });
});

test('the summary names the piece by its id, never by its title, and a kept clip with no size or a refusal with no reason still says what happened', async () => {
  const { copy } = await brand([{ beat: 1, need: 'brief', options: [option('moment: brief p1')] }]);
  const [row] = copy.tables.pieces ?? [];
  const titled = {
    ...copy,
    tables: {
      ...copy.tables,
      pieces: [
        {
          ...row,
          record: JSON.stringify({
            ...JSON.parse(String(row?.record)),
            brief: { title: 'Wheel night' },
          }),
        },
      ],
    },
  };
  const work = mkdtempSync(join(tmpdir(), 'recorder-'));
  try {
    const sizeless = outside(titled, work);
    const fetched = sizeless.fake.fetch;
    sizeless.fake.fetch = async (input, init) =>
      urlOf(input).includes('/operator/clip') ? Response.json({ link: 'x' }) : fetched(input, init);
    assert.equal(await recordPiece({ ...ASK, brand: '' }, sizeless.fake), true);
    assert.deepEqual(sizeless.said, ['### Clips for piece p1', '- Beat 1, brief p1: kept, 0 KB.']);
    const silent = outside(copy, work);
    const before = silent.fake.fetch;
    silent.fake.fetch = async (input, init) =>
      urlOf(input).includes('/operator/clip')
        ? new Response('', { status: 500 })
        : before(input, init);
    assert.equal(await recordPiece(ASK, silent.fake), false);
    assert.equal(silent.said.at(-1), '- Beat 1, brief p1: not kept: 500.');
    const thrown = outside((await brand(PLAYABLE)).copy, work);
    const real = thrown.fake.fetch;
    thrown.fake.fetch = async (input, init) => {
      if (urlOf(input).startsWith(STOCK)) throw 'no route';
      return real(input, init);
    };
    assert.equal(await recordPiece(ASK, thrown.fake), false);
    assert.ok(
      thrown.said.includes('- Beat 3, stock: not cut: cdn.example could not be reached: no route.'),
    );
    const empty = outside({ tables: {}, connected: [] }, work);
    await assert.rejects(recordPiece(ASK, empty.fake), /The brand has no piece p1\./);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

test('run as the program against a server, it records the piece and exits by how that went', async () => {
  const { copy } = await brand([{ beat: 1, need: 'film', options: [option('film it', 'film')] }]);
  const server = createServer((_, response) => {
    response.setHeader('content-type', 'application/json');
    response.end(JSON.stringify(copy));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  const dir = mkdtempSync(join(tmpdir(), 'recorder-program-'));
  try {
    const script = join(import.meta.dirname, '..', '..', 'e2e', 'recorder', 'run.ts');
    const env = {
      PATH: process.env.PATH,
      OPERATOR_TOKEN: 'secret',
      RECORD_SERVER: `http://127.0.0.1:${port}`,
      RUNNER_TEMP: dir,
    };
    const done = await run(process.execPath, [script, 'p1', 'acme'], env);
    assert.equal(done.status, 0, done.stderr);
    assert.equal(
      done.stdout,
      '### Clips for piece p1\n- No beat has a screen option that asks for a moment.\n',
    );
  } finally {
    server.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('on this machine the run writes its summary, runs commands, and fetches; run bare, it asks for a piece', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'recorder-here-'));
  try {
    const summary = join(dir, 'summary.md');
    const machine = here({ GITHUB_STEP_SUMMARY: summary, RUNNER_TEMP: dir });
    machine.say('### Clips');
    assert.equal(readFileSync(summary, 'utf8'), '### Clips\n');
    assert.ok(machine.work.startsWith(join(dir, 'recorder-')));
    assert.equal(machine.run(process.execPath, ['-e', 'process.exit(3)']), 3);
    assert.equal(machine.run(process.execPath, ['-e', 'process.exit(0)'], { PATH: '' }), 0);
    assert.equal(await (await machine.fetch('data:,clip')).text(), 'clip');
    assert.equal(machine.fills(join(dir, 'none.mp4')), false);
    here({}).say('no summary file');
    const script = join(import.meta.dirname, '..', '..', 'e2e', 'recorder', 'run.ts');
    const bare = await run(process.execPath, [script], { PATH: process.env.PATH });
    assert.notEqual(bare.status, 0);
    assert.match(bare.stderr, /Name the piece, as its id\./);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
