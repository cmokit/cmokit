// Rendering a Reel on the server (ADR-0060), and who makes a Reel (CNT-39): the brand's default and each
// piece's switch, the make card's steps on CMOKit's way, the render from the clips kept to one video for
// each hook, and the renderer itself running FFmpeg where this machine or CI has it.

import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { putStream, UPLOAD_PART } from '../src/media.ts';
import { COVERED, ffmpegArgs, HEIGHT, httpRenderer, layout, RenderFailure, rendererOf, renderJobs, renderPrint, WIDTH, wrap, type Renderer } from '../src/render.ts';
import { onward } from '../apps/make/view.ts';
import { startRenderer } from '../renderer/server.ts';
import { TOOLS } from '../src/tools.ts';
import { approvePiece, mediaStore, readyCustomer } from './fixtures.ts';

const ORIGIN = 'https://app.example';
const WHERE = { brand: 'acme', origin: ORIGIN };
const option = (media: string, extra: Record<string, unknown> = {}) => ({ media, source: 'own', state: 'option', ...extra });

// FFmpeg and Inter Bold, where this machine has them.
const ffmpeg = spawnSync('ffmpeg', ['-version']).status === 0;
const font = (() => {
  try { return execFileSync('fc-match', ['-f', '%{file}', 'Inter:style=Bold']).toString().trim() || null; } catch { return null; }
})();

