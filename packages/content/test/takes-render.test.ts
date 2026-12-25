// A voiceover joined from takes, as a render job carries it (ADR-0091): which take gives each part and
// where in it, the FFmpeg graph that cuts, matches, cleans and crossfades the parts, and the voice a
// job has none of yet. Every expectation is worked out from the inputs.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  beatLengths,
  CROSSFADE,
  joined,
  kept,
  pauses,
  silences,
  speedOf,
  spoken,
  trimmed,
  type Run,
  type Slice,
} from '../src/pace.ts';
import type { Piece } from '../src/customer.ts';
import {
  ffmpegArgs,
  fileOf,
  httpRenderer,
  paced,
  renderJobs,
  type BeatSpec,
} from '../src/render.ts';

const round = (n: number) => Math.round(n * 1000) / 1000;
const graphOf = (args: string[]) => args[args.indexOf('-filter_complex') + 1]!.split(';');
const sources = (args: string[]) => args.flatMap((a, i) => (a === '-i' ? [args[i + 1]!] : []));

const beats: BeatSpec[] = [
  { clip: 'b1.mp4', seconds: 3, lines: [] },
  { clip: null, seconds: 4, lines: [] },
];
const total = round(beats.reduce((sum, b) => sum + b.seconds, 0));

test('each take is cut, matched, cleaned where its room is louder, and crossfaded into the next', () => {
  const parts: Slice[] = [
    { file: 'voice-1.m4a', from: 0.2, to: 3.9, gain: 7.5, clean: -55 },
    { file: 'voice-2.m4a', from: 4.35, to: 9.1, gain: 0, clean: null },
    { file: 'voice-3.m4a', from: 1.05, to: null, gain: -2.25, clean: null },
  ];
  const args = ffmpegArgs(beats, { parts });
  // The takes come after the beats' inputs, in the order they are heard.
  assert.deepEqual(
    sources(args).slice(beats.length),
    parts.map((p) => p.file),
  );
  const graph = graphOf(args);
  for (const [k, p] of parts.entries()) {
    const cut = `atrim=start=${p.from}${p.to === null ? '' : `:end=${p.to}`}`;
    const clean = p.clean === null ? '' : `,highpass=f=90,afftdn=nr=20:nf=${p.clean}`;
    assert.ok(
      graph.includes(
        `[${beats.length + k}:a]${cut},asetpts=N/SR/TB,volume=${p.gain}dB${clean},aresample=48000,aformat=channel_layouts=stereo[p${k}]`,
      ),
      `part ${k + 1}`,
    );
  }
  // One crossfade for each join, each from what the joins before it made.
  const fades = graph.filter((f) => f.includes('acrossfade'));
  assert.deepEqual(fades, [
    `[p0][p1]acrossfade=d=${CROSSFADE}:c1=qsin:c2=qsin[j1]`,
    `[j1][p2]acrossfade=d=${CROSSFADE}:c1=qsin:c2=qsin[j2]`,
  ]);
  assert.equal(graph.at(-1), `[j${parts.length - 1}]apad,atrim=duration=${total}[a]`);

  // Its kept parts, for the tight cut, are selected from the joined voice.
  const keep = [
    { from: 0, to: 2 },
    { from: 3, to: 6 },
  ];
  assert.match(
    graphOf(ffmpegArgs(beats, { parts, keep })).at(-1)!,
    /^\[j2\]aselect='between.*',asetpts=N\/SR\/TB,apad,atrim=duration=7\[a\]$/,
  );
  // One part is played on its own, with no crossfade.
  const one = graphOf(ffmpegArgs(beats, { parts: parts.slice(0, 1) }));
  assert.equal(one.filter((f) => f.includes('acrossfade')).length, 0);
  assert.equal(one.at(-1), `[p0]apad,atrim=duration=${total}[a]`);
});

test('a voice of one file plays it whole, and a Reel with none is silent', () => {
  const file = ffmpegArgs(beats, { file: 'voice.m4a' });
  assert.deepEqual(sources(file).slice(beats.length), ['voice.m4a']);
  assert.equal(
    graphOf(file).at(-1),
    `[${beats.length}:a]aresample=48000,aformat=channel_layouts=stereo,apad,atrim=duration=${total}[a]`,
  );
  for (const none of [null, { parts: [] }]) {
    const silent = ffmpegArgs(beats, none);
    const at = silent.lastIndexOf('-i');
    assert.deepEqual(silent.slice(at - 2, at + 2), [
      '-f',
      'lavfi',
      '-i',
      'anullsrc=r=48000:cl=stereo',
    ]);
    assert.equal(graphOf(silent).at(-1), `[${beats.length}:a]atrim=duration=${total}[a]`);
  }
});

/** A take of some seconds measured as the renderer says it: its silences, loudness and noise floor. */
function said(length: number, silent: [number, number][], loudness: number, floor: number) {
  const silence = [
    ...silent.flatMap(([from, to]) => [`silence_start: ${from}`, `silence_end: ${to}`]),
    `size=N/A time=00:00:${String(length).padStart(5, '0')}`,
  ].join('\n');
  return { silence, loudness, floor };
}

