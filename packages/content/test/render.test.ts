// Rendering a Reel on the server (ADR-0060), and who makes a Reel (CNT-39): the brand's default and each
// piece's switch, the make card's steps on CMOKit's way, the render from the clips kept to one video for
// each hook, and the renderer itself running FFmpeg where this machine or CI has it.

import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { nextOf, stepsOf } from '../apps/brief/summary.ts';
import { PLAY_SECONDS, putStream, UPLOAD_PART } from '../src/media.ts';
import {
  beatLengths,
  BREATH,
  CUTS,
  EDGE,
  kept,
  pauses,
  PUNCH,
  shotSpans,
  MOST_GAIN,
  ROOM,
  silences,
  speedOf,
  spoken,
  TAIL,
  words,
} from '../src/pace.ts';
import {
  causeOf,
  COVERED,
  ffmpegArgs,
  fileOf,
  paced,
  HEIGHT,
  httpRenderer,
  layout,
  RenderFailure,
  rendererOf,
  renderJobs,
  renderPrint,
  sweepReplaced,
  WIDTH,
  wrap,
  type RenderFile,
  type Renderer,
} from '../src/render.ts';
import { onward } from '../apps/make/view.ts';
import { reasonOf, reread, type RenderCause } from '../src/make.ts';
import { startRenderer } from '../renderer/server.ts';
import { TOOLS } from '../src/tools.ts';
import { approvePiece, mediaStore, readyCustomer } from './fixtures.ts';

const ORIGIN = 'https://app.example';
const WHERE = { brand: 'acme', origin: ORIGIN };
const option = (media: string, extra: Record<string, unknown> = {}) => ({
  media,
  source: 'own',
  state: 'option',
  ...extra,
});

// FFmpeg and Inter Bold, where this machine has them.
const ffmpeg = spawnSync('ffmpeg', ['-version']).status === 0;
const font = (() => {
  try {
    return (
      execFileSync('fc-match', ['-f', '%{file}', 'Inter:style=Bold']).toString().trim() || null
    );
  } catch {
    return null;
  }
})();

/** A renderer that measures nothing, answers the bytes of every file it was sent, joined, and counts its jobs. */
function standIn(fail?: string | ((names: string[]) => Error)) {
  const jobs: { id: string; names: string[]; args: string[] }[] = [];
  const sent = new Map<string, RenderFile[]>();
  const renderer: Renderer = {
    async probe({ id, files }) {
      sent.set(id, files);
      return { lengths: {}, silence: '' };
    },
    async render({ id, files: more, args }) {
      const files = [...(sent.get(id) ?? []), ...more];
      if (fail) throw typeof fail === 'string' ? new Error(fail) : fail(files.map((f) => f.name));
      const bytes: Uint8Array[] = [];
      for (const file of files)
        bytes.push(new Uint8Array(await new Response(await file.open()).arrayBuffer()));
      jobs.push({ id, names: files.map((f) => f.name), args });
      return new Response(new Blob(bytes as BlobPart[])).body!;
    },
  };
  return { renderer, jobs };
}

/** An approved Reel of three beats, two hooks and a script, on a server that renders, or not. */
async function reel(renders: { renderer?: Renderer } = { renderer: standIn().renderer }) {
  const media = mediaStore();
  let scheduled = 0;
  const made = await readyCustomer(
    {},
    {
      ...(renders.renderer ? { renderer: renders.renderer, media: media.store } : {}),
      schedule: () => {
        scheduled += 1;
      },
    },
  );
  const { customer } = made;
  await customer.pieceSave('ada', {
    signal: 'planned',
    week: '2026-W46',
    offer: 'supper',
    format: 'teaser',
    kind: 'reel',
    destination: 'https://supper.example/',
  });
  await customer.pieceSave('ada', {
    id: 'p1',
    signal: 'media',
    beats: [
      {
        beat: 1,
        need: 'the messy notes app',
        options: [
          option('film the notes app', { source: 'film', state: 'picked', why: 'The real thing' }),
        ],
      },
      {
        beat: 2,
        need: 'the promise',
        options: [
          option('Text card: One place', {
            source: 'card',
            state: 'picked',
            why: 'The real thing',
          }),
        ],
      },
      {
        beat: 3,
        need: 'the plan card',
        options: [
          option('screen recording of the plan', {
            source: 'screen',
            state: 'picked',
            why: 'The real thing',
          }),
        ],
      },
    ],
  });
  await customer.pieceSave('ada', {
    id: 'p1',
    signal: 'drafted',
    brief: {
      title: 'Show the mess',
      seconds: 9,
      beats: [
        { beat: 1, text: 'My week' },
        { beat: 2, text: 'One place for every plan' },
      ],
    } as never,
    handoff: {
      hooks: [{ text: 'Your notes are lying to you' }, { text: 'Stop planning in five apps' }],
      caption: 'A caption',
      script: 'Your notes are a mess.',
    } as never,
  });
  await approvePiece(customer, 'ada', 'p1');
  return { ...made, media, scheduled: () => scheduled };
}

/** Uploads a beat's clip as the upload page does: the file in the store, its link on the beat. */
async function upload(
  made: Awaited<ReturnType<typeof reel>>,
  beat: number,
  name: string,
  bytes = `clip ${beat}`,
) {
  const key = `acme/p1/up-${beat}-${name}.mp4`;
  await made.media.store.put(key, new TextEncoder().encode(bytes).buffer as ArrayBuffer);
  return made.customer.pieceUpload('ada', 'p1', beat, `${ORIGIN}/media/${key}`);
}

test('on-screen text wraps between words, and a word too long for a line is broken', () => {
  assert.deepEqual(wrap('Your notes are lying to you about the week'), [
    'Your notes are lying',
    'to you about the week',
  ]);
  assert.deepEqual(wrap('a\nb'), ['a', 'b']);
  assert.deepEqual(wrap('abcdefghij', 4), ['abcd', 'efgh', 'ij']);
  assert.deepEqual(wrap('   '), []);
});

test('the arguments place each beat as its layout says, draw text from files, join the beats and keep only the voice', () => {
  const args = ffmpegArgs(
    [
      { clip: 'b1.mov', seconds: 2.5, lines: ['t1-1.txt', 't1-2.txt'] },
      { clip: 'b2.mov', seconds: 1, lines: [] },
      { clip: null, seconds: 3, lines: ['t3-1.txt'] },
    ],
    'voice.m4a',
  );
  // Each clip loops, so one shorter than its beat plays again rather than freezing.
  assert.deepEqual(args.slice(0, 8), [
    '-stream_loop',
    '-1',
    '-i',
    'b1.mov',
    '-stream_loop',
    '-1',
    '-i',
    'b2.mov',
  ]);
  assert.ok(args.includes('color=c=0x111111:s=1080x1920:r=30:d=3'), 'a text card is a plain frame');
  const graph = args[args.indexOf('-filter_complex') + 1]!;
  const [first, second, third] = graph.split(';');
  // A clip with text is fitted whole into the band below its text, and its lines are drawn where the layout puts them.
  const withText = layout(2, false);
  assert.match(
    first!,
    new RegExp(`scale=1080:${withText.clip!.height}:force_original_aspect_ratio=decrease`),
  );
  assert.match(first!, new RegExp(`pad=1080:${withText.clip!.height}:\\(ow-iw\\)/2:\\(oh-ih\\)/2`));
  assert.match(first!, new RegExp(`pad=1080:1920:0:${withText.clip!.top}:`));
  assert.deepEqual(
    [...first!.matchAll(/:y=(\d+)/g)].map((m) => Number(m[1])),
    withText.tops,
  );
  // A clip with no text fills the frame.
  assert.match(second!, /scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920/);
  assert.doesNotMatch(second!, /drawtext/);
  assert.deepEqual(
    [...third!.matchAll(/:y=(\d+)/g)].map((m) => Number(m[1])),
    layout(1, true).tops,
  );
  assert.match(
    graph,
    /textfile=t1-1\.txt:expansion=none/,
    'text is read from a file, never written into the arguments',
  );
  assert.match(graph, /concat=n=3:v=1:a=0\[v\]/);
  assert.match(
    graph,
    /\[3:a\]aresample=48000.*atrim=duration=6\.5\[a\]/,
    'the voice is cut or padded to the Reel',
  );
  assert.deepEqual(args.slice(-3), ['-t', '6.5', 'out.mp4']);
  const silent = ffmpegArgs([{ clip: null, seconds: 1, lines: [] }], null);
  assert.ok(silent.includes('anullsrc=r=48000:cl=stereo'), 'no voice is silence');
  assert.throws(() => ffmpegArgs([], null), /at least one beat/);
});

test("a clip's text sits under the part of the frame Instagram covers, and the clip below it, however many lines it has", () => {
  for (const text of [
    'Stop planning in five apps',
    'Your notes are lying to you about the week',
    'If you make your own content, you probably know what you want to say, and who it is for, and why it matters.',
  ]) {
    const lines = wrap(text).length;
    const { size, tops, clip } = layout(lines, false);
    assert.equal(tops.length, lines, text);
    assert.ok(tops[0]! >= COVERED, `the first line starts below the covered top: ${text}`);
    for (let i = 1; i < lines; i++)
      assert.ok(tops[i]! - tops[i - 1]! >= size, `lines do not overlap: ${text}`);
    assert.ok(clip, `a clip with text is fitted, not filled: ${text}`);
    assert.ok(tops.at(-1)! + size <= clip.top, `the last line ends above the clip: ${text}`);
    assert.equal(
      clip.top + clip.height,
      HEIGHT,
      `the clip's band runs to the foot of the frame: ${text}`,
    );
  }
  const short = layout(wrap('Stop planning in five apps').length, false).clip!;
  const long = layout(
    wrap('That means learning ads, structuring campaigns so they perform, and tagging every link.')
      .length,
    false,
  ).clip!;
  assert.ok(long.height < short.height, 'more lines leave the clip less of the frame');
  assert.deepEqual(layout(0, false).clip, null, 'a clip with no text fills the frame');
  assert.deepEqual(layout(0, false).tops, []);
});

test("a text card's lines are centred in the frame, and it has no clip", () => {
  for (const text of [
    'The waitlist is at example.com',
    'Join the waitlist and tell a friend who makes their own Reels too',
  ]) {
    const { tops, clip } = layout(wrap(text).length, true);
    assert.equal(clip, null);
    assert.ok(tops.length >= 2, text);
    const step = tops[1]! - tops[0]!;
    const middle = (tops[0]! + tops.at(-1)! + step) / 2;
    assert.ok(Math.abs(middle - HEIGHT / 2) <= 1, `centred: ${text}`);
  }
});

// The picture is 4:2:0, its colour kept at half its width and height, so every size and place in it is
// even: an odd one is rounded down by one filter and kept by another, and the shots of a beat no longer join.
const isEven = (n: number) => n % 2 === 0;

