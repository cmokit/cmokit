// The recording run's own steps (ADR-0057, ADR-0058): what the reporter keeps of a passing test, how
// a kept run is cut, the gate on each clip's size and frame, the job summary, and the moments the
// recorder can play. Each expectation is worked out from the run or clip it is given.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import ClipsReporter, { recordingOf } from '../../e2e/clips-reporter.ts';
import { captions, clipName, type Recording } from '../../e2e/clips.ts';
import { cuts } from '../../e2e/cut-clips.ts';
import { APP_ORIGIN, MCP_ORIGIN } from '../../e2e/names.ts';
import { CATALOG, momentProblem } from '../../e2e/recorder/catalog.ts';
import { fillsFrame, film, fresh } from '../../e2e/recorder/frames.ts';
import { clipProblems, ffprobe, type Probe } from '../../e2e/recorder/check-clips.ts';
import { recordingsIn, summary } from '../../e2e/summary.ts';

const START = new Date('2026-12-05T12:00:00.000Z');
const at = (seconds: number) => new Date(START.getTime() + seconds * 1000);
const step = (title: string, start: number, seconds: number, category = 'test.step') => ({
  title,
  category,
  startTime: at(start),
  duration: seconds * 1000,
  steps: [],
});
const location = { file: '/repo/e2e/setup.spec.ts', line: 1, column: 1 };
const video = { name: 'video', contentType: 'video/webm', path: '/videos/setup.webm' };

test('a passing recorded flow is kept under its flow and screen, timed from when its page opened', () => {
  const opened = { ...step('Fixture "page"', 2, 0.1, 'fixture') };
  const recording = recordingOf(
    { annotations: [], location, parent: { project: () => ({ name: 'mobile' }) } },
    {
      status: 'passed',
      attachments: [video],
      annotations: [],
      startTime: START,
      steps: [{ ...step('Before', 0, 3, 'hook'), steps: [opened] }, step('Tap Connect', 5, 2)],
    },
  );
  // The step starts 3 seconds into a video that began when the page opened, half a second early.
  assert.deepEqual(recording, {
    name: 'setup-mobile',
    video: video.path,
    clips: [{ index: 1, title: 'Tap Connect', start: 2.5, end: 5 }],
  });
});

test("the recorder's run is kept under the recording it names, timed from its own film", () => {
  const recording = recordingOf(
    {
      annotations: [{ type: 'recording', description: 'reel-p1-01-brief' }],
      location,
      parent: { project: () => undefined },
    },
    {
      status: 'passed',
      attachments: [video],
      annotations: [{ type: 'video-start', description: at(1).toISOString() }],
      startTime: START,
      steps: [step('Show the brief', 4, 3)],
    },
  );
  assert.equal(recording?.name, 'reel-p1-01-brief');
  assert.deepEqual(recording?.clips, [{ index: 1, title: 'Show the brief', start: 3, end: 6 }]);
});

test('a failed, unfilmed or stepless test keeps nothing, and a flow with no screen keeps its name', () => {
  const plain = { annotations: [], location, parent: { project: () => undefined } };
  const ran = {
    status: 'passed' as const,
    attachments: [video],
    annotations: [],
    startTime: START,
    steps: [step('Tap Connect', 1, 1)],
  };
  assert.equal(recordingOf(plain, { ...ran, status: 'failed' }), undefined);
  assert.equal(recordingOf(plain, { ...ran, attachments: [] }), undefined);
  assert.equal(
    recordingOf(plain, { ...ran, steps: [step('Fixture', 0, 1, 'fixture')] }),
    undefined,
  );
  assert.equal(recordingOf(plain, ran)?.name, 'setup');
});

const RUN: Recording = {
  name: 'setup-mobile',
  video: '/videos/setup.webm',
  clips: [
    { index: 1, title: 'Ask what is left', start: 0, end: 0.2 },
    { index: 2, title: 'Tap Connect', start: 2.5, end: 5 },
  ],
};