test('measured, the joined voice sets the beats as one take would; unmeasured, the takes play whole', () => {
  const runs: Run[] = [
    { file: 'voice-1.m4a', starts: [0.2], end: null, first: true },
    { file: 'voice-2.m4a', starts: [3.1], end: null, first: false },
  ];
  const one = said(
    4.2,
    [
      [0, 0.4],
      [3.6, 4.2],
    ],
    -24,
    -50,
  );
  const two = said(
    8.4,
    [
      [0, 0.3],
      [2.6, 3.4],
      [7.9, 8.4],
    ],
    -16,
    -62,
  );
  const probe = {
    // The first take's length comes from what the renderer read, the second's from its lengths.
    lengths: { 'b1.mp4': 9, 'voice-2.m4a': 8.4 },
    silence: '',
    voices: { 'voice-1.m4a': one, 'voice-2.m4a': two },
  };
  const made = paced({ plan: { beats, voice: null, cut: 'tight', starts: null, runs } }, probe);
  const join = joined(runs, {
    'voice-1.m4a': {
      length: 4.2,
      silence: silences(one.silence, 4.2),
      loudness: -24,
      floor: -50,
    },
    'voice-2.m4a': {
      length: 8.4,
      silence: silences(two.silence, 8.4),
      loudness: -16,
      floor: -62,
    },
  });
  assert.ok(join.length !== null);
  const keep = kept(join.silence, join.length, 'tight');
  const lengths = beatLengths(
    beats.map((b) => b.seconds),
    spoken(keep),
    pauses(join.silence, keep),
    join.starts.map((s) => trimmed(s, keep)),
  );
  assert.equal(made.seconds, round(lengths[0]! + lengths[1]!));
  assert.deepEqual(
    made.args,
    ffmpegArgs(
      [
        { ...beats[0]!, seconds: lengths[0]!, speed: speedOf(9, lengths[0]!) },
        { ...beats[1]!, seconds: lengths[1]!, speed: 1 },
      ],
      { parts: join.parts, keep },
      'tight',
    ),
  );
  // Both takes measured: the quieter first is raised to the second.
  assert.equal(join.parts[0]!.gain, -16 - -24);

  // No take measured, or one the renderer heard no length of: each plays whole, as planned.
  const whole = runs.map((r) => ({ file: r.file, from: 0, to: null, gain: 0, clean: null }));
  for (const voices of [undefined, { 'voice-1.m4a': { silence: '', loudness: -20, floor: -60 } }]) {
    const unmeasured = paced(
      { plan: { beats, voice: null, cut: 'tight', starts: null, runs } },
      { lengths: {}, silence: '', ...(voices ? { voices } : {}) },
    );
    assert.deepEqual(
      unmeasured.args,
      ffmpegArgs(
        beats.map((b) => ({ ...b, speed: 1 })),
        { parts: whole },
      ),
    );
    assert.equal(unmeasured.seconds, total);
  }
  // No voice and no takes: the Reel is silent, whatever the probe heard.
  assert.deepEqual(
    paced(
      { plan: { beats, voice: null, cut: 'tight', starts: null } },
      { lengths: {}, silence: two.silence },
    ).args,
    ffmpegArgs(
      beats.map((b) => ({ ...b, speed: 1 })),
      null,
    ),
  );
});

test("a job's folder holds the voiceover or its takes by place, and nothing else named like them", () => {
  for (const name of ['voice.m4a', 'voice-1.m4a', 'voice-12.webm', 'VOICE-3.MP3'])
    assert.equal(fileOf(name), 'voice', name);
  for (const name of ['myvoice.m4a', 'voice-a.m4a', 'voice-.m4a', 'voice.m4a.part', 'voice'])
    assert.equal(fileOf(name), null, name);
});

/** A Reel of text cards, one a beat, with the lines given and the takes given, as the store keeps it. */
function reel(lines: string[], takes: object[]): Piece {
  const stored = JSON.stringify({
    id: 'p2',
    kind: 'reel',
    handoff: null,
    brief: { title: 'Cards', seconds: lines.length * 3 },
    voice: { takes },
    beats: lines.map((line, i) => ({
      beat: i + 1,
      seconds: { from: i * 3, to: i * 3 + 3 },
      need: null,
      text: `Card ${i + 1}`,
      line,
      options: [{ media: `Card ${i + 1}`, source: 'card', state: 'picked' }],
    })),
  });
  const piece: Piece = JSON.parse(stored);
  return piece;
}
const link = (code: string) => `https://app.example/media/acme/p2/voice-${code}.m4a`;
const at = '2026-11-10T00:00:00Z';
const later = '2026-11-11T00:00:00Z';