test("a clip's band has an even top and height, for every number of lines that leaves the clip room", () => {
  const { size } = layout(1, false);
  const [first, second] = layout(2, false).tops;
  const step = second! - first!;
  let lines = 1;
  for (; layout(lines, false).clip!.height >= size; lines++) {
    const { clip, tops } = layout(lines, false);
    assert.ok(isEven(clip!.top), `${lines} lines: the band starts on an even row, ${clip!.top}`);
    assert.ok(isEven(clip!.height), `${lines} lines: the band is an even height, ${clip!.height}`);
    assert.equal(clip!.top + clip!.height, HEIGHT, `${lines} lines: the band runs to the foot`);
    // The clip starts clear of the last line, by at least half the text's height, and nearer than
    // another line of text would sit.
    const gap = clip!.top - (tops.at(-1)! + size);
    assert.ok(gap >= size / 2, `${lines} lines: the clip is clear of the text, ${gap}`);
    assert.ok(gap < step, `${lines} lines: the clip follows the text, ${gap}`);
  }
  assert.ok(lines > 4, 'several lines of text leave the clip room');
});

test('every size a beat is fitted, padded, cut or scaled to is even, on either cut and with any number of lines', () => {
  for (const cut of CUTS) {
    for (const lines of [0, 1, 2, 3, 4, 5]) {
      const texts = Array.from({ length: lines }, (_, i) => `t1-${i}.txt`);
      const args = ffmpegArgs([{ clip: 'b1.mov', seconds: 6, lines: texts }], null, cut);
      const graph = args[args.indexOf('-filter_complex') + 1]!;
      const sizes = [...graph.matchAll(/(scale|pad|crop)=(\d+):(\d+)/g)];
      assert.ok(sizes.length >= 2, `${cut}, ${lines} lines: the beat is fitted and framed`);
      for (const [filter, name, width, height] of sizes)
        assert.ok(
          isEven(Number(width)) && isEven(Number(height)),
          `${cut}, ${lines} lines: ${name} to an even size, ${filter}`,
        );
    }
  }
});

