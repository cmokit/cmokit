// Rendering a Reel on the server (ADR-0060), and who makes a Reel (CNT-39): the brand's default and each
// piece's switch, the make card's steps on CMOKit's way, the render from the clips kept to one video for
// each hook, and the renderer itself running FFmpeg where this machine or CI has it.

import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { putStream, UPLOAD_PART } from '../src/media.ts';
import { failureReason, ffmpegArgs, httpRenderer, RenderFailure, rendererOf, renderJobs, renderPrint, wrap, type Renderer } from '../src/render.ts';
import { onward } from '../apps/make/view.ts';
import { startRenderer } from '../renderer/server.ts';
import { TOOLS } from '../src/tools.ts';
import { approvePiece, mediaStore, readyCustomer } from './fixtures.ts';

const ORIGIN = 'https://app.example';
const WHERE = { brand: 'acme', origin: ORIGIN };
const option = (media: string, extra: Record<string, unknown> = {}) => ({ media, source: 'own', state: 'option', ...extra });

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

test('the arguments fill each clip to the frame, draw text from files, join the beats and keep only the voice', () => {
  const args = ffmpegArgs([{ clip: 'b1.mov', seconds: 2.5, lines: ['t1-1.txt'] }, { clip: null, seconds: 3, lines: [] }], 'voice.m4a');
  assert.deepEqual(args.slice(0, 2), ['-i', 'b1.mov']);
  assert.ok(args.includes('color=c=0x111111:s=1080x1920:r=30:d=3'), 'a text card is a plain frame');
  const graph = args[args.indexOf('-filter_complex') + 1]!;
  assert.match(graph, /scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920/);
  assert.match(graph, /textfile=t1-1\.txt:expansion=none/, 'text is read from a file, never written into the arguments');
  assert.match(graph, /concat=n=2:v=1:a=0\[v\]/);
  assert.match(graph, /\[2:a\]aresample=48000.*atrim=duration=5\.5\[a\]/, 'the voice is cut or padded to the Reel');
  assert.deepEqual(args.slice(-3), ['-t', '5.5', 'out.mp4']);
  const silent = ffmpegArgs([{ clip: null, seconds: 1, lines: [] }], null);
  assert.ok(silent.includes('anullsrc=r=48000:cl=stereo'), 'no voice is silence');
  assert.throws(() => ffmpegArgs([], null), /at least one beat/);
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
  assert.equal(render.render!.error, 'CMOKit couldn\'t put it together. Tell Claude, who can see what went wrong.');
  assert.equal(render.render!.detail, 'the container is gone', 'what went wrong is kept for Claude');
  assert.equal(render.does, `It did not render. ${render.render!.error}`);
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
const ffmpeg = spawnSync('ffmpeg', ['-version']).status === 0;
const font = (() => {
  try { return execFileSync('fc-match', ['-f', '%{file}', 'Inter:style=Bold']).toString().trim() || null; } catch { return null; }
})();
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

test('a failed render says why in plain words: the clip or voiceover FFmpeg could not read, by its beat', async () => {
  const made = await reel();
  await upload(made, 1, 'aaaaaaaa');
  await upload(made, 3, 'cccccccc');
  await made.media.store.put('acme/p1/voice-vvvvvvvv.m4a', new TextEncoder().encode('voice').buffer as ArrayBuffer);
  await made.customer.pieceVoice('ada', 'p1', `${ORIGIN}/media/acme/p1/voice-vvvvvvvv.m4a`);
  const [piece] = await made.customer.piecesList();
  const jobs = renderJobs(piece!);
  assert.ok(Array.isArray(jobs));
  const { inputs } = jobs[0]!;
  assert.ok(inputs.some((i) => i.beat === null) && inputs.some((i) => i.beat !== null), 'clips and a voiceover');
  for (const input of inputs) {
    const reason = failureReason(new RenderFailure('ffmpeg', `[in#1 @ 0x1] Error opening input: Invalid data found when processing input\nError opening input file ${input.name}.\nError opening input files: Invalid data found when processing input`), inputs);
    assert.equal(reason, input.beat === null
      ? 'Your voiceover couldn\'t be read. Record it again on the upload page.'
      : `Beat ${input.beat}'s clip couldn't be read. Upload it again on the upload page.`);
  }
  // A name that only starts like an input's is not that input.
  const first = inputs.find((i) => i.beat !== null)!;
  assert.equal(failureReason(new RenderFailure('ffmpeg', `x${first.name}x: No such file`), inputs), 'CMOKit couldn\'t put it together. Tell Claude, who can see what went wrong.');
  assert.equal(failureReason(new RenderFailure('timeout', 'FFmpeg stopped (SIGKILL).'), inputs), 'It took too long to make. Make it again, or ask Claude to shorten it.');
  assert.equal(failureReason(new RenderFailure('unreachable', 'fetch failed'), inputs), 'CMOKit\'s video maker didn\'t respond. Make it again in a few minutes.');
});

test('a clip FFmpeg cannot read fails the render on the renderer, naming its beat, and Next stays off', { skip: !remote && !(ffmpeg && font) && 'no FFmpeg and font here, and no RENDERER_URL' }, async () => {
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
    assert.equal(render.render!.error, `Beat ${broken}'s clip couldn't be read. Upload it again on the upload page.`, render.render!.detail ?? '');
    assert.equal(onward(render), false);
  } finally {
    server?.close();
    await rm(root, { recursive: true, force: true });
  }
});