test('a run is cut into the whole video, a GIF, and each step’s clip, still and captions', () => {
  const { ffmpeg, captions: tracks } = cuts(RUN, '/out');
  const outputs = ffmpeg.map((args) => args.at(-1));
  const names = RUN.clips.map((clip) => join('/out', clipName(RUN.name, clip)));
  assert.deepEqual(outputs, [
    '/out/setup-mobile.mp4',
    '/out/setup-mobile.gif',
    ...names.flatMap((name) => [`${name}.mp4`, `${name}.png`]),
  ]);
  assert.ok(ffmpeg.every((args) => args.includes(RUN.video)));
  // The clip spans its step; its still is a moment before the step ends, never before it starts.
  const [, , , , second, secondStill] = ffmpeg;
  const [, firstStill] = ffmpeg.slice(2);
  assert.deepEqual(second?.slice(0, 4), ['-ss', '2.500', '-to', '5.000']);
  assert.deepEqual(secondStill?.slice(0, 2), ['-ss', '4.700']);
  assert.deepEqual(firstStill?.slice(0, 2), ['-ss', '0.000']);
  assert.deepEqual(
    tracks,
    RUN.clips.map((clip, i) => [`${names[i]}.vtt`, captions(clip)]),
  );
});

/** A probe that reads each clip's size from sizes, and finds the clips in filled fill their frame. */
const probe = (sizes: Record<string, string>, filled: string[] = Object.keys(sizes)): Probe => ({
  size: (clip) => sizes[clip] ?? '',
  fills: (clip) => filled.includes(clip),
});

test('the gate passes only clips of 1080 by 1920 that fill their frame', () => {
  assert.deepEqual(
    clipProblems(['a.mp4', 'b.mp4'], probe({ 'a.mp4': '1080x1920', 'b.mp4': '1080x1920x' })),
    {
      lines: ['2 moments, each filling 1080 by 1920.'],
      failed: false,
    },
  );
  assert.deepEqual(
    clipProblems(
      ['a.mp4', 'b.mp4', 'c.mp4'],
      probe({ 'a.mp4': '720x1280', 'c.mp4': '1080x1920' }, []),
    ),
    {
      lines: [
        '::error::a.mp4 is 720x1280, not 1080x1920.',
        '::error::b.mp4 is unreadable, not 1080x1920.',
        "::error::c.mp4 does not fill its frame: its corner is Playwright's grey padding.",
      ],
      failed: true,
    },
  );
  assert.deepEqual(clipProblems(['recording/reel-*-01-*.mp4'], probe({})), {
    lines: ['::error::No moment was recorded.'],
    failed: true,
  });
});