test(
  'rendered, a clip with text shows whole below its text, with nothing of it behind the text',
  { skip: !(ffmpeg && font) && 'no FFmpeg and font here' },
  async () => {
    const dir = await mkdtemp(join(tmpdir(), 'layout-'));
    try {
      const [w, h] = [600, 1300];
      execFileSync('ffmpeg', [
        '-v',
        'error',
        '-f',
        'lavfi',
        '-i',
        `color=c=white:s=${w}x${h}:r=30:d=1`,
        '-c:v',
        'libx264',
        '-pix_fmt',
        'yuv420p',
        join(dir, 'clip.mp4'),
      ]);
      await symlink(font!, join(dir, 'font.otf'));
      const lines = wrap('Your notes are lying to you about the week');
      await Promise.all(lines.map((line, i) => writeFile(join(dir, `t${i}.txt`), line)));
      execFileSync(
        'ffmpeg',
        [
          '-v',
          'error',
          ...ffmpegArgs(
            [{ clip: 'clip.mp4', seconds: 1, lines: lines.map((_, i) => `t${i}.txt`) }],
            null,
          ),
        ],
        { cwd: dir },
      );
      const frame = execFileSync(
        'ffmpeg',
        [
          '-v',
          'error',
          '-i',
          join(dir, 'out.mp4'),
          '-frames:v',
          '1',
          '-f',
          'rawvideo',
          '-pix_fmt',
          'gray',
          '-',
        ],
        { maxBuffer: WIDTH * HEIGHT * 2 },
      );
      assert.equal(frame.length, WIDTH * HEIGHT);
      const at = (x: number, y: number) => frame[y * WIDTH + x]!;
      const { size, tops, clip } = layout(lines.length, false);
      // The clip, fitted whole: as wide as its band lets it be, centred, from the band's top to the frame's foot.
      const scale = Math.min(WIDTH / w, clip!.height / h);
      const left = Math.round((WIDTH - w * scale) / 2);
      const middle = WIDTH / 2;
      for (let y = clip!.top + 4; y < HEIGHT - 4; y += 16)
        assert.ok(at(middle, y) > 200, `the clip shows at row ${y}`);
      for (let y = clip!.top + 4; y < HEIGHT - 4; y += 64) {
        assert.ok(at(left + 4, y) > 200, `the clip's left edge shows at row ${y}`);
        assert.ok(at(left - 4, y) < 60, `nothing is cropped or stretched beyond it at row ${y}`);
      }
      // Above the clip, outside the text, the frame is dark: none of the clip is behind the text.
      for (let y = 0; y < tops[0]!; y += 8)
        assert.ok(at(middle, y) < 60, `dark above the text at row ${y}`);
      for (let y = tops.at(-1)! + Math.round(size * 1.6); y < clip!.top - 4; y += 2)
        assert.ok(at(middle, y) < 60, `dark between the text and the clip at row ${y}`);
      for (let y = 0; y < clip!.top - 4; y += 8)
        assert.ok(at(4, y) < 60, `dark at the edge beside the text at row ${y}`);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  },
);

test('a big video is kept in parts, and a small one whole', async () => {
  const { store, kept, types } = mediaStore();
  const big = new Uint8Array(UPLOAD_PART * 2 + 5).fill(7);
  assert.equal(
    await putStream(store, 'acme/p1/render-1-aaaaaaaa.mp4', new Response(big).body!, 'video/mp4'),
    big.byteLength,
  );
  assert.equal(kept.get('acme/p1/render-1-aaaaaaaa.mp4')!.byteLength, big.byteLength);
  assert.equal(types.get('acme/p1/render-1-aaaaaaaa.mp4'), 'video/mp4');
  assert.equal(
    await putStream(
      store,
      'acme/p1/render-2-aaaaaaaa.mp4',
      new Response(new Uint8Array(3)).body!,
      'video/mp4',
    ),
    3,
  );
});

test("a brand's Reels are CMOKit's to make where the server renders, and each switches in one tap", async () => {
  const made = await reel();
  const { customer } = made;
  assert.deepEqual(
    await customer.brandMaker(),
    { maker: 'cmokit', chosen: false, renders: true },
    'unanswered, CMOKit makes them',
  );
  let making = await customer.pieceMake('p1', `${ORIGIN}/upload?b=acme&p=p1`);
  assert.equal(making.maker, 'cmokit');
  assert.deepEqual(
    making.steps.map((s) => s.step),
    ['clips', 'voice', 'render', 'post'],
  );
  const clips = making.steps[0]!;
  assert.equal(clips.title, 'Upload your clips');
  assert.deepEqual(
    clips.beats!.map((b) => [b.beat, b.ready, b.upload ?? false]),
    [
      [1, false, true],
      [2, true, false],
      [3, false, true],
    ],
  );
  assert.equal(making.steps[2]!.render!.can, false, 'not until every clip is uploaded');
  await assert.rejects(
    customer.pieceStep('ada', 'p1', 'clips', 1),
    /Upload beat 1's clip on the upload page/,
  );
  await assert.rejects(
    customer.pieceRender('ada', 'p1', WHERE),
    /Beats 1, 3 have no clip on CMOKit yet/,
  );

  // Switching keeps what was uploaded.
  await upload(made, 1, 'aaaaaaaa');
  making = await customer.pieceMaker('ada', 'p1', 'edits');
  assert.equal(making.maker, 'edits');
  assert.deepEqual(
    making.steps.map((s) => s.step),
    ['clips', 'build', 'voice', 'hooks', 'post'],
    'the Edits steps, as before',
  );
  assert.deepEqual(
    making.steps[0]!.beats!.map((b) => [b.beat, b.how, b.ready]),
    [
      [1, 'uploaded', true],
      [2, 'card', true],
      [3, 'screen', false],
    ],
  );
  await assert.rejects(customer.pieceRender('ada', 'p1', WHERE), /made in Edits/);
  making = await customer.pieceMaker('ada', 'p1', 'cmokit');
  assert.deepEqual(
    making.steps[0]!.beats!.map((b) => b.ready),
    [true, true, false],
  );
  const signals = await customer.signals('p1');
  assert.deepEqual(
    signals.filter((s) => 'maker' in s.data).map((s) => s.data.maker),
    ['edits', 'cmokit'],
  );

  // The brand's default changes for every Reel not switched.
  assert.deepEqual(await customer.brandMaker('edits'), {
    maker: 'edits',
    chosen: true,
    renders: true,
  });
  assert.equal((await customer.pieceMake('p1')).maker, 'cmokit', 'a piece switched keeps its own');
  await assert.rejects(customer.brandMaker('someone'), /maker must be one of cmokit, edits/);
  const tool = TOOLS.find((t) => t.name === 'brand_maker')!;
  for (const left of [null, ''])
    assert.equal(
      ((await tool.call({ maker: left }, { customer } as never)) as { maker: string }).maker,
      'edits',
      'a maker sent empty reads it',
    );
});

test("a Reel switched to CMOKit stays CMOKit's, through a saved brief and a change to the brand's default", async () => {
  const { customer } = await reel();
  assert.equal(
    (await customer.pieceMaker('ada', 'p1', 'cmokit')).maker,
    'cmokit',
    "already the brand's default",
  );
  const shown = await customer.pieceShow('p1');
  await customer.pieceSave('ada', {
    id: 'p1',
    signal: 'edited',
    brief: { title: 'A new title', seconds: shown.brief!.seconds ?? 12 },
  });
  assert.equal(
    (await customer.piecesList({})).find((p) => p.id === 'p1')!.maker,
    'cmokit',
    'a saved brief keeps who makes it',
  );
  await customer.brandMaker('edits');
  await approvePiece(customer, 'ada', 'p1');
  assert.equal(
    (await customer.pieceMake('p1')).maker,
    'cmokit',
    "the person's choice outlasts the default",
  );
});

test('a server that does not render makes every Reel in Edits, with no switch', async () => {
  const { customer } = await reel({});
  assert.deepEqual(await customer.brandMaker(), { maker: 'edits', chosen: false, renders: false });
  await assert.rejects(customer.brandMaker('cmokit'), /does not render Reels/);
  const making = await customer.pieceMake('p1');
  assert.equal(making.maker, undefined, 'no switch on the card');
  assert.equal(
    making.steps.find((s) => s.step === 'render'),
    undefined,
  );
  await assert.rejects(customer.pieceMaker('ada', 'p1', 'cmokit'), /does not render Reels/);
  await assert.rejects(customer.pieceRender('ada', 'p1', WHERE), /does not render Reels/);
});

test("CMOKit renders one video for each hook from the clips kept, and keeps it with the brand's clips", async () => {
  const { renderer, jobs } = standIn();
  const made = await reel({ renderer });
  const { customer, media } = made;
  await upload(made, 1, 'aaaaaaaa');
  await upload(made, 3, 'cccccccc');
  let making = await customer.pieceMake('p1');
  assert.equal(
    making.steps.find((s) => s.step === 'render')!.render!.can,
    false,
    'not until the voiceover is recorded or skipped',
  );
  await assert.rejects(
    customer.pieceRender('ada', 'p1', WHERE),
    /Record the voiceover on the upload page first/,
  );
  making = await customer.pieceStep('ada', 'p1', 'voice');
  assert.equal(making.steps.find((s) => s.step === 'render')!.render!.can, true);

  making = await customer.pieceRender('ada', 'p1', WHERE);
  assert.equal(made.scheduled(), 1, 'the render runs after the call answers');
  assert.equal(making.steps.find((s) => s.step === 'render')!.render!.status, 'queued');
  await customer.pieceRender('ada', 'p1', WHERE);
  assert.equal(made.scheduled(), 1, 'a render waiting is not asked for twice');

  assert.equal(await customer.renderRun(), 1);
  assert.equal(jobs.length, 2, 'one job for each hook');
  assert.deepEqual(
    jobs[0]!.names,
    ['b1.mp4', 'b3.mp4', 't1-1.txt', 't1-2.txt', 't2-1.txt', 't2-2.txt'],
    'beat 1 shows the hook, not its own text',
  );
  const piece = (await customer.piecesList())[0]!;
  assert.equal(piece.render!.status, 'ready');
  assert.equal(piece.render!.by, 'ada');
  assert.deepEqual(
    piece.render!.videos.map((v) => v.hook),
    [1, 2],
  );
  for (const video of piece.render!.videos) {
    assert.match(
      video.link,
      /^https:\/\/app\.example\/media\/acme\/p1\/render-[12]-[a-z0-9]{8}\.mp4$/,
    );
    const key = video.link.slice(`${ORIGIN}/media/`.length);
    assert.equal(media.kept.get(key)!.byteLength, video.bytes);
    assert.equal(media.types.get(key), 'video/mp4');
  }
  making = await customer.pieceMake('p1');
  const render = making.steps.find((s) => s.step === 'render')!;
  assert.equal(render.render!.status, 'ready');
  assert.ok(render.done);
  assert.equal(onward(render), true, 'Next goes on once the video is made');
  assert.deepEqual(
    render.render!.videos.map((v) => v.text),
    ['Your notes are lying to you', 'Stop planning in five apps'],
  );
  assert.equal(render.render!.edits.length, 3, 'the three steps to finish it in Edits');
  assert.equal(making.next, 'post');
  await assert.rejects(customer.pieceStep('ada', 'p1', 'render'), /Tap Make it/);

  // Asked again with nothing changed, as from a card that had not caught up, it is not made again.
  const asked = made.scheduled();
  await customer.pieceRender('ada', 'p1', WHERE);
  assert.equal(made.scheduled(), asked, 'a video made from what is there now is not made again');
  assert.equal((await customer.piecesList())[0]!.render!.status, 'ready');

  // A new clip leaves the video out of date; made again, the old videos stay until every link given
  // out to them has lapsed, and go at a render after that.
  const before = piece.render!.videos.map((v) => v.link.slice(`${ORIGIN}/media/`.length));
  await upload(made, 3, 'dddddddd');
  assert.equal(
    (await customer.pieceMake('p1')).steps.find((s) => s.step === 'render')!.render!.status,
    'stale',
  );
  await customer.pieceRender('ada', 'p1', WHERE);
  await customer.renderRun();
  for (const key of before) assert.equal(media.kept.has(key), true, 'its links still play');
  const second = (await customer.piecesList())[0]!.render!;
  assert.deepEqual(
    second.replaced!.map((r) => r.key),
    before,
  );
  made.later(PLAY_SECONDS * 1000);
  await upload(made, 3, 'eeeeeeee');
  await customer.pieceRender('ada', 'p1', WHERE);
  await customer.renderRun();
  for (const key of before) assert.equal(media.kept.has(key), false, 'once every link has lapsed');
  const third = (await customer.piecesList())[0]!.render!;
  assert.deepEqual(
    third.replaced!.map((r) => r.key),
    second.videos.map((v) => v.link.slice(`${ORIGIN}/media/`.length)),
    'the videos it replaced are kept in their turn',
  );
  for (const r of third.replaced!) assert.equal(media.kept.has(r.key), true);
  assert.equal(
    (await customer.pieceMake('p1')).steps.find((s) => s.step === 'render')!.render!.status,
    'ready',
  );
  assert.equal(
    renderPrint((await customer.piecesList())[0]!),
    (await customer.piecesList())[0]!.render!.print,
  );
});

test('a video made from the Reel as it is is made again when the person asks for it again, and the same tap from a card is not', async () => {
  const { renderer } = standIn();
  const made = await reel({ renderer });
  const { customer } = made;
  await upload(made, 1, 'aaaaaaaa');
  await upload(made, 3, 'cccccccc');
  await customer.pieceStep('ada', 'p1', 'voice');
  await customer.pieceRender('ada', 'p1', WHERE);
  assert.equal(await customer.renderRun(), 1);
  const first = (await customer.piecesList())[0]!.render!;
  assert.equal(first.status, 'ready');
  const asked = made.scheduled();
  // As from a card that had not caught up: nothing on the Reel changed, so it is not made again.
  await customer.pieceRender('ada', 'p1', WHERE);
  assert.equal(made.scheduled(), asked);
  // Asked for again, as after the renderer itself was fixed: made again from the same Reel.
  const again = await customer.pieceRender('ada', 'p1', WHERE, undefined, true);
  assert.equal(made.scheduled(), asked + 1);
  assert.equal(again.steps.find((s) => s.step === 'render')!.render!.status, 'queued');
  // Asked twice while it waits, it is still made once.
  await customer.pieceRender('ada', 'p1', WHERE, undefined, true);
  assert.equal(made.scheduled(), asked + 1);
  assert.equal(await customer.renderRun(), 1);
  const second = (await customer.piecesList())[0]!.render!;
  assert.equal(second.status, 'ready');
  assert.equal(second.print, first.print, 'made from the same Reel');
  assert.notDeepEqual(second.videos, first.videos, 'as new videos');
});

test('a beat recorded again leaves the video out of date, and its own clip is what the video is made from', async () => {
  const { renderer } = standIn();
  const made = await reel({ renderer });
  const { customer } = made;
  await upload(made, 1, 'aaaaaaaa');
  await customer.pieceSave('ada', {
    id: 'p1',
    signal: 'media',
    beats: [
      {
        beat: 3,
        options: [option('moment: plan', { source: 'screen', state: 'picked', why: 'The plan' })],
      },
    ],
  });
  const recorded = async (name: string) => {
    const key = `acme/p1/3-plan.${name}.mp4`;
    await made.media.store.put(key, new TextEncoder().encode(`take ${name}`).buffer);
    return customer.pieceClip('recorder', 'p1', 3, 'plan', `${ORIGIN}/media/${key}`);
  };
  await recorded('aaaaaaaa');
  await customer.pieceStep('ada', 'p1', 'voice');
  await customer.pieceRender('ada', 'p1', WHERE);
  await customer.renderRun();
  const status = async () =>
    (await customer.pieceMake('p1')).steps.find((s) => s.step === 'render')!.render!.status;
  assert.equal(await status(), 'ready');
  await recorded('bbbbbbbb');
  assert.equal(await status(), 'stale', 'a new recording is a new file, so the video is behind');
  const jobs = renderJobs((await customer.piecesList())[0]!);
  assert.ok(Array.isArray(jobs));
  assert.ok(
    jobs[0]!.inputs.some((i) => i.key === 'acme/p1/3-plan.bbbbbbbb.mp4'),
    'and it is made again from the new one',
  );
});

test('approving a changed brief starts the video once everything it needs is in, with no second tap', async () => {
  const made = await reel();
  const { customer } = made;
  await upload(made, 1, 'aaaaaaaa');
  await upload(made, 3, 'cccccccc');
  await customer.pieceStep('ada', 'p1', 'voice');
  const approve = TOOLS.find((t) => t.name === 'piece_approve')!;
  const tap = async (accept?: string[]) => {
    const shown = await customer.pieceShow('p1');
    return approve.call({ id: 'p1', seen: shown.piece.updated_at, ...(accept ? { accept } : {}) }, {
      person: 'ada',
      base: '',
      customer: customer as never,
      media: WHERE,
    } as never) as ReturnType<typeof customer.pieceShow>;
  };
  const edit = (text: string, caption = 'A caption') =>
    customer.pieceSave('ada', {
      id: 'p1',
      signal: 'edited',
      brief: {
        title: 'Wheel night',
        seconds: 9,
        beats: [
          { beat: 1, text: 'My week' },
          { beat: 2, text },
        ],
      } as never,
      handoff: {
        hooks: [{ text: 'Your notes are lying to you' }, { text: 'Stop planning in five apps' }],
        caption,
        script: 'Your notes are a mess.',
      } as never,
    });

  await edit('One place for the whole plan');
  let shown = await tap(['beat-2']);
  assert.equal(shown.piece.status, 'approved', 'the last change approved approves the brief');
  assert.equal(shown.render, 'queued');
  assert.equal(made.scheduled(), 1);
  await customer.renderRun();

  await edit('One place for the whole plan', 'A new caption');
  shown = await tap();
  assert.equal(shown.render, 'ready', 'a caption is not in the video, so it is not made again');
  assert.equal(made.scheduled(), 1);
});

test('a render that fails says so on the make card, and one that stopped partway runs again', async () => {
  const made = await reel({ renderer: standIn('the container is gone').renderer });
  const { customer, later } = made;
  await upload(made, 1, 'aaaaaaaa');
  await upload(made, 3, 'cccccccc');
  await customer.pieceStep('ada', 'p1', 'voice');
  await customer.pieceRender('ada', 'p1', WHERE);
  await customer.renderRun();
  const render = (await customer.pieceMake('p1')).steps.find((s) => s.step === 'render')!;
  assert.equal(render.render!.status, 'failed');
  assert.equal(render.render!.error, reasonOf({ of: 'other' }));
  assert.equal(render.does, `It did not render. ${reasonOf({ of: 'other' })}`);
  assert.equal(render.render!.redo, null, 'nothing to redo but making it again');
  assert.equal(
    render.render!.detail,
    'the container is gone',
    'what went wrong is kept for Claude',
  );
  assert.equal(onward(render), false, 'Next stays off while there is no video');

  // A render whose run stopped partway is run again once it has been too long.
  await customer.pieceRender('ada', 'p1', WHERE);
  const [piece] = await customer.piecesList();
  made.sql.all(
    'UPDATE pieces SET record = ? WHERE id = ?',
    JSON.stringify({
      ...piece,
      render: { ...piece!.render, status: 'rendering', started: piece!.render!.at },
    }),
    'p1',
  );
  const asked = made.scheduled();
  await customer.pieceMake('p1');
  assert.equal(made.scheduled(), asked, 'not while it may still be running');
  later(21 * 60_000);
  await customer.pieceMake('p1');
  assert.equal(made.scheduled(), asked + 1);
});

/** FFmpeg's failure as the renderer passes it on, saying it could not read the named file. */
const unread = (name: string) =>
  new RenderFailure('ffmpeg', `The renderer did not render it: 422 ${name}: Invalid data found.`);

test('a render that failed names its cause: the clip or voiceover FFmpeg could not read, or what else stopped it', () => {
  const inputs = ['b1.mp4', 'b3.mov', 'b12.mp4', 'voice.m4a'].map((name) => ({
    name,
    key: `acme/p1/${name}`,
  }));
  for (const { name } of inputs) {
    const file = fileOf(name);
    const expected: RenderCause =
      file === 'voice' ? { of: 'voice' } : { of: 'clip', beat: file!.beat };
    assert.deepEqual(causeOf(unread(name), inputs), expected, name);
  }
  // A name inside another one, or a file the job did not send, is no input of its own.
  const ffmpegSaid = (detail: string) => causeOf(new RenderFailure('ffmpeg', detail), inputs);
  for (const around of ['xb1.mp4', '_b1.mp4', '-b1.mp4', 'b1.mp4.part', 'b1.mp4_2', 'b1.mp4-old'])
    assert.deepEqual(ffmpegSaid(`${around}: Invalid data found`), { of: 'other' }, around);
  assert.deepEqual(causeOf(unread('b2.mp4'), inputs), { of: 'other' });
  // A name stands alone at the start, at a sentence's end, in any case, or after the same name in another.
  const first: RenderCause = { of: 'clip', beat: 1 };
  assert.deepEqual(ffmpegSaid('b1.mp4: Invalid data found'), first);
  assert.deepEqual(ffmpegSaid('Could not read b1.mp4.'), first);
  assert.deepEqual(ffmpegSaid('Could not read B1.MP4 at all'), first);
  assert.deepEqual(ffmpegSaid('xb1.mp4 is fine, but b1.mp4 is not'), first);
  assert.deepEqual(causeOf(new RenderFailure('unreachable', 'fetch failed'), inputs), {
    of: 'maker',
  });
  assert.deepEqual(causeOf(new RenderFailure('timeout', '504'), inputs), { of: 'time' });
  assert.deepEqual(causeOf(new Error('anything else'), inputs), { of: 'other' });

  // Each cause is told its own way, a clip by its beat, and each says what to do next.
  const causes: RenderCause[] = [
    { of: 'clip', beat: 3 },
    { of: 'clip', beat: 12 },
    { of: 'voice' },
    { of: 'maker' },
    { of: 'time' },
    { of: 'other' },
  ];
  const reasons = causes.map(reasonOf);
  assert.equal(new Set(reasons).size, causes.length);
  for (const [i, cause] of causes.entries()) {
    const reason = reasons[i]!;
    if (cause.of === 'clip') assert.ok(reason.startsWith(`Beat ${cause.beat}'s clip`), reason);
    assert.match(reason, /again|Claude/, reason);
  }
});

test('a render FFmpeg could not make from one clip or the voiceover offers the button that redoes it', async () => {
  const PAGE = `${ORIGIN}/account/upload?piece=p1`;
  const cases: [string, string][] = [
    ['b3.', 'Upload a new one'],
    ['voice.', 'Record again'],
  ];
  for (const [unreadable, label] of cases) {
    let named = '';
    const made = await reel({
      renderer: standIn((names) => {
        named = names.find((n) => n.startsWith(unreadable))!;
        return new RenderFailure(
          'ffmpeg',
          `422 ${named}: Invalid data found when processing input`,
        );
      }).renderer,
    });
    const { customer } = made;
    await upload(made, 1, 'aaaaaaaa');
    await upload(made, 3, 'cccccccc');
    await made.media.store.put(
      'acme/p1/voice-vvvvvvvv.m4a',
      await new Response('voice').arrayBuffer(),
    );
    await customer.pieceVoice('ada', 'p1', `${ORIGIN}/media/acme/p1/voice-vvvvvvvv.m4a`);
    await customer.pieceRender('ada', 'p1', WHERE);
    await customer.renderRun();
    const making = await customer.pieceMake('p1', PAGE);
    const step = making.steps.find((s) => s.step === 'render')!;
    const file = fileOf(named);
    const cause: RenderCause =
      file === 'voice' ? { of: 'voice' } : { of: 'clip', beat: file!.beat };
    assert.equal(step.render!.status, 'failed');
    assert.equal(step.render!.error, reasonOf(cause));
    assert.equal(step.does, `It did not render. ${reasonOf(cause)}`);
    // The button opens the same card as Change does for that clip or the voiceover.
    const open =
      cause.of === 'clip'
        ? making.change!.beats.find((b) => b.beat === cause.beat)!.change
        : making.change!.voice!.change;
    assert.ok(open);
    assert.deepEqual(step.render!.redo, { label, open });
    assert.match(step.render!.detail!, new RegExp(named.replace('.', '\\.')), 'kept for Claude');
    assert.equal(onward(step), false, 'Next stays off while there is no video');
  }
});

test('a clip on CMOKit and a recorded voiceover can each be redone from their steps, from the cards Change opens', async () => {
  const PAGE = `${ORIGIN}/account/upload?piece=p1`;
  const made = await reel();
  const { customer } = made;
  await upload(made, 1, 'aaaaaaaa');
  const before = await customer.pieceMake('p1', PAGE);
  const clips = before.steps.find((s) => s.step === 'clips')!.beats!;
  for (const beat of clips) {
    const changed = before.change!.beats.find((b) => b.beat === beat.beat);
    // Only a clip that is on CMOKit is redone; one still to upload, or a text card, has no Upload a new one.
    assert.equal(beat.change, changed?.clip ? changed.change : undefined, `beat ${beat.beat}`);
  }
  assert.ok(clips.some((b) => b.change) && clips.some((b) => !b.change));
  assert.equal(before.steps.find((s) => s.step === 'voice')!.again, undefined, 'nothing recorded');

  await made.media.store.put(
    'acme/p1/voice-vvvvvvvv.m4a',
    await new Response('voice').arrayBuffer(),
  );
  await customer.pieceVoice('ada', 'p1', `${ORIGIN}/media/acme/p1/voice-vvvvvvvv.m4a`);
  const after = await customer.pieceMake('p1', PAGE);
  assert.equal(after.steps.find((s) => s.step === 'voice')!.again, after.change!.voice!.change);
});

test("a brand's render never reads a file another brand keeps, when asked for or when it runs", async () => {
  const { renderer, jobs } = standIn();
  const made = await reel({ renderer });
  const { customer, media } = made;
  const theirs = 'other/p9/up-3-cccccccc.mp4';
  await media.store.put(theirs, new TextEncoder().encode('their clip').buffer);
  await upload(made, 1, 'aaaaaaaa');
  // Beat 3 names another brand's file, as a link saved on it could.
  await customer.pieceUpload('ada', 'p1', 3, `${ORIGIN}/media/${theirs}`);
  await customer.pieceStep('ada', 'p1', 'voice');
  await assert.rejects(customer.pieceRender('ada', 'p1', WHERE), {
    message: "b3.mp4 is a file of another brand's, which CMOKit won't use here. Upload your own.",
  });
  await upload(made, 3, 'cccccccc');
  await customer.pieceRender('ada', 'p1', WHERE);

  // The clip changes to theirs after the render was asked for.
  const [piece] = await customer.piecesList();
  const beats = piece!.beats.map((b) =>
    b.beat === 3
      ? { ...b, options: b.options.map((o) => ({ ...o, media: `${ORIGIN}/media/${theirs}` })) }
      : b,
  );
  made.sql.all(
    'UPDATE pieces SET record = ? WHERE id = ?',
    JSON.stringify({ ...piece, beats }),
    'p1',
  );
  await customer.renderRun();
  assert.equal(jobs.length, 0, 'nothing is rendered');
  const render = (await customer.piecesList())[0]!.render!;
  assert.equal(render.status, 'failed');
  assert.match(render.error ?? render.detail ?? '', /another brand's/);
});

test('a Reel whose beats have no clips kept cannot be rendered yet', () => {
  const piece = {
    id: 'p1',
    kind: 'reel',
    brief: null,
    handoff: null,
    voice: null,
    beats: [
      {
        beat: 1,
        seconds: null,
        need: null,
        text: null,
        line: null,
        options: [option('film it', { source: 'film', state: 'picked' })],
      },
    ],
  } as never;
  assert.deepEqual(renderJobs(piece), {
    problem: 'Beat 1 has no clip on CMOKit yet. Upload it on the upload page first.',
  });
  assert.equal(renderPrint(piece), null);
});

// The renderer itself, on the FFmpeg this machine has, or in its container image on CI (RENDERER_URL).
const remote = process.env.RENDERER_URL;

test(
  'the renderer makes a 1080 by 1920 MP4 of a Reel from its clips, text and voice',
  { skip: !remote && !(ffmpeg && font) && 'no FFmpeg and font here, and no RENDERER_URL' },
  async () => {
    const root = await mkdtemp(join(tmpdir(), 'renderer-'));
    const server = remote
      ? null
      : await startRenderer(0, { root: join(root, 'jobs'), font: font! });
    const base = remote ?? `http://127.0.0.1:${portOf(server!)}`;
    try {
      const renderer = httpRenderer((_job, path, init) => fetch(`${base}${path}`, init));
      const bytes = async (args: string[]) =>
        new Uint8Array(
          await new Response(
            await renderer.render({
              id: `make-${Math.random().toString(36).slice(2, 10)}`,
              files: [],
              args,
            }),
          ).arrayBuffer(),
        );
      // A landscape clip and a voiceover, made by the renderer itself: two phrases with a long pause between
      // them, and silence before and after.
      const clip = await bytes([
        '-f',
        'lavfi',
        '-i',
        'testsrc2=s=640x360:r=30:d=4',
        '-c:v',
        'libx264',
        '-pix_fmt',
        'yuv420p',
        '-t',
        '4',
        'out.mp4',
      ]);
      const phrases = [
        { from: 0.5, to: 2.5 },
        { from: 3.7, to: 5.7 },
      ];
      const said = phrases.map((p) => `between(t,${p.from},${p.to})`).join('+');
      const voice = await bytes([
        '-f',
        'lavfi',
        '-i',
        `aevalsrc=exprs='if(${said},sin(440*2*PI*t),0)':s=48000:d=6.2`,
        '-c:a',
        'aac',
        '-t',
        '6.2',
        'out.mp4',
      ]);

      const made = await reel({ renderer });
      await upload(made, 1, 'aaaaaaaa');
      await made.media.store.put('acme/p1/up-1-aaaaaaaa.mp4', clip.buffer as ArrayBuffer);
      await made.media.store.put('acme/p1/up-3-cccccccc.mp4', clip.buffer as ArrayBuffer);
      await made.customer.pieceUpload('ada', 'p1', 3, `${ORIGIN}/media/acme/p1/up-3-cccccccc.mp4`);
      await made.media.store.put('acme/p1/voice-vvvvvvvv.m4a', voice.buffer as ArrayBuffer);
      await made.customer.pieceVoice('ada', 'p1', `${ORIGIN}/media/acme/p1/voice-vvvvvvvv.m4a`);
      await made.customer.pieceRender('ada', 'p1', WHERE);
      await made.customer.renderRun();
      const [piece] = await made.customer.piecesList();
      assert.equal(piece!.render!.status, 'ready', piece!.render!.error ?? '');
      assert.equal(piece!.render!.videos.length, 2);

      if (!ffmpeg) return;
      const video = made.media.kept.get(
        piece!.render!.videos[0]!.link.slice(`${ORIGIN}/media/`.length),
      )!;
      const file = join(root, 'video.mp4');
      await (await import('node:fs/promises')).writeFile(file, video);
      const probe = JSON.parse(
        execFileSync('ffprobe', [
          '-v',
          'error',
          '-show_streams',
          '-show_format',
          '-of',
          'json',
          file,
        ]).toString(),
      ) as {
        streams: { codec_type: string; codec_name: string; width?: number; height?: number }[];
        format: { duration: string };
      };
      const picture = probe.streams.find((s) => s.codec_type === 'video')!;
      assert.deepEqual([picture.codec_name, picture.width, picture.height], ['h264', 1080, 1920]);
      assert.equal(probe.streams.find((s) => s.codec_type === 'audio')!.codec_name, 'aac');
      // The planned 9 seconds give way to the voice: what was said, a little either side, the long pause cut to a breath, and the last beat held after it.
      const length = phrases.reduce((sum, p) => sum + p.to - p.from, 0) + 2 * EDGE + BREATH + TAIL;
      assert.ok(
        Math.abs(Number(probe.format.duration) - length) < 0.2,
        `${length} seconds, led by the voice: ${probe.format.duration}`,
      );
    } finally {
      server?.close();
      await rm(root, { recursive: true, force: true });
    }
  },
);

/** A render job's id, new each time. */
const jobId = () => `make-${Math.random().toString(36).slice(2, 10)}`;
/** What a render answered, whole. */
const bytesOf = (stream: ReadableStream<Uint8Array>) => new Response(stream).arrayBuffer();
/** A file sent with a render: a clip's bytes, or a line of text. */
const sent = (name: string, data: ArrayBuffer | string): RenderFile => ({
  name,
  open: async () => new Response(data).body!,
});

test(
  'the renderer makes a Reel from clips of any size and shape, with any number of lines over them, on either cut',
  { skip: !remote && !(ffmpeg && font) && 'no FFmpeg and font here, and no RENDERER_URL' },
  async () => {
    const root = await mkdtemp(join(tmpdir(), 'renderer-'));
    const server = remote
      ? null
      : await startRenderer(0, { root: join(root, 'jobs'), font: font! });
    const address = server?.address();
    const base =
      remote ?? `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`;
    try {
      const renderer = httpRenderer((_job, path, init) => fetch(`${base}${path}`, init));
      // Each beat long enough to be cut into shots on the tight cut, so its shots must join.
      const seconds = 3;
      assert.ok(shotSpans(seconds, 'tight').length > 1);
      // Portrait, landscape and square, and sizes that are odd in either direction.
      for (const size of ['1080x1920', '640x360', '720x720', '721x1279']) {
        const clip = await bytesOf(
          await renderer.render({
            id: jobId(),
            files: [],
            args: [
              '-f',
              'lavfi',
              '-i',
              `testsrc2=s=${size}:r=30:d=${seconds}`,
              '-c:v',
              'libx264',
              '-pix_fmt',
              size === '721x1279' ? 'yuv444p' : 'yuv420p',
              'out.mp4',
            ],
          }),
        );
        for (const cut of CUTS) {
          // One beat for each number of lines, none to four, each over the same clip.
          const counts = [0, 1, 2, 3, 4];
          const beats = counts.map((count) => ({
            clip: 'clip.mp4',
            seconds,
            lines: Array.from({ length: count }, (_, i) => `t${i}.txt`),
          }));
          const video = await bytesOf(
            await renderer.render({
              id: jobId(),
              files: [
                sent('clip.mp4', clip),
                ...[0, 1, 2, 3].map((i) => sent(`t${i}.txt`, `Line ${i + 1}`)),
              ],
              args: ffmpegArgs(beats, null, cut),
            }),
          );
          assert.ok(video.byteLength > 0, `${size}, ${cut}: a video`);
          if (!ffmpeg) continue;
          const made = join(root, 'video.mp4');
          await writeFile(made, new Uint8Array(video));
          const probe: {
            streams: { width: number; height: number }[];
            format: { duration: string };
          } = JSON.parse(
            execFileSync('ffprobe', [
              '-v',
              'error',
              '-select_streams',
              'v',
              '-show_entries',
              'stream=width,height:format=duration',
              '-of',
              'json',
              made,
            ]).toString(),
          );
          assert.deepEqual(
            [probe.streams[0]!.width, probe.streams[0]!.height],
            [WIDTH, HEIGHT],
            `${size}, ${cut}`,
          );
          assert.ok(
            Math.abs(Number(probe.format.duration) - seconds * counts.length) < 0.2,
            `${size}, ${cut}: every beat, ${probe.format.duration} s`,
          );
        }
      }
    } finally {
      server?.close();
      await rm(root, { recursive: true, force: true });
    }
  },
);

test('a job always goes to the same renderer, one of those there are', () => {
  for (const count of [1, 2, 5, 7]) {
    const seen = new Set<number>();
    for (let i = 0; i < 200; i++) {
      const job = `p${i}-${1 + (i % 3)}-${(i * 104729).toString(36)}`;
      const one = rendererOf(job, count);
      assert.ok(Number.isInteger(one) && one >= 0 && one < count, `${job} goes to one of ${count}`);
      assert.equal(rendererOf(job, count), one, `${job} goes to the same one each time`);
      seen.add(one);
    }
    assert.equal(seen.size, count, `200 jobs use all ${count}`);
  }
});

test("the renderer's answers tell its own failure from FFmpeg's, and FFmpeg running out of time", async () => {
  const failing = (answer: () => Promise<Response>) =>
    httpRenderer(() => answer())
      .render({ id: 'job-1', files: [], args: ['out.mp4'] })
      .then(
        () => assert.fail('it should fail'),
        (error: unknown) => error as RenderFailure,
      );
  assert.equal(
    (
      await failing(async () => {
        throw new TypeError('fetch failed');
      })
    ).kind,
    'unreachable',
  );
  assert.equal(
    (await failing(async () => new Response('Container is not running', { status: 503 }))).kind,
    'unreachable',
  );
  assert.equal(
    (await failing(async () => new Response('Internal error', { status: 500 }))).kind,
    'unreachable',
  );
  const ffmpegSaid = await failing(
    async () => new Response('b2.mp4: Invalid data found when processing input', { status: 422 }),
  );
  assert.deepEqual(
    [ffmpegSaid.kind, ffmpegSaid.detail],
    [
      'ffmpeg',
      'The renderer did not render it: 422 b2.mp4: Invalid data found when processing input',
    ],
  );
  assert.equal(
    (await failing(async () => new Response('FFmpeg stopped (SIGKILL).', { status: 504 }))).kind,
    'timeout',
  );
});

test(
  'a clip FFmpeg cannot read fails the render on the renderer, which keeps what FFmpeg said, and Next stays off',
  { skip: !remote && !(ffmpeg && font) && 'no FFmpeg and font here, and no RENDERER_URL' },
  async () => {
    const root = await mkdtemp(join(tmpdir(), 'renderer-'));
    const server = remote
      ? null
      : await startRenderer(0, { root: join(root, 'jobs'), font: font! });
    const base = remote ?? `http://127.0.0.1:${portOf(server!)}`;
    try {
      const renderer = httpRenderer((_job, path, init) => fetch(`${base}${path}`, init));
      const clip = new Uint8Array(
        await new Response(
          await renderer.render({
            id: `make-${Math.random().toString(36).slice(2, 10)}`,
            files: [],
            args: [
              '-f',
              'lavfi',
              '-i',
              'testsrc2=s=640x360:r=30:d=4',
              '-c:v',
              'libx264',
              '-pix_fmt',
              'yuv420p',
              '-t',
              '4',
              'out.mp4',
            ],
          }),
        ).arrayBuffer(),
      );
      const made = await reel({ renderer });
      // Beats 1 and 3 have clips; one of them, picked at random, is not a video at all.
      const broken = Math.random() < 0.5 ? 1 : 3;
      for (const [beat, name] of [
        [1, 'aaaaaaaa'],
        [3, 'cccccccc'],
      ] as const) {
        await upload(made, beat, name);
        const bytes = beat === broken ? new TextEncoder().encode('not a video') : clip;
        await made.media.store.put(`acme/p1/up-${beat}-${name}.mp4`, bytes.buffer as ArrayBuffer);
      }
      await made.customer.pieceStep('ada', 'p1', 'voice');
      await made.customer.pieceRender('ada', 'p1', WHERE);
      await made.customer.renderRun();
      const render = (await made.customer.pieceMake('p1')).steps.find((s) => s.step === 'render')!;
      assert.equal(render.render!.status, 'failed');
      // The render reached FFmpeg with all its files, and what FFmpeg said is kept for Claude.
      assert.match(
        render.render!.detail ?? '',
        /did not render it: 422 /,
        render.render!.detail ?? '',
      );
      assert.equal(onward(render), false);
    } finally {
      server?.close();
      await rm(root, { recursive: true, force: true });
    }
  },
);

test('a long beat is cut into shots, alternating as filmed and punched in, its clip at its speed, and the voice only where kept', () => {
  for (const seconds of [1.2, 2.5, 4, 6.3, 9]) {
    const speed = 1.5;
    const graph = (args: string[]) => args[args.indexOf('-filter_complex') + 1]!;
    const filters = graph(ffmpegArgs([{ clip: 'b1.mp4', seconds, lines: [], speed }], null));
    const spans = shotSpans(seconds);
    assert.match(
      filters,
      new RegExp(`setpts=\\(PTS-STARTPTS\\)/${speed},`),
      `${seconds} s: played at its speed`,
    );
    const trims = [...filters.matchAll(/\[b0s(\d+)\]trim=start=([\d.]+):end=([\d.]+)/g)].map(
      (m) => ({ from: Number(m[2]), to: Number(m[3]) }),
    );
    if (spans.length === 1) assert.equal(trims.length, 0, `${seconds} s: one shot, not split`);
    else assert.deepEqual(trims, spans, `${seconds} s: a trim for each shot`);
    // Every other shot is cropped to the middle by the punch-in, and scaled back to the frame.
    const crop = `crop=${Math.round(1080 / PUNCH / 2) * 2}:${Math.round(1920 / PUNCH / 2) * 2},scale=1080:1920`;
    assert.equal(
      filters.split(crop).length - 1,
      Math.floor(spans.length / 2),
      `${seconds} s: punch-ins`,
    );
  }
  const keep = [
    { from: 0.4, to: 2.6 },
    { from: 3.6, to: 5.8 },
  ];
  const voiced = ffmpegArgs([{ clip: null, seconds: 5, lines: [] }], { file: 'voice.m4a', keep });
  assert.match(
    voiced[voiced.indexOf('-filter_complex') + 1]!,
    /aselect='between\(t\\,0\.4\\,2\.6\)\+between\(t\\,3\.6\\,5\.8\)',asetpts=N\/SR\/TB,aresample/,
  );
});

test('once measured, the beats are cut to the voice and each clip sped to fill its beat; unmeasured, the plan stands', () => {
  const beats = [
    { clip: 'b1.mp4', seconds: 3, lines: [] },
    { clip: null, seconds: 4, lines: [] },
    { clip: 'b3.mov', seconds: 2, lines: [] },
  ];
  const silence = [
    'silence_start: 0',
    'silence_end: 0.5',
    'silence_start: 2.5',
    'silence_end: 3.7',
    'silence_start: 6.4',
    'size=N/A time=00:00:06.90',
  ].join('\n');
  const probe = { lengths: { 'b1.mp4': 9, 'b3.mov': 0.8, 'voice.m4a': 6.9 }, silence };
  const made = paced({ plan: { beats, voice: 'voice.m4a', cut: 'tight', starts: null } }, probe);
  // Worked out from the measures the way pace.ts says.
  const silent = silences(silence, 6.9);
  const keep = kept(silent, 6.9);
  const lengths = beatLengths(
    beats.map((b) => b.seconds),
    spoken(keep),
    pauses(silent, keep),
  );
  const total = Math.round(lengths.reduce((a, b) => a + b, 0) * 1000) / 1000;
  assert.equal(made.seconds, total);
  assert.deepEqual(
    made.args,
    ffmpegArgs(
      [
        { ...beats[0]!, seconds: lengths[0]!, speed: speedOf(9, lengths[0]!) },
        { ...beats[1]!, seconds: lengths[1]!, speed: 1 },
        { ...beats[2]!, seconds: lengths[2]!, speed: speedOf(0.8, lengths[2]!) },
      ],
      { file: 'voice.m4a', keep },
    ),
  );
  assert.deepEqual(made.args.slice(-3), ['-t', String(total), 'out.mp4']);
  // Nothing measured, no voice, or a voice that is silent throughout: the planned seconds, each clip as it is.
  const planned = ffmpegArgs(
    beats.map((b) => ({ ...b, speed: 1 })),
    null,
  );
  assert.deepEqual(
    paced(
      { plan: { beats, voice: null, cut: 'tight', starts: null } },
      { lengths: {}, silence: '' },
    ).args,
    planned,
  );
  assert.deepEqual(
    paced(
      { plan: { beats, voice: 'voice.m4a', cut: 'tight', starts: null } },
      { lengths: {}, silence: '' },
    ).args,
    ffmpegArgs(
      beats.map((b) => ({ ...b, speed: 1 })),
      { file: 'voice.m4a' },
    ),
  );
  const hushed = paced(
    { plan: { beats, voice: 'voice.m4a', cut: 'tight', starts: null } },
    { lengths: { 'voice.m4a': 5 }, silence: 'silence_start: 0' },
  );
  assert.equal(hushed.seconds, 9);
});

test("a natural cut keeps the voice's pauses and plays each beat as one shot", () => {
  const beats = [
    { clip: 'b1.mp4', seconds: 6, lines: [] },
    { clip: 'b2.mp4', seconds: 5, lines: [] },
  ];
  const silence = [
    'silence_start: 0',
    'silence_end: 0.5',
    'silence_start: 3',
    'silence_end: 4.2',
    'silence_start: 9.6',
    'size=N/A time=00:00:10.00',
  ].join('\n');
  const probe = { lengths: { 'b1.mp4': 8, 'b2.mp4': 8, 'voice.m4a': 10 }, silence };
  const natural = paced(
    { plan: { beats, voice: 'voice.m4a', cut: 'natural', starts: null } },
    probe,
  );
  const tight = paced({ plan: { beats, voice: 'voice.m4a', cut: 'tight', starts: null } }, probe);
  // The 1.2 s pause stays in a natural cut, so its voice runs that much longer than a tight one's.
  const silent = silences(silence, 10);
  const keep = kept(silent, 10, 'natural');
  assert.deepEqual(keep, [{ from: 0.4, to: 9.7 }]);
  const lengths = beatLengths(
    beats.map((b) => b.seconds),
    spoken(keep),
    pauses(silent, keep),
  );
  assert.deepEqual(
    natural.args,
    ffmpegArgs(
      beats.map((b, i) => ({ ...b, seconds: lengths[i]!, speed: speedOf(8, lengths[i]!) })),
      { file: 'voice.m4a', keep },
      'natural',
    ),
  );
  assert.ok(natural.seconds > tight.seconds);
  // One shot a beat: no beat's clip is split or zoomed.
  const filters = natural.args[natural.args.indexOf('-filter_complex') + 1]!;
  assert.doesNotMatch(filters, /split=/);
  assert.equal(
    filters.split('crop=').length - 1,
    beats.length,
    'each clip cropped once to fit its frame, and never punched in',
  );
  assert.match(tight.args[tight.args.indexOf('-filter_complex') + 1]!, /split=/);
});

test(
  "the renderer measures each clip's length and where the voice is silent",
  { skip: !remote && !(ffmpeg && font) && 'no FFmpeg and font here, and no RENDERER_URL' },
  async () => {
    const root = await mkdtemp(join(tmpdir(), 'renderer-'));
    const server = remote
      ? null
      : await startRenderer(0, { root: join(root, 'jobs'), font: font! });
    const base = remote ?? `http://127.0.0.1:${portOf(server!)}`;
    try {
      const renderer = httpRenderer((_job, path, init) => fetch(`${base}${path}`, init));
      const make = async (args: string[]) =>
        new Uint8Array(
          await new Response(
            await renderer.render({
              id: `make-${Math.random().toString(36).slice(2, 10)}`,
              files: [],
              args,
            }),
          ).arrayBuffer(),
        );
      const seconds = 2 + Math.round(Math.random() * 30) / 10;
      const clip = await make([
        '-f',
        'lavfi',
        '-i',
        `testsrc2=s=320x180:r=30:d=${seconds}`,
        '-c:v',
        'libx264',
        '-pix_fmt',
        'yuv420p',
        '-t',
        String(seconds),
        'out.mp4',
      ]);
      const phrases = [
        { from: 0.4, to: 1.6 },
        { from: 2.4, to: 3.5 },
      ];
      const said = phrases.map((p) => `between(t,${p.from},${p.to})`).join('+');
      const voice = await make([
        '-f',
        'lavfi',
        '-i',
        `aevalsrc=exprs='if(${said},sin(440*2*PI*t),0)':s=48000:d=4`,
        '-c:a',
        'aac',
        '-t',
        '4',
        'out.mp4',
      ]);
      const file = (name: string, bytes: Uint8Array): RenderFile => ({
        name,
        open: async () => new Response(bytes as BlobPart).body!,
      });
      const id = `probe-${Math.random().toString(36).slice(2, 10)}`;
      const probe = await renderer.probe({
        id,
        files: [
          file('b1.mp4', clip),
          file('voice.m4a', voice),
          file('b2.mp4', new TextEncoder().encode('not a video')),
        ],
        lengths: ['b1.mp4', 'b2.mp4'],
        voice: 'voice.m4a',
      });
      assert.ok(
        Math.abs(probe.lengths['b1.mp4']! - seconds) < 0.1,
        `the clip runs ${seconds} s: ${probe.lengths['b1.mp4']}`,
      );
      assert.equal(probe.lengths['b2.mp4'], null, 'a file that is not a video has no length');
      assert.ok(
        Math.abs(probe.lengths['voice.m4a']! - 4) < 0.1,
        `the voice runs 4 s: ${probe.lengths['voice.m4a']}`,
      );
      // The silences are where the voice says nothing: before, between and after its phrases.
      const silent = silences(probe.silence, probe.lengths['voice.m4a']!);
      const expected = [
        { from: 0, to: phrases[0]!.from },
        { from: phrases[0]!.to, to: phrases[1]!.from },
        { from: phrases[1]!.to, to: 4 },
      ];
      assert.equal(silent.length, expected.length, probe.silence);
      for (const [i, s] of silent.entries()) {
        assert.ok(
          Math.abs(s.from - expected[i]!.from) < 0.06 && Math.abs(s.to - expected[i]!.to) < 0.06,
          `silence ${i + 1}: ${JSON.stringify(s)}`,
        );
      }
      // The job's files stay for its render, which runs on them with no files sent again.
      const video = await renderer.render({
        id,
        files: [],
        args: [
          '-i',
          'b1.mp4',
          '-i',
          'voice.m4a',
          '-map',
          '0:v',
          '-map',
          '1:a',
          '-c:v',
          'libx264',
          '-c:a',
          'aac',
          '-t',
          '1',
          'out.mp4',
        ],
      });
      assert.ok((await new Response(video).arrayBuffer()).byteLength > 0);
    } finally {
      server?.close();
      await rm(root, { recursive: true, force: true });
    }
  },
);

test('the renderer refuses to measure what it is not given as files', async () => {
  const root = await mkdtemp(join(tmpdir(), 'renderer-'));
  const server = await startRenderer(0, { root: join(root, 'jobs'), font: 'font.otf' });
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  try {
    const ask = (body: unknown) =>
      fetch(`${base}/jobs/job-1/probe`, { method: 'POST', body: JSON.stringify(body) });
    assert.equal((await ask({ lengths: ['../secret'] })).status, 400);
    assert.equal((await ask({ lengths: 'b1.mp4' })).status, 400);
    assert.equal((await ask({ lengths: [], voice: '/etc/passwd' })).status, 400);
    const none = await ask({ lengths: [], voice: null });
    assert.deepEqual(await none.json(), { lengths: {}, silence: '' });
    // Told apart from the renderer failing, a refusal to measure is the renderer's own.
    const refused = await httpRenderer(() =>
      Promise.resolve(new Response('Give the files to measure.', { status: 400 })),
    )
      .probe({ id: 'job-1', files: [], lengths: [], voice: null })
      .then(
        () => null,
        (error: unknown) => error as RenderFailure,
      );
    assert.equal(refused?.kind, 'unreachable');
  } finally {
    server.close();
    await rm(root, { recursive: true, force: true });
  }
});

test('a changed spoken line pauses the make card until approved, then asks for the voiceover again for that beat', async () => {
  const made = await reel();
  const { customer } = made;
  const lines = ['Your notes are a mess.', 'Here is one place.', 'Every plan in it.'];
  const save = (said: string[]) =>
    customer.pieceSave('ada', {
      id: 'p1',
      signal: 'edited',
      brief: {
        title: 'Show the mess',
        seconds: 9,
        beats: said.map((line, i) => ({ beat: i + 1, text: `Beat ${i + 1}`, line })),
      },
      handoff: {
        hooks: [{ text: 'Your notes are lying to you' }],
        caption: 'A caption',
        script: said.join(' '),
      },
    });
  await save(lines);
  await approvePiece(customer, 'ada', 'p1');
  await upload(made, 1, 'aaaaaaaa');
  await upload(made, 3, 'cccccccc');
  await customer.pieceVoice('ada', 'p1', `${ORIGIN}/media/acme/p1/voice-aaaaaaaa.m4a`);
  const voiceOf = async () =>
    (await customer.pieceMake('p1')).steps.find((s) => s.step === 'voice')!;
  const recorded = await voiceOf();
  assert.ok(recorded.done, 'recorded for the lines as they stand');
  assert.equal(recorded.reread, undefined);
  assert.equal(recorded.does, 'Your recording is in. CMOKit puts it under the clips.');
  assert.ok(recorded.items.some((i) => i.label === 'Your recording'));

  const now = ['Your notes are a mess.', 'Here is the one place.', 'Every plan in all of it.'];
  await save(now);
  const paused = await customer.pieceMake('p1');
  const changed = now.filter((line, i) => line !== lines[i]).length;
  assert.deepEqual(paused.paused, { waiting: changed }, 'each changed line waits for approval');
  assert.equal(paused.piece.status, 'drafted');
  const shown = await customer.pieceShow('p1');
  await customer.pieceApprove('ada', 'p1', shown.piece.updated_at, [shown.changes![0]!.id]);
  assert.deepEqual(
    (await customer.pieceMake('p1')).paused,
    { waiting: changed - 1 },
    'one approved on its own, the rest still wait',
  );

  await approvePiece(customer, 'ada', 'p1');
  const voice = await voiceOf();
  assert.equal(voice.done, null, 'the recording no longer says the brief');
  assert.deepEqual(voice.reread, [2, 3]);
  assert.equal(
    voice.does,
    'Beats 2 and 3 say something new, so record the voiceover again with the teleprompter.',
  );
  assert.ok(
    !voice.items.some((i) => i.label === 'Your recording'),
    'the old recording is not offered as the voiceover',
  );
  const approved = await customer.pieceMake('p1');
  assert.equal(approved.paused, undefined, 'approved, nothing waits');
  const next = nextOf(approved);
  assert.equal(next.act, 'voice', 'the approved card leads to the voiceover first');
  assert.equal(next.label, 'Record the voiceover');
  assert.match(next.note, /^Next: beats 2 and 3 say something new, so record the voiceover again/);
  assert.equal(
    next.act === 'voice' ? next.open : undefined,
    approved.upload ?? null,
    "and opens the piece's upload page, where the teleprompter is",
  );
  const steps = stepsOf(approved);
  assert.deepEqual(steps[0], { title: 'Brief approved', done: true });
  assert.deepEqual(
    steps.find((s) => s.title === voice.title),
    { title: voice.title, done: false },
    'the voiceover shows as still to do',
  );
  await assert.rejects(customer.pieceRender('ada', 'p1', WHERE), /Record the voiceover/);

  await customer.pieceVoice('ada', 'p1', `${ORIGIN}/media/acme/p1/voice-bbbbbbbb.m4a`);
  assert.ok((await voiceOf()).done, 'recorded again for the new line');
  assert.deepEqual(
    nextOf(await customer.pieceMake('p1')),
    {
      act: 'make',
      label: 'Make the video',
      note: "Next: CMOKit puts your clips and voiceover together. The video shows here when it's ready.",
    },
    'with the voiceover recorded, the video comes next',
  );
  assert.deepEqual(
    reread({ voice: null, beats: [] }),
    [],
    'nothing to record again before a first recording',
  );
  const take = { link: 'https://media.example/v.m4a', by: 'ada', at: '2026-11-09T12:00:00Z' };
  const beats = (await customer.pieceShow('p1')).beats;
  const lineOf = (n: number) => beats[n - 1]!.line!;
  assert.deepEqual(
    reread({
      voice: { takes: [{ ...take, beats: [], script: `${lineOf(1)} ${lineOf(3)}` }] },
      beats: [
        { ...beats[0]!, line: `  ${lineOf(1)}  ` },
        beats[1]!,
        beats[2]!,
        { ...beats[2]!, beat: 4, line: '   ' },
      ],
    }),
    [2],
    'only a line the recording does not say, however it is spaced, and never a blank one',
  );
  assert.deepEqual(
    reread({ voice: { takes: [{ ...take, beats: [] }] }, beats }),
    [],
    'a recording that kept no script asks for nothing again',
  );
});

test('a replaced video is kept until every link given out to it has lapsed, then goes', () => {
  const hour = 3600;
  const now = Date.parse('2026-12-23T20:00:00Z');
  const ago = (hours: number) => new Date(now - hours * hour * 1000).toISOString();
  const swept = sweepReplaced(
    [
      { key: 'acme/p1/render-1-aaaaaaaa.mp4', at: ago(7) },
      { key: 'acme/p1/render-1-bbbbbbbb.mp4', at: ago(6) },
      { key: 'acme/p1/render-1-cccccccc.mp4', at: ago(5.9) },
    ],
    ['acme/p1/render-1-dddddddd.mp4'],
    now,
    6 * hour,
  );
  assert.deepEqual(swept.gone, ['acme/p1/render-1-aaaaaaaa.mp4', 'acme/p1/render-1-bbbbbbbb.mp4']);
  assert.deepEqual(swept.kept, [
    { key: 'acme/p1/render-1-cccccccc.mp4', at: ago(5.9) },
    { key: 'acme/p1/render-1-dddddddd.mp4', at: new Date(now).toISOString() },
  ]);
  assert.deepEqual(sweepReplaced([], [], now, 6 * hour), { kept: [], gone: [] });
});

/** An approved Reel CMOKit makes, whose beats' picks are `picks`, each a beat's option as the upload page or Claude saved it. */
async function reelOf(picks: { media: string; source: string }[]) {
  const media = mediaStore();
  const made = await readyCustomer({}, { renderer: standIn().renderer, media: media.store });
  const { customer } = made;
  await customer.pieceSave('ada', {
    signal: 'planned',
    week: '2026-W46',
    offer: 'supper',
    format: 'teaser',
    kind: 'reel',
    destination: 'https://supper.example/',
  });
  await customer.pieceSave('ada', {
    id: 'p1',
    signal: 'media',
    beats: picks.map((pick, i) => ({
      beat: i + 1,
      need: `beat ${i + 1}`,
      options: [
        option(pick.media, { source: pick.source, state: 'picked', why: 'The real thing' }),
      ],
    })),
  });
  await customer.pieceSave('ada', {
    id: 'p1',
    signal: 'drafted',
    brief: {
      title: 'Show the mess',
      seconds: picks.length * 3,
      beats: picks.map((_, i) => ({ beat: i + 1, text: `Beat ${i + 1}` })),
    },
    handoff: {
      hooks: [{ text: 'Your notes are lying to you' }],
      caption: 'A caption',
      script: 'Your notes are a mess.',
    },
  });
  await approvePiece(customer, 'ada', 'p1');
  return { ...made, media, scheduled: () => 0 };
}

// Beats whose clips are on CMOKit already: one it recorded for another piece, one uploaded for another
// piece, and a text card. A filmed beat waits for its upload.
const FILM = { media: 'film the notes app', source: 'film' };
const CARD = { media: 'Text card: One place', source: 'card' };
const RECORDED = { media: `${ORIGIN}/media/acme/p0/2-results.mp4`, source: 'screen' };
const UPLOADED = { media: `${ORIGIN}/media/acme/p0/up-6-aaaaaaaa.mp4`, source: 'own' };

test("the approved brief card's next step is the make card's: the clips still missing, then the voiceover, then the video", async () => {
  const picks = [FILM, RECORDED, UPLOADED, CARD];
  const made = await reelOf(picks);
  const { customer } = made;
  const ready = picks.flatMap((p, i) => (p === FILM ? [] : [i + 1]));
  const missing = picks.flatMap((p, i) => (p === FILM ? [i + 1] : []));
  assert.deepEqual(
    [missing, ready],
    [[1], [2, 3, 4]],
    'clips from other pieces and a card are ready',
  );

  const waiting = await customer.pieceMake('p1');
  assert.equal(waiting.next, 'clips');
  // On the server, the make card's read carries the piece's upload page, and each beat's own card on it.
  const page = await customer.pieceMake('p1', `${ORIGIN}/upload?p=p1`);
  const opened = nextOf(page);
  assert.ok(opened.act === 'clips');
  assert.equal(opened.open, page.change!.beats.find((b) => b.beat === 1)!.change);
  assert.match(String(opened.open), /beat=1$/, "it opens beat 1's own card, the first missing");
  assert.deepEqual(nextOf(waiting), {
    act: 'clips',
    label: 'Upload your clips',
    note: 'Next: upload the clip for beat 1. Beats 2 to 4 are ready.',
    open: waiting.change!.beats.find((b) => b.beat === 1)!.change,
  });
  const clips = waiting.steps.find((s) => s.step === 'clips')!;
  assert.deepEqual(
    stepsOf(waiting).find((s) => s.title.startsWith(clips.title)),
    { title: `${clips.title} · ${ready.length} of ${picks.length} ready`, done: false },
    'the clips row counts the beats ready, as the make card does',
  );
  assert.equal(
    stepsOf(waiting).findIndex((s) => s.title === 'Record the voiceover') >
      stepsOf(waiting).findIndex((s) => s.title.startsWith(clips.title)),
    true,
    'the voiceover is listed after the clips',
  );

  await upload(made, 1, 'bbbbbbbb');
  const voiced = await customer.pieceMake('p1');
  assert.equal(voiced.next, 'voice');
  const next = nextOf(voiced);
  assert.equal(next.act, 'voice', 'with every clip in, the voiceover comes next');
  assert.equal(next.label, 'Record the voiceover');
  assert.deepEqual(
    stepsOf(voiced).find((s) => s.title === clips.title),
    { title: clips.title, done: true },
    'all ready, the row is the step alone, done',
  );
});

test('the clips line names each beat still missing and each one ready, or asks for every clip when none is in', async () => {
  const several = await reelOf([FILM, CARD, FILM, CARD, CARD]);
  assert.equal(
    nextOf(await several.customer.pieceMake('p1')).note,
    'Next: upload the clips for beats 1 and 3. Beats 2, 4, and 5 are ready.',
  );
  const one = await reelOf([CARD, FILM]);
  assert.equal(
    nextOf(await one.customer.pieceMake('p1')).note,
    'Next: upload the clip for beat 2. Beat 1 is ready.',
  );
  const none = await reelOf([FILM, FILM]);
  const making = await none.customer.pieceMake('p1');
  assert.deepEqual(nextOf(making), {
    act: 'clips',
    label: 'Upload your clips',
    note: 'Next: upload a clip for each beat.',
    open: making.change!.beats[0]!.change,
  });
  assert.deepEqual(stepsOf(making)[1], { title: 'Upload your clips · 0 of 2 ready', done: false });
});

/** A stretch of speech less a tenth of a second either side, where its level is steady. */
const inner = (span: { from: number; to: number }) => [span.from + 0.1, span.to - 0.1] as const;

/** The port a local server listens on. */
function portOf(server: { address(): unknown }): number {
  const address = server.address();
  return address && typeof address === 'object' && 'port' in address ? Number(address.port) : 0;
}

/** The loudness FFmpeg's EBU R128 meter gives a file, or a stretch of it, in LUFS. */
function loudness(file: string, from?: number, to?: number): number {
  const said = spawnSync(
    'ffmpeg',
    [
      '-hide_banner',
      '-nostats',
      ...(from === undefined ? [] : ['-ss', String(from)]),
      ...(to === undefined ? [] : ['-to', String(to)]),
      '-i',
      file,
      '-vn',
      '-af',
      'ebur128=framelog=quiet',
      '-f',
      'null',
      '-',
    ],
    { encoding: 'utf8' },
  ).stderr;
  return Number([...said.matchAll(/I:\s+(-?[\d.]+) LUFS/g)].at(-1)![1]);
}

/** The level of a stretch of a file, in dB of its RMS, as astats measures it. */
function levelOf(file: string, from: number, to: number): number {
  const said = spawnSync(
    'ffmpeg',
    [
      '-hide_banner',
      '-nostats',
      '-ss',
      String(from),
      '-to',
      String(to),
      '-i',
      file,
      '-vn',
      '-af',
      'astats=measure_perchannel=none:measure_overall=RMS_level',
      '-f',
      'null',
      '-',
    ],
    { encoding: 'utf8' },
  ).stderr;
  return Number([...said.matchAll(/RMS level dB:\s+(-?[\d.]+)/g)].at(-1)![1]);
}

test(
  "a Reel whose first beat was recorded alone joins it to another Reel's take: as loud as the rest, its room no louder",
  { skip: !remote && !(ffmpeg && font) && 'no FFmpeg and font here, and no RENDERER_URL' },
  async () => {
    const root = await mkdtemp(join(tmpdir(), 'renderer-'));
    const server = remote
      ? null
      : await startRenderer(0, { root: join(root, 'jobs'), font: font! });
    const base = remote ?? `http://127.0.0.1:${portOf(server!)}`;
    try {
      const renderer = httpRenderer((_job, path, init) => fetch(`${base}${path}`, init));
      const bytes = async (args: string[]) =>
        new Uint8Array(
          await new Response(await renderer.render({ id: jobId(), files: [], args })).arrayBuffer(),
        );
      // Speech stands in as a tone whose level rises and falls through each phrase, over the room's
      // noise: phrases at their own levels, each beat's line at the band 0.2 seconds before it is said.
      const take = async (
        phrases: { from: number; to: number; level: number }[],
        length: number,
        room: number,
      ) => {
        const said = phrases
          .map((p) => `between(t,${p.from},${p.to})*${p.level}*(0.6+0.4*sin(2*PI*3*t))`)
          .join('+');
        return bytes([
          '-f',
          'lavfi',
          '-i',
          `aevalsrc=exprs='(${said})*sin(2*PI*220*t)+${room}*(2*random(0)-1)':s=48000:d=${length}`,
          '-c:a',
          'aac',
          '-b:a',
          '192k',
          '-t',
          String(length),
          'out.mp4',
        ]);
      };
      // The first Reel's take: three beats, loud, in a quiet room.
      const whole = [
        { from: 0.5, to: 2.5, level: 0.5 },
        { from: 3.4, to: 5.4, level: 0.3 },
        { from: 6.1, to: 8.1, level: 0.45 },
      ];
      // The second Reel's first beat, recorded alone: some 10 dB quieter, in a room 6 dB noisier.
      const alone = [{ from: 0.6, to: 2.8, level: 0.15 }];
      const first = await take(whole, 8.7, 0.0008);
      const retake = await take(alone, 3.4, 0.0016);

      const media = mediaStore();
      const made = await readyCustomer({}, { renderer, media: media.store });
      const { customer } = made;
      const { id: experiment } = await customer.experimentSave('ada', {
        step: 'proposed',
        hypothesis: 'Because the hook is what people stop for, we believe a question hook wins.',
        why: 'Replies quote the hook.',
      });
      const reelFor = async (hook: string) => {
        const { id } = await customer.pieceSave('ada', {
          signal: 'planned',
          week: '2026-W46',
          offer: 'supper',
          format: 'teaser',
          kind: 'reel',
          destination: 'https://supper.example/',
          experiment,
        });
        const lines = [hook, 'One place for every plan.', 'Find it in a tap.'];
        await customer.pieceSave('ada', {
          id,
          signal: 'media',
          beats: lines.map((_, i) => ({
            beat: i + 1,
            need: `Card ${i + 1}`,
            options: [
              option(`Text card: Card ${i + 1}`, { source: 'card', state: 'picked', why: 'Plain' }),
            ],
          })),
        });
        await customer.pieceSave('ada', {
          id,
          signal: 'drafted',
          brief: {
            title: hook,
            seconds: 9,
            beats: lines.map((line, i) => ({ beat: i + 1, from: i * 3, to: i * 3 + 3, line })),
          },
          handoff: { hooks: [], caption: 'A caption', script: lines.join(' ') },
        });
        await approvePiece(customer, 'ada', id);
        return id;
      };
      const one = await reelFor('Your notes are a mess.');
      const two = await reelFor('Where did that plan go?');
      const keyOne = `acme/${one}/voice-aaaaaaaa.m4a`;
      const keyTwo = `acme/${two}/voice-bbbbbbbb.m4a`;
      await media.store.put(keyOne, first.buffer);
      await media.store.put(keyTwo, retake.buffer);
      await customer.pieceVoice(
        'ada',
        one,
        `${ORIGIN}/media/${keyOne}`,
        whole.map((p) => p.from - 0.2),
      );
      await customer.pieceVoice(
        'ada',
        two,
        `${ORIGIN}/media/${keyTwo}`,
        [alone[0]!.from - 0.2],
        [1],
      );
      await customer.pieceRender('ada', two, WHERE);
      await customer.renderRun();
      const piece = (await customer.piecesList()).find((p) => p.id === two)!;
      assert.equal(piece.render!.status, 'ready', piece.render!.error ?? '');

      if (!ffmpeg) return;
      const file = join(root, 'joined.mp4');
      await writeFile(
        file,
        media.kept.get(piece.render!.videos[0]!.link.slice(`${ORIGIN}/media/`.length))!,
      );
      const inputs = { first: join(root, 'first.m4a'), retake: join(root, 'retake.m4a') };
      await writeFile(inputs.first, first);
      await writeFile(inputs.retake, retake);
      // Where the joined voice is spoken and where it is quiet, as the renderer's silencedetect finds it.
      const length = Number(
        JSON.parse(
          execFileSync('ffprobe', ['-v', 'error', '-show_format', '-of', 'json', file]).toString(),
        ).format.duration,
      );
      const quiet = silences(
        spawnSync(
          'ffmpeg',
          [
            '-hide_banner',
            '-nostats',
            '-i',
            file,
            '-vn',
            '-af',
            'silencedetect=noise=-35dB:d=0.15',
            '-f',
            'null',
            '-',
          ],
          { encoding: 'utf8' },
        ).stderr,
        length,
      );
      const said = words(quiet, length);
      assert.equal(
        said.length,
        whole.length,
        'each beat is heard, its own stretch, the join in a pause',
      );
      // The retake is raised by what it lacked of the first take's loudness, as far as a part is raised.
      const gain = Math.min(MOST_GAIN, loudness(inputs.first) - loudness(inputs.retake));
      // What the render itself does to the level, as the first take's beat 2, left as it was, shows.
      const shift = levelOf(file, ...inner(said[1]!)) - levelOf(inputs.first, ...inner(whole[1]!));
      const beat1 = levelOf(file, ...inner(said[0]!));
      const before = levelOf(inputs.retake, ...inner(alone[0]!));
      assert.ok(
        Math.abs(beat1 - (before + gain + shift)) < 1.5,
        `beat 1 at ${beat1} dB, from ${before} dB raised ${gain}, made ${shift}`,
      );
      // Its room, raised as much, is cleaned to near the first take's room.
      const atJoin = quiet.find((q) => q.from >= said[0]!.to - 0.01)!;
      const room = levelOf(file, atJoin.from + 0.02, atJoin.to - 0.02);
      const rooms = {
        first: levelOf(inputs.first, whole[0]!.to + 0.1, whole[1]!.from - 0.1),
        retake: levelOf(inputs.retake, alone[0]!.to + 0.1, 3.35),
      };
      assert.ok(room < rooms.retake + gain + shift - 10, `the join's room at ${room} dB, cleaned`);
      assert.ok(
        room < rooms.first + shift + ROOM,
        `the join's room at ${room} dB, near ${rooms.first + shift}`,
      );
    } finally {
      server?.close();
      await rm(root, { recursive: true, force: true });
    }
  },
);

/**
 * A take as a phone's browser records it on the upload page: AAC in a fragmented MP4 whose moov says
 * nothing of its length, written in short fragments, its sample entry naming two channels for its one,
 * as Safari's recorder writes it.
 */
function browserTake(mp4: Uint8Array): Uint8Array {
  const take = mp4.slice();
  const at = Buffer.from(take).indexOf('mp4a');
  assert.ok(at > 0, 'the take has an AAC sample entry');
  // After the entry's type: six reserved bytes, the data reference index and eight more reserved.
  new DataView(take.buffer).setUint16(at + 4 + 6 + 2 + 8, 2);
  return take;
}

test(
  'a take recorded in a phone browser is measured: its silences, loudness and noise floor',
  { skip: !remote && !(ffmpeg && font) && 'no FFmpeg and font here, and no RENDERER_URL' },
  async () => {
    const root = await mkdtemp(join(tmpdir(), 'renderer-'));
    const server = remote
      ? null
      : await startRenderer(0, { root: join(root, 'jobs'), font: font! });
    const base = remote ?? `http://127.0.0.1:${portOf(server!)}`;
    try {
      const renderer = httpRenderer((_job, path, init) => fetch(`${base}${path}`, init));
      // Two phrases with a long pause between them, mono, in fragments of half a second.
      const made = new Uint8Array(
        await new Response(
          await renderer.render({
            id: jobId(),
            files: [],
            args: [
              '-f',
              'lavfi',
              '-i',
              "aevalsrc=exprs='(between(t,0.5,2)+between(t,4,5.5))*0.4*sin(2*PI*220*t)+0.0005*(2*random(0)-1)':s=48000:d=6",
              '-c:a',
              'aac',
              '-ac',
              '1',
              '-movflags',
              '+frag_keyframe+empty_moov+default_base_moof',
              '-frag_duration',
              '500000',
              'out.mp4',
            ],
          }),
        ).arrayBuffer(),
      );
      const take = browserTake(made);
      const id = jobId();
      const probe = await renderer.probe({
        id,
        files: [{ name: 'voice-1.m4a', open: async () => new Response(take.slice().buffer).body! }],
        lengths: [],
        voice: null,
        voices: ['voice-1.m4a'],
      });
      const said = probe.voices?.['voice-1.m4a'];
      assert.ok(said, 'the renderer answers for the take');
      const silent = silences(said.silence, 6);
      // The pause between the phrases, 2 to 4 seconds, is heard as one silence.
      assert.ok(
        silent.some((s) => s.from < 2.2 && s.to > 3.8),
        `the pause is found: ${JSON.stringify(silent)}`,
      );
      assert.ok(said.loudness !== null, 'its loudness is measured');
      assert.ok(said.floor !== null, 'its noise floor is measured');
    } finally {
      server?.close();
      await rm(root, { recursive: true, force: true });
    }
  },
);