/** A renderer that answers the bytes of every file it was sent, joined, and counts its jobs. */
function standIn(fail?: string) {
  const jobs: { id: string; names: string[]; args: string[] }[] = [];
  const renderer: Renderer = {
    async render({ id, files, args }) {
      if (fail) throw new Error(fail);
      const bytes: Uint8Array[] = [];
      for (const file of files) bytes.push(new Uint8Array(await new Response(await file.open()).arrayBuffer()));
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
  const made = await readyCustomer({}, { ...(renders.renderer ? { renderer: renders.renderer, media: media.store } : {}), schedule: () => { scheduled += 1; } });
  const { customer } = made;
  await customer.pieceSave('ada', { signal: 'planned', week: '2026-W46', offer: 'supper', format: 'teaser', kind: 'reel', destination: 'https://supper.example/' });
  await customer.pieceSave('ada', {
    id: 'p1', signal: 'media', beats: [
      { beat: 1, need: 'the messy notes app', options: [option('film the notes app', { source: 'film', state: 'picked', why: 'The real thing' })] },
      { beat: 2, need: 'the promise', options: [option('Text card: One place', { source: 'card', state: 'picked', why: 'The real thing' })] },
      { beat: 3, need: 'the plan card', options: [option('screen recording of the plan', { source: 'screen', state: 'picked', why: 'The real thing' })] },
    ],
  });
  await customer.pieceSave('ada', {
    id: 'p1', signal: 'drafted', brief: { title: 'Show the mess', seconds: 9, beats: [{ beat: 1, text: 'My week' }, { beat: 2, text: 'One place for every plan' }] } as never,
    handoff: { hooks: [{ text: 'Your notes are lying to you' }, { text: 'Stop planning in five apps' }], caption: 'A caption', script: 'Your notes are a mess.' } as never,
  });
  await approvePiece(customer, 'ada', 'p1');
  return { ...made, media, scheduled: () => scheduled };
}

/** Uploads a beat's clip as the upload page does: the file in the store, its link on the beat. */
async function upload(made: Awaited<ReturnType<typeof reel>>, beat: number, name: string, bytes = `clip ${beat}`) {
  const key = `acme/p1/up-${beat}-${name}.mp4`;
  await made.media.store.put(key, new TextEncoder().encode(bytes).buffer as ArrayBuffer);
  return made.customer.pieceUpload('ada', 'p1', beat, `${ORIGIN}/media/${key}`);
}

test('on-screen text wraps between words, and a word too long for a line is broken', () => {
  assert.deepEqual(wrap('Your notes are lying to you about the week'), ['Your notes are lying', 'to you about the week']);
  assert.deepEqual(wrap('a\nb'), ['a', 'b']);
  assert.deepEqual(wrap('abcdefghij', 4), ['abcd', 'efgh', 'ij']);
  assert.deepEqual(wrap('   '), []);
});

test('the arguments place each beat as its layout says, draw text from files, join the beats and keep only the voice', () => {
  const args = ffmpegArgs([
    { clip: 'b1.mov', seconds: 2.5, lines: ['t1-1.txt', 't1-2.txt'] },
    { clip: 'b2.mov', seconds: 1, lines: [] },
    { clip: null, seconds: 3, lines: ['t3-1.txt'] },
  ], 'voice.m4a');
  assert.deepEqual(args.slice(0, 4), ['-i', 'b1.mov', '-i', 'b2.mov']);
  assert.ok(args.includes('color=c=0x111111:s=1080x1920:r=30:d=3'), 'a text card is a plain frame');
  const graph = args[args.indexOf('-filter_complex') + 1]!;
  const [first, second, third] = graph.split(';');
  // A clip with text is fitted whole into the band below its text, and its lines are drawn where the layout puts them.
  const withText = layout(2, false);
  assert.match(first!, new RegExp(`scale=1080:${withText.clip!.height}:force_original_aspect_ratio=decrease`));
  assert.match(first!, new RegExp(`pad=1080:1920:\\(ow-iw\\)/2:${withText.clip!.top}\\+`));
  assert.deepEqual([...first!.matchAll(/:y=(\d+)/g)].map((m) => Number(m[1])), withText.tops);
  // A clip with no text fills the frame.
  assert.match(second!, /scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920/);
  assert.doesNotMatch(second!, /drawtext/);
  assert.deepEqual([...third!.matchAll(/:y=(\d+)/g)].map((m) => Number(m[1])), layout(1, true).tops);
  assert.match(graph, /textfile=t1-1\.txt:expansion=none/, 'text is read from a file, never written into the arguments');
  assert.match(graph, /concat=n=3:v=1:a=0\[v\]/);
  assert.match(graph, /\[3:a\]aresample=48000.*atrim=duration=6\.5\[a\]/, 'the voice is cut or padded to the Reel');
  assert.deepEqual(args.slice(-3), ['-t', '6.5', 'out.mp4']);
  const silent = ffmpegArgs([{ clip: null, seconds: 1, lines: [] }], null);
  assert.ok(silent.includes('anullsrc=r=48000:cl=stereo'), 'no voice is silence');
  assert.throws(() => ffmpegArgs([], null), /at least one beat/);
});

test('a clip\'s text sits under the part of the frame Instagram covers, and the clip below it, however many lines it has', () => {
  for (const text of [
    'Stop planning in five apps',
    'Your notes are lying to you about the week',
    'If you make your own content, you probably know what you want to say, and who it is for, and why it matters.',
  ]) {
    const lines = wrap(text).length;
    const { size, tops, clip } = layout(lines, false);
    assert.equal(tops.length, lines, text);
    assert.ok(tops[0]! >= COVERED, `the first line starts below the covered top: ${text}`);
    for (let i = 1; i < lines; i++) assert.ok(tops[i]! - tops[i - 1]! >= size, `lines do not overlap: ${text}`);
    assert.ok(clip, `a clip with text is fitted, not filled: ${text}`);
    assert.ok(tops.at(-1)! + size <= clip.top, `the last line ends above the clip: ${text}`);
    assert.equal(clip.top + clip.height, HEIGHT, `the clip's band runs to the foot of the frame: ${text}`);
  }
  const short = layout(wrap('Stop planning in five apps').length, false).clip!;
  const long = layout(wrap('That means learning ads, structuring campaigns so they perform, and tagging every link.').length, false).clip!;
  assert.ok(long.height < short.height, 'more lines leave the clip less of the frame');
  assert.deepEqual(layout(0, false).clip, null, 'a clip with no text fills the frame');
  assert.deepEqual(layout(0, false).tops, []);
});

test('a text card\'s lines are centred in the frame, and it has no clip', () => {
  for (const text of ['The waitlist is at example.com', 'Join the waitlist and tell a friend who makes their own Reels too']) {
    const { tops, clip } = layout(wrap(text).length, true);
    assert.equal(clip, null);
    assert.ok(tops.length >= 2, text);
    const step = tops[1]! - tops[0]!;
    const middle = (tops[0]! + tops.at(-1)! + step) / 2;
    assert.ok(Math.abs(middle - HEIGHT / 2) <= 1, `centred: ${text}`);
  }
});

test('rendered, a clip with text shows whole below its text, with nothing of it behind the text', { skip: !(ffmpeg && font) && 'no FFmpeg and font here' }, async () => {
  const dir = await mkdtemp(join(tmpdir(), 'layout-'));
  try {
    const [w, h] = [600, 1300];
    execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', `color=c=white:s=${w}x${h}:r=30:d=1`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', join(dir, 'clip.mp4')]);
    await symlink(font!, join(dir, 'font.otf'));
    const lines = wrap('Your notes are lying to you about the week');
    await Promise.all(lines.map((line, i) => writeFile(join(dir, `t${i}.txt`), line)));
    execFileSync('ffmpeg', ['-v', 'error', ...ffmpegArgs([{ clip: 'clip.mp4', seconds: 1, lines: lines.map((_, i) => `t${i}.txt`) }], null)], { cwd: dir });
    const frame = execFileSync('ffmpeg', ['-v', 'error', '-i', join(dir, 'out.mp4'), '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'gray', '-'], { maxBuffer: WIDTH * HEIGHT * 2 });
    assert.equal(frame.length, WIDTH * HEIGHT);
    const at = (x: number, y: number) => frame[y * WIDTH + x]!;
    const { size, tops, clip } = layout(lines.length, false);
    // The clip, fitted whole: as wide as its band lets it be, centred, from the band's top to the frame's foot.
    const scale = Math.min(WIDTH / w, clip!.height / h);
    const left = Math.round((WIDTH - w * scale) / 2);
    const middle = WIDTH / 2;
    for (let y = clip!.top + 4; y < HEIGHT - 4; y += 16) assert.ok(at(middle, y) > 200, `the clip shows at row ${y}`);
    for (let y = clip!.top + 4; y < HEIGHT - 4; y += 64) {
      assert.ok(at(left + 4, y) > 200, `the clip's left edge shows at row ${y}`);
      assert.ok(at(left - 4, y) < 60, `nothing is cropped or stretched beyond it at row ${y}`);
    }
    // Above the clip, outside the text, the frame is dark: none of the clip is behind the text.
    for (let y = 0; y < tops[0]!; y += 8) assert.ok(at(middle, y) < 60, `dark above the text at row ${y}`);
    for (let y = tops.at(-1)! + Math.round(size * 1.6); y < clip!.top - 4; y += 2) assert.ok(at(middle, y) < 60, `dark between the text and the clip at row ${y}`);
    for (let y = 0; y < clip!.top - 4; y += 8) assert.ok(at(4, y) < 60, `dark at the edge beside the text at row ${y}`);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('a big video is kept in parts, and a small one whole', async () => {
  const { store, kept, types } = mediaStore();
  const big = new Uint8Array(UPLOAD_PART * 2 + 5).fill(7);
  assert.equal(await putStream(store, 'acme/p1/render-1-aaaaaaaa.mp4', new Response(big).body!, 'video/mp4'), big.byteLength);
  assert.equal(kept.get('acme/p1/render-1-aaaaaaaa.mp4')!.byteLength, big.byteLength);
  assert.equal(types.get('acme/p1/render-1-aaaaaaaa.mp4'), 'video/mp4');
  assert.equal(await putStream(store, 'acme/p1/render-2-aaaaaaaa.mp4', new Response(new Uint8Array(3)).body!, 'video/mp4'), 3);
});

test('a brand\'s Reels are CMOKit\'s to make where the server renders, and each switches in one tap', async () => {
  const made = await reel();
  const { customer } = made;
  assert.deepEqual(await customer.brandMaker(), { maker: 'cmokit', chosen: false, renders: true }, 'unanswered, CMOKit makes them');
  let making = await customer.pieceMake('p1', `${ORIGIN}/upload?b=acme&p=p1`);
  assert.equal(making.maker, 'cmokit');
  assert.deepEqual(making.steps.map((s) => s.step), ['clips', 'voice', 'render', 'post']);
  const clips = making.steps[0]!;
  assert.equal(clips.title, 'Upload your clips');
  assert.deepEqual(clips.beats!.map((b) => [b.beat, b.ready, b.upload ?? false]), [[1, false, true], [2, true, false], [3, false, true]]);
  assert.equal(making.steps[2]!.render!.can, false, 'not until every clip is uploaded');
  await assert.rejects(customer.pieceStep('ada', 'p1', 'clips', 1), /Upload beat 1's clip on the upload page/);
  await assert.rejects(customer.pieceRender('ada', 'p1', WHERE), /Beats 1, 3 have no clip on CMOKit yet/);

  // Switching keeps what was uploaded.
  await upload(made, 1, 'aaaaaaaa');
  making = await customer.pieceMaker('ada', 'p1', 'edits');
  assert.equal(making.maker, 'edits');
  assert.deepEqual(making.steps.map((s) => s.step), ['clips', 'build', 'voice', 'hooks', 'post'], 'the Edits steps, as before');
  assert.deepEqual(making.steps[0]!.beats!.map((b) => [b.beat, b.how, b.ready]), [[1, 'uploaded', true], [2, 'card', true], [3, 'screen', false]]);
  await assert.rejects(customer.pieceRender('ada', 'p1', WHERE), /made in Edits/);
  making = await customer.pieceMaker('ada', 'p1', 'cmokit');
  assert.deepEqual(making.steps[0]!.beats!.map((b) => b.ready), [true, true, false]);
  const signals = await customer.signals('p1');
  assert.deepEqual(signals.filter((s) => 'maker' in s.data).map((s) => s.data.maker), ['edits', 'cmokit']);

  // The brand's default changes for every Reel not switched.
  assert.deepEqual(await customer.brandMaker('edits'), { maker: 'edits', chosen: true, renders: true });
  assert.equal((await customer.pieceMake('p1')).maker, 'cmokit', 'a piece switched keeps its own');
  await assert.rejects(customer.brandMaker('someone'), /maker must be one of cmokit, edits/);
  const tool = TOOLS.find((t) => t.name === 'brand_maker')!;
  for (const left of [null, '']) assert.equal((await tool.call({ maker: left }, { customer } as never) as { maker: string }).maker, 'edits', 'a maker sent empty reads it');
});

test('a Reel switched to CMOKit stays CMOKit\'s, through a saved brief and a change to the brand\'s default', async () => {
  const { customer } = await reel();
  assert.equal((await customer.pieceMaker('ada', 'p1', 'cmokit')).maker, 'cmokit', 'already the brand\'s default');
  const shown = await customer.pieceShow('p1');
  await customer.pieceSave('ada', { id: 'p1', signal: 'edited', brief: { title: 'A new title', seconds: shown.brief!.seconds ?? 12 } });
  assert.equal((await customer.piecesList({})).find((p) => p.id === 'p1')!.maker, 'cmokit', 'a saved brief keeps who makes it');
  await customer.brandMaker('edits');
  await approvePiece(customer, 'ada', 'p1');
  assert.equal((await customer.pieceMake('p1')).maker, 'cmokit', 'the person\'s choice outlasts the default');
});

test('a server that does not render makes every Reel in Edits, with no switch', async () => {
  const { customer } = await reel({});
  assert.deepEqual(await customer.brandMaker(), { maker: 'edits', chosen: false, renders: false });
  await assert.rejects(customer.brandMaker('cmokit'), /does not render Reels/);
  const making = await customer.pieceMake('p1');
  assert.equal(making.maker, undefined, 'no switch on the card');
  assert.equal(making.steps.find((s) => s.step === 'render'), undefined);
  await assert.rejects(customer.pieceMaker('ada', 'p1', 'cmokit'), /does not render Reels/);
  await assert.rejects(customer.pieceRender('ada', 'p1', WHERE), /does not render Reels/);
});

test('CMOKit renders one video for each hook from the clips kept, and keeps it with the brand\'s clips', async () => {
  const { renderer, jobs } = standIn();
  const made = await reel({ renderer });
  const { customer, media } = made;
  await upload(made, 1, 'aaaaaaaa');
  await upload(made, 3, 'cccccccc');
  let making = await customer.pieceMake('p1');
  assert.equal(making.steps.find((s) => s.step === 'render')!.render!.can, false, 'not until the voiceover is recorded or skipped');
  await assert.rejects(customer.pieceRender('ada', 'p1', WHERE), /Record the voiceover on the upload page first/);
  making = await customer.pieceStep('ada', 'p1', 'voice');
  assert.equal(making.steps.find((s) => s.step === 'render')!.render!.can, true);

  making = await customer.pieceRender('ada', 'p1', WHERE);
  assert.equal(made.scheduled(), 1, 'the render runs after the call answers');
  assert.equal(making.steps.find((s) => s.step === 'render')!.render!.status, 'queued');
  await customer.pieceRender('ada', 'p1', WHERE);
  assert.equal(made.scheduled(), 1, 'a render waiting is not asked for twice');

  assert.equal(await customer.renderRun(), 1);
  assert.equal(jobs.length, 2, 'one job for each hook');
  assert.deepEqual(jobs[0]!.names, ['b1.mp4', 'b3.mp4', 't1-1.txt', 't1-2.txt', 't2-1.txt', 't2-2.txt'], 'beat 1 shows the hook, not its own text');
  const piece = (await customer.piecesList())[0]!;
  assert.equal(piece.render!.status, 'ready');
  assert.equal(piece.render!.by, 'ada');
  assert.deepEqual(piece.render!.videos.map((v) => v.hook), [1, 2]);
  for (const video of piece.render!.videos) {
    assert.match(video.link, /^https:\/\/app\.example\/media\/acme\/p1\/render-[12]-[a-z0-9]{8}\.mp4$/);
    const key = video.link.slice(`${ORIGIN}/media/`.length);
    assert.equal(media.kept.get(key)!.byteLength, video.bytes);
    assert.equal(media.types.get(key), 'video/mp4');
  }
  making = await customer.pieceMake('p1');
  const render = making.steps.find((s) => s.step === 'render')!;
  assert.equal(render.render!.status, 'ready');
  assert.ok(render.done);
  assert.equal(onward(render), true, 'Next goes on once the video is made');
  assert.deepEqual(render.render!.videos.map((v) => v.text), ['Your notes are lying to you', 'Stop planning in five apps']);
  assert.equal(render.render!.edits.length, 3, 'the three steps to finish it in Edits');
  assert.equal(making.next, 'post');
  await assert.rejects(customer.pieceStep('ada', 'p1', 'render'), /Tap Make it/);

  // A new clip leaves the video out of date; made again, the old videos go.
  const before = piece.render!.videos.map((v) => v.link.slice(`${ORIGIN}/media/`.length));
  await upload(made, 3, 'dddddddd');
  assert.equal((await customer.pieceMake('p1')).steps.find((s) => s.step === 'render')!.render!.status, 'stale');
  await customer.pieceRender('ada', 'p1', WHERE);
  await customer.renderRun();
  for (const key of before) assert.equal(media.kept.has(key), false);
  assert.equal((await customer.pieceMake('p1')).steps.find((s) => s.step === 'render')!.render!.status, 'ready');
  assert.equal(renderPrint((await customer.piecesList())[0]!), (await customer.piecesList())[0]!.render!.print);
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
    return approve.call({ id: 'p1', seen: shown.piece.updated_at, ...(accept ? { accept } : {}) }, { person: 'ada', base: '', customer: customer as never, media: WHERE } as never) as ReturnType<typeof customer.pieceShow>;
  };
  const edit = (text: string, caption = 'A caption') => customer.pieceSave('ada', {
    id: 'p1', signal: 'edited', brief: { title: 'Wheel night', seconds: 9, beats: [{ beat: 1, text: 'My week' }, { beat: 2, text }] } as never,
    handoff: { hooks: [{ text: 'Your notes are lying to you' }, { text: 'Stop planning in five apps' }], caption, script: 'Your notes are a mess.' } as never,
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
  assert.equal(render.render!.error, 'Something went wrong while making it.');
  assert.match(render.does, /^It did not render\. Something went wrong while making it\. Make it again/);
  assert.equal(render.render!.detail, 'the container is gone', 'what went wrong is kept for Claude');
  assert.equal(onward(render), false, 'Next stays off while there is no video');

  // A render whose run stopped partway is run again once it has been too long.
  await customer.pieceRender('ada', 'p1', WHERE);
  const [piece] = await customer.piecesList();
  made.sql.all('UPDATE pieces SET record = ? WHERE id = ?', JSON.stringify({ ...piece, render: { ...piece!.render, status: 'rendering', started: piece!.render!.at } }), 'p1');
  const asked = made.scheduled();
  await customer.pieceMake('p1');
  assert.equal(made.scheduled(), asked, 'not while it may still be running');
  later(21 * 60_000);
  await customer.pieceMake('p1');
  assert.equal(made.scheduled(), asked + 1);
});

test('a Reel whose beats have no clips kept cannot be rendered yet', () => {
  const piece = {
    id: 'p1', kind: 'reel', brief: null, handoff: null, voice: null,
    beats: [{ beat: 1, seconds: null, need: null, text: null, line: null, options: [option('film it', { source: 'film', state: 'picked' })] }],
  } as never;
  assert.deepEqual(renderJobs(piece), { problem: 'Beat 1 has no clip on CMOKit yet. Upload it on the upload page first.' });
  assert.equal(renderPrint(piece), null);
});

// The renderer itself, on the FFmpeg this machine has, or in its container image on CI (RENDERER_URL).
const remote = process.env.RENDERER_URL;

test('the renderer makes a 1080 by 1920 MP4 of a Reel from its clips, text and voice', { skip: !remote && !(ffmpeg && font) && 'no FFmpeg and font here, and no RENDERER_URL' }, async () => {
  const root = await mkdtemp(join(tmpdir(), 'renderer-'));
  const server = remote ? null : await startRenderer(0, { root: join(root, 'jobs'), font: font! });
  const base = remote ?? `http://127.0.0.1:${(server!.address() as { port: number }).port}`;
  try {
    const renderer = httpRenderer((_job, path, init) => fetch(`${base}${path}`, init));
    const bytes = async (args: string[]) => new Uint8Array(await new Response(await renderer.render({ id: `make-${Math.random().toString(36).slice(2, 10)}`, files: [], args })).arrayBuffer());
    // A landscape clip and a voiceover, made by the renderer itself.
    const clip = await bytes(['-f', 'lavfi', '-i', 'testsrc2=s=640x360:r=30:d=4', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-t', '4', 'out.mp4']);
    const voice = await bytes(['-f', 'lavfi', '-i', 'sine=frequency=440:duration=6', '-c:a', 'aac', '-t', '6', 'out.mp4']);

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
    const video = made.media.kept.get(piece!.render!.videos[0]!.link.slice(`${ORIGIN}/media/`.length))!;
    const file = join(root, 'video.mp4');
    await (await import('node:fs/promises')).writeFile(file, video);
    const probe = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', file]).toString()) as {
      streams: { codec_type: string; codec_name: string; width?: number; height?: number }[]; format: { duration: string };
    };
    const picture = probe.streams.find((s) => s.codec_type === 'video')!;
    assert.deepEqual([picture.codec_name, picture.width, picture.height], ['h264', 1080, 1920]);
    assert.equal(probe.streams.find((s) => s.codec_type === 'audio')!.codec_name, 'aac');
    assert.ok(Math.abs(Number(probe.format.duration) - 9) < 0.2, `9 seconds, three beats of 3: ${probe.format.duration}`);
  } finally {
    server?.close();
    await rm(root, { recursive: true, force: true });
  }
});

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

test('the renderer\'s answers tell its own failure from FFmpeg\'s, and FFmpeg running out of time', async () => {
  const failing = (answer: () => Promise<Response>) => httpRenderer(() => answer()).render({ id: 'job-1', files: [], args: ['out.mp4'] })
    .then(() => assert.fail('it should fail'), (error: unknown) => error as RenderFailure);
  assert.equal((await failing(async () => { throw new TypeError('fetch failed'); })).kind, 'unreachable');
  assert.equal((await failing(async () => new Response('Container is not running', { status: 503 }))).kind, 'unreachable');
  assert.equal((await failing(async () => new Response('Internal error', { status: 500 }))).kind, 'unreachable');
  const ffmpegSaid = await failing(async () => new Response('b2.mp4: Invalid data found when processing input', { status: 422 }));
  assert.deepEqual([ffmpegSaid.kind, ffmpegSaid.detail], ['ffmpeg', 'The renderer did not render it: 422 b2.mp4: Invalid data found when processing input']);
  assert.equal((await failing(async () => new Response('FFmpeg stopped (SIGKILL).', { status: 504 }))).kind, 'timeout');
});

test('a clip FFmpeg cannot read fails the render on the renderer, which keeps what FFmpeg said, and Next stays off', { skip: !remote && !(ffmpeg && font) && 'no FFmpeg and font here, and no RENDERER_URL' }, async () => {
  const root = await mkdtemp(join(tmpdir(), 'renderer-'));
  const server = remote ? null : await startRenderer(0, { root: join(root, 'jobs'), font: font! });
  const base = remote ?? `http://127.0.0.1:${(server!.address() as { port: number }).port}`;
  try {
    const renderer = httpRenderer((_job, path, init) => fetch(`${base}${path}`, init));
    const clip = new Uint8Array(await new Response(await renderer.render({
      id: `make-${Math.random().toString(36).slice(2, 10)}`, files: [],
      args: ['-f', 'lavfi', '-i', 'testsrc2=s=640x360:r=30:d=4', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-t', '4', 'out.mp4'],
    })).arrayBuffer());
    const made = await reel({ renderer });
    // Beats 1 and 3 have clips; one of them, picked at random, is not a video at all.
    const broken = Math.random() < 0.5 ? 1 : 3;
    for (const [beat, name] of [[1, 'aaaaaaaa'], [3, 'cccccccc']] as const) {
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
    assert.match(render.render!.detail ?? '', /did not render it: 422 /, render.render!.detail ?? '');
    assert.equal(onward(render), false);
  } finally {
    server?.close();
    await rm(root, { recursive: true, force: true });
  }
});