test('the summary links the artifact and lists each recording’s steps, read from the kept runs', () => {
  const dir = mkdtempSync(join(tmpdir(), 'recordings-'));
  try {
    const other: Recording = { ...RUN, name: 'brief-desktop', clips: [RUN.clips[1]!] };
    writeFileSync(join(dir, 'setup-mobile.json'), JSON.stringify(RUN));
    writeFileSync(join(dir, 'brief-desktop.json'), JSON.stringify(other));
    writeFileSync(join(dir, 'notes.txt'), 'not a run');
    const kept = recordingsIn(dir);
    assert.deepEqual(kept, [other, RUN]);
    assert.equal(
      summary(kept, 'https://github.com/x/y/actions/runs/1/artifacts/2'),
      [
        '## Recordings',
        '',
        'Every clip, still and caption: [recordings](https://github.com/x/y/actions/runs/1/artifacts/2).',
        '',
        '- **brief-desktop**: Tap Connect',
        '- **setup-mobile**: Ask what is left; Tap Connect',
      ].join('\n'),
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  assert.deepEqual(recordingsIn(join(tmpdir(), 'no-such-recordings')), []);
  assert.equal(summary([], undefined), '## Recordings\n\nNo artifact was uploaded.\n');
});

test('a moment is asked for by a name the catalog knows, with a piece exactly when it shows one', () => {
  for (const [name, needsPiece] of Object.entries(CATALOG)) {
    assert.equal(momentProblem(needsPiece ? `${name} p1` : name), undefined, name);
    assert.match(momentProblem(needsPiece ? name : `${name} p1`) ?? '', new RegExp(`^${name} `));
  }
  assert.equal(
    momentProblem('dance'),
    `dance is not a moment the recorder knows; it knows ${Object.keys(CATALOG).join(', ')}`,
  );
  assert.notEqual(MCP_ORIGIN, APP_ORIGIN);
});

test('run as programs, the cutter and the gate say when there is nothing to work on', () => {
  const root = join(import.meta.dirname, '..', '..');
  const dir = mkdtempSync(join(tmpdir(), 'recording-run-'));
  try {
    const node = (script: string, ...args: string[]) =>
      spawnSync(process.execPath, [join(root, script), ...args], { cwd: dir, encoding: 'utf8' });
    const cut = node('e2e/cut-clips.ts');
    assert.equal(cut.stdout, 'No passing recorded runs to cut.\n');
    assert.ok(
      existsSync(join(dir, 'recording')),
      'the clips go to recording/ unless told otherwise',
    );
    const summed = node('e2e/summary.ts');
    assert.equal(summed.stdout, `${summary([], undefined)}\n`);
    const gate = node('e2e/recorder/check-clips.ts', 'recording/reel-*-01-*.mp4');
    assert.deepEqual([gate.status, gate.stdout], [1, '::error::No moment was recorded.\n']);
    // ffprobe reads no size from a file that is not there, whether or not it is installed.
    assert.deepEqual(clipProblems([join(dir, 'gone.mp4')], ffprobe).lines, [
      `::error::${join(dir, 'gone.mp4')} is unreadable, not 1080x1920.`,
    ]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the reporter writes what it keeps of a passing run, by the run’s name', () => {
  const dir = mkdtempSync(join(tmpdir(), 'reporter-'));
  const was = process.cwd();
  try {
    process.chdir(dir);
    const plain = { annotations: [], location, parent: { project: () => ({ name: 'mobile' }) } };
    const ran = {
      status: 'passed' as const,
      attachments: [video],
      annotations: [],
      startTime: START,
      steps: [step('Tap Connect', 1, 1)],
    };
    new ClipsReporter().onTestEnd(plain, ran);
    new ClipsReporter().onTestEnd(plain, { ...ran, status: 'failed' });
    assert.deepEqual(readdirSync(join(dir, 'test-results', 'clips')), ['setup-mobile.json']);
    assert.deepEqual(
      JSON.parse(readFileSync(join(dir, 'test-results', 'clips', 'setup-mobile.json'), 'utf8')),
      JSON.parse(JSON.stringify(recordingOf(plain, ran))),
    );
  } finally {
    process.chdir(was);
    rmSync(dir, { recursive: true, force: true });
  }
});

/** A page the camera films: each screenshot is the next of `images`, or fails when there is none. */
function page(images: Buffer[], failure: unknown = new Error('the page is navigating')) {
  let closed = false;
  return {
    close: () => void (closed = true),
    isClosed: () => closed,
    screenshot: async () => {
      const image = images.shift();
      if (!image) throw failure;
      await new Promise((resolve) => setTimeout(resolve, 5));
      return image;
    },
  };
}

test('a page that is not filmed is fresh at once; a filmed one once a later screenshot is taken', async () => {
  await fresh(page([]));
  const dir = mkdtempSync(join(tmpdir(), 'film-'));
  try {
    const filmed = page(Array.from({ length: 5 }, () => Buffer.from('not a real image')));
    const camera = film(filmed, dir);
    await fresh(filmed);
    filmed.close();
    // However ffmpeg is installed, it cannot join screenshots that are not images.
    await assert.rejects(camera.stop(), /^Error: ffmpeg could not join the screenshots/);
    const list = readFileSync(join(dir, 'frames.txt'), 'utf8').split('\n');
    assert.match(list[0] ?? '', /^file '.*00000\.jpg'$/);
    assert.equal(list.filter((line) => line.startsWith('duration ')).length, (list.length - 2) / 2);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a film with no screenshot says why none was taken', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'film-'));
  try {
    const blank = page([]);
    const camera = film(blank, dir);
    // One waiting on a screenshot that never comes is let go when the film stops.
    const waited = fresh(blank);
    await new Promise((resolve) => setTimeout(resolve, 20));
    await assert.rejects(
      camera.stop(),
      /No screenshot of the page was taken: the page is navigating/,
    );
    await waited;
    const refused = film(page([], 'refused'), dir);
    await assert.rejects(refused.stop(), /No screenshot of the page was taken: refused$/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  assert.equal(fillsFrame(join(tmpdir(), 'no-such-clip.mp4')), false);
});

test('the cutter stops on the first ffmpeg run that fails, naming it', () => {
  const root = join(import.meta.dirname, '..', '..');
  const dir = mkdtempSync(join(tmpdir(), 'cut-'));
  try {
    mkdirSync(join(dir, 'test-results', 'clips'), { recursive: true });
    const gone = { ...RUN, video: join(dir, 'gone.webm') };
    writeFileSync(join(dir, 'test-results', 'clips', 'setup-mobile.json'), JSON.stringify(gone));
    const cut = spawnSync(process.execPath, [join(root, 'e2e/cut-clips.ts'), 'out'], {
      cwd: dir,
      encoding: 'utf8',
    });
    assert.notEqual(cut.status, 0);
    assert.match(cut.stderr, new RegExp(`ffmpeg -i ${gone.video} .* exited`));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