test('each take gives the job a run: where its beats were read in it, where the next was, and whether it begins it', () => {
  const lines = ['One', 'Two', 'Three', 'Four', 'Five'];
  const whole = {
    link: link('aaaaaaaa'),
    by: 'ada',
    at,
    beats: [1, 2, 3, 4, 5],
    starts: [0, 3, 6, 9, 12],
    ends: [2.8, 5.7, 8.6, 11.5, 14.4],
  };
  const first = { link: link('bbbbbbbb'), by: 'ada', at: later, beats: [1], starts: [0.2] };
  // A take that kept no starts gives its beat with no marks.
  const last = { link: link('cccccccc'), by: 'ada', at: later, beats: [5] };
  const jobs = renderJobs(reel(lines, [whole, first, last]));
  assert.ok(Array.isArray(jobs));
  assert.deepEqual(jobs[0]!.plan.runs, [
    { file: 'voice-1.m4a', starts: first.starts, end: null, first: true },
    // Beats 2 to 4 of the whole take: where each was read, ending where beat 4's line ended.
    { file: 'voice-2.m4a', starts: whole.starts.slice(1, 4), end: whole.ends[3], first: false },
    { file: 'voice-3.m4a', starts: [], end: null, first: true },
  ]);
  // Before the takes are measured, the job plays each whole.
  assert.deepEqual(
    jobs[0]!.args,
    ffmpegArgs(
      jobs[0]!.plan.beats,
      {
        parts: (jobs[0]!.plan.runs ?? []).map((r) => ({
          file: r.file,
          from: 0,
          to: null,
          gain: 0,
          clean: null,
        })),
      },
      jobs[0]!.plan.cut,
    ),
  );

  // A take that kept no ends is cut where the beat after its last was read.
  const { ends: _, ...unended } = whole;
  const cut = renderJobs(reel(lines, [unended, first, last]));
  assert.ok(Array.isArray(cut));
  assert.equal(cut[0]!.plan.runs![1]!.end, whole.starts[4]);

  // A beat that says nothing goes with the part before it, and gives that part no mark.
  const two = { link: link('dddddddd'), by: 'ada', at, beats: [1, 2], starts: [0, 3] };
  const four = { link: link('eeeeeeee'), by: 'ada', at: later, beats: [4], starts: [0.1] };
  const quiet = renderJobs(reel(['One', 'Two', ' ', 'Four'], [two, four]));
  assert.ok(Array.isArray(quiet));
  assert.deepEqual(quiet[0]!.plan.runs, [
    { file: 'voice-1.m4a', starts: two.starts, end: null, first: true },
    { file: 'voice-2.m4a', starts: four.starts, end: null, first: true },
  ]);
});

test('a beat with a line no take gives stops the render, and a take kept elsewhere gives no voice', () => {
  const first = { link: link('bbbbbbbb'), by: 'ada', at, beats: [1], starts: [0.2] };
  const fourth = { link: link('cccccccc'), by: 'ada', at, beats: [4], starts: [0.1] };
  // Beat 3 says nothing, so it needs no recording.
  assert.deepEqual(renderJobs(reel(['One', 'Two', '  ', 'Four'], [first, fourth])), {
    problem: 'Beat 2 has no voiceover yet. Record it on the upload page first.',
  });
  assert.deepEqual(renderJobs(reel(['One', 'Two', '', 'Four', 'Five'], [first, fourth])), {
    problem: 'Beats 2, 5 have no voiceover yet. Record them on the upload page first.',
  });
  // A recording that is not CMOKit's own file gives the job nothing to play, one take or several.
  const away = { ...first, link: 'https://elsewhere.example/voice.m4a', beats: [1, 2] };
  for (const takes of [[{ ...away, beats: [] }], [away, fourth]]) {
    const jobs = renderJobs(reel(['One', 'Two', '', 'Four'], takes));
    assert.ok(Array.isArray(jobs));
    assert.deepEqual([jobs[0]!.plan.voice, jobs[0]!.plan.runs], [null, undefined]);
    assert.deepEqual(
      jobs[0]!.inputs.filter((i) => i.name.startsWith('voice')),
      [],
    );
  }
});

test('the renderer is asked to measure each take only when there are takes', async () => {
  const sent: unknown[] = [];
  const renderer = httpRenderer(async (_job, path, init) => {
    if (path.endsWith('/probe')) sent.push(await new Response(init.body).json());
    return Response.json({ lengths: {}, silence: '' });
  });
  await renderer.probe({
    id: 'job-1',
    files: [],
    lengths: ['b1.mp4'],
    voice: null,
    voices: ['voice-1.m4a'],
  });
  await renderer.probe({ id: 'job-2', files: [], lengths: ['b1.mp4'], voice: 'voice.m4a' });
  assert.deepEqual(sent, [
    { lengths: ['b1.mp4'], voice: null, voices: ['voice-1.m4a'] },
    { lengths: ['b1.mp4'], voice: 'voice.m4a' },
  ]);
});
