// Recording only the beats that differ (ADR-0091): a Reel of an experiment takes, for each beat whose
// spoken line another Reel of it recorded word for word, that recording; the person records the rest
// on the upload page, a beat at a time, and CMOKit joins the takes when it makes the video. Every
// expectation is worked out from the pieces' own lines and the takes' starts.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Renderer } from '../src/render.ts';
import { renderJobs } from '../src/render.ts';
import { byBeat, makeSteps } from '../src/make.ts';
import { nextOf, stepsOf } from '../apps/brief/summary.ts';
import { approvePiece, mediaStore, readyCustomer } from './fixtures.ts';

const ORIGIN = 'https://app.example';
const SHARED = ['One place for every plan.', 'Find it in a tap.'];

/** A renderer that measures nothing and makes nothing, for a server that renders. */
const renderer: Renderer = {
  probe: async () => ({ lengths: {}, silence: '' }),
  render: async () => new Response('').body!,
};

/** Two approved Reels of one experiment: the same lines but the first, each beat a text card with its seconds. */
async function experiment() {
  const media = mediaStore();
  const made = await readyCustomer({}, { renderer, media: media.store });
  const { customer } = made;
  const { id: trial } = await customer.experimentSave('ada', {
    step: 'proposed',
    hypothesis: 'Because the hook is what people stop for, we believe a question hook wins.',
    why: 'Replies quote the hook.',
  });
  const reel = async (title: string, hook: string) => {
    const { id } = await customer.pieceSave('ada', {
      signal: 'planned',
      week: '2026-W46',
      offer: 'supper',
      format: 'teaser',
      kind: 'reel',
      destination: 'https://supper.example/',
      experiment: trial,
    });
    const lines = [hook, ...SHARED];
    await customer.pieceSave('ada', {
      id,
      signal: 'media',
      beats: lines.map((_, i) => ({
        beat: i + 1,
        need: `Card ${i + 1}`,
        options: [
          {
            media: `Text card: Card ${i + 1}`,
            source: 'card',
            state: 'picked',
            why: 'Says it plainly',
          },
        ],
      })),
    });
    await customer.pieceSave('ada', {
      id,
      signal: 'drafted',
      brief: {
        title,
        seconds: 12,
        beats: lines.map((line, i) => ({ beat: i + 1, from: i * 4, to: i * 4 + 4, line })),
      },
      handoff: { hooks: [], caption: 'A caption', script: lines.join(' ') },
    });
    await approvePiece(customer, 'ada', id);
    return { id, title, lines };
  };
  const one = await reel('Plans, hook one', 'Your notes are a mess.');
  const two = await reel('Plans, hook two', 'Where did that plan go?');
  return { ...made, media, one, two };
}

/** The voice step a Reel CMOKit makes shows, worked out from the piece alone. */
const voiceStep = (p: never) => makeSteps(p, undefined, 'cmokit').find((s) => s.step === 'voice')!;

const voiceLink = (piece: string, name: string) =>
  `${ORIGIN}/media/acme/${piece}/voice-${name}.m4a`;

test("a second Reel takes the first's recording of their shared lines, and records its own first beat alone", async () => {
  const { customer, one, two } = await experiment();
  // Nothing is offered before the first Reel is recorded: the second records its whole voiceover.
  assert.equal((await customer.pieceUploads(two.id)).voice!.byBeat, undefined);

  // The first Reel is recorded whole on the teleprompter, each beat's line at the band 4 seconds apart.
  const starts = one.lines.map((_, i) => i * 4 + 0.2);
  const first = voiceLink(one.id, 'aaaaaaaa');
  await customer.pieceVoice('ada', one.id, first, starts);
  const recordedAt = (await customer.piecesList()).find((p) => p.id === one.id)!.voice!.takes[0]!
    .at;

  const shown = (await customer.pieceUploads(two.id)).voice!;
  assert.deepEqual(shown.byBeat, {
    heard: [
      { beat: 1, state: 'new', play: null, from: null, at: null },
      // Each shared beat plays where the first Reel read it, to where it read the next, or its end.
      {
        beat: 2,
        state: 'offered',
        play: `${first}#t=${starts[1]},${starts[2]}`,
        from: one.title,
        at: recordedAt,
      },
      {
        beat: 3,
        state: 'offered',
        play: `${first}#t=${starts[2]}`,
        from: one.title,
        at: recordedAt,
      },
    ],
    record: [1],
    newer: null,
  });
  const step = (await customer.pieceMake(two.id)).steps.find((s) => s.step === 'voice')!;
  assert.equal(
    step.does,
    `Record beat 1 with the teleprompter. Beats 2 and 3 use your recording for ${one.title}.`,
  );
  assert.deepEqual(step.record, {
    beats: [1],
    uses: { title: one.title, beats: [2, 3] },
    again: false,
  });
  assert.equal(step.done, null);
  assert.equal(step.title, 'Record beat 1');
  // The approved brief card leads to it, naming the beat and where the rest comes from.
  const shownMake = await customer.pieceMake(two.id);
  assert.deepEqual(
    stepsOf(shownMake).map((s) => s.title),
    [
      'Brief approved',
      'Record beat 1',
      ...stepsOf(shownMake)
        .slice(2)
        .map((s) => s.title),
    ],
  );
  const next = nextOf(shownMake);
  assert.equal(next.label, 'Record beat 1');
  assert.equal(
    next.note,
    `Next: record beat 1 with the teleprompter. Beats 2 and 3 use your recording for ${one.title}. Then CMOKit makes the video and tells you when it's ready.`,
  );

  // The second Reel's first beat, recorded alone, joins the first Reel's beats 2 and 3.
  const own = voiceLink(two.id, 'bbbbbbbb');
  const saved = await customer.pieceVoice('ada', two.id, own, [0.1], [1]);
  assert.deepEqual(saved.replaced, []);
  assert.deepEqual(
    saved.uploads.voice!.byBeat!.heard.map((h) => [h.beat, h.state, h.from]),
    [
      [1, 'recorded', null],
      [2, 'shared', one.title],
      [3, 'shared', one.title],
    ],
  );
  assert.deepEqual(saved.uploads.voice!.byBeat!.record, []);
  const [piece] = (await customer.piecesList()).filter((p) => p.id === two.id);
  assert.deepEqual(
    piece!.voice!.takes.map((t) => [t.link, t.beats, t.from ?? null, t.lines]),
    [
      [first, [2, 3], one.id, SHARED],
      [own, [1], null, [two.lines[0]]],
    ],
  );
  const done = (await customer.pieceMake(two.id)).steps.find((s) => s.step === 'voice')!;
  assert.equal(done.does, 'Your recording is in. CMOKit puts it under the clips.');
  assert.equal(done.done, piece!.voice!.takes.at(-1)!.at);

  // The video joins the two takes: its own for beat 1, from its first word, then the first Reel's from beat 2.
  const jobs = renderJobs(piece!);
  assert.ok(Array.isArray(jobs));
  assert.deepEqual(jobs[0]!.plan.runs, [
    { file: 'voice-1.m4a', starts: [0.1], end: null, first: true },
    { file: 'voice-2.m4a', starts: starts.slice(1), end: null, first: false },
  ]);
  assert.equal(jobs[0]!.plan.voice, null);
  assert.deepEqual(
    jobs[0]!.inputs.filter((i) => i.name.startsWith('voice')).map((i) => i.key),
    [`acme/${two.id}/voice-bbbbbbbb.m4a`, `acme/${one.id}/voice-aaaaaaaa.m4a`],
  );

  // The first Reel records again: its old take stays while the second still takes from it.
  const again = voiceLink(one.id, 'cccccccc');
  assert.deepEqual(
    (await customer.pieceVoice('ada', one.id, again, starts)).replaced,
    [],
    'the second Reel still uses it',
  );
  assert.deepEqual((await customer.pieceUploads(two.id)).voice!.byBeat!.newer, {
    title: one.title,
    beats: [2, 3],
  });
  // Taking the new recording leaves the old one used by no piece, so it can go.
  const used = await customer.pieceVoiceUse('ada', two.id);
  assert.deepEqual(used.replaced, [first]);
  assert.deepEqual(used.uploads.voice!.byBeat!.newer, null);
  await assert.rejects(customer.pieceVoiceUse('ada', two.id), /no newer recording/);
});

test('a take of some beats is refused where it would leave a beat without a recording, or keeps no starts', async () => {
  const { customer, one } = await experiment();
  await assert.rejects(
    customer.pieceVoice('ada', one.id, voiceLink(one.id, 'aaaaaaaa'), [0], [2]),
    /Record the whole voiceover: beats 1 and 3 have no recording to keep/,
  );
  await assert.rejects(
    customer.pieceVoice('ada', one.id, voiceLink(one.id, 'aaaaaaaa'), undefined, [1]),
    /each one keeps where it starts/,
  );
  await assert.rejects(
    customer.pieceVoice('ada', one.id, voiceLink(one.id, 'aaaaaaaa'), [0, 1], [1, 3]),
    /one after another/,
  );
  await assert.rejects(
    customer.pieceVoice('ada', one.id, voiceLink(one.id, 'aaaaaaaa'), [0], [9]),
    /one after another/,
  );
  await assert.rejects(
    customer.pieceVoice('ada', one.id, voiceLink(one.id, 'aaaaaaaa'), [0], []),
    /Name the beats/,
  );

  // Once recorded whole, one beat can be recorded again alone, and replaces just that beat.
  const starts = one.lines.map((_, i) => i * 4);
  const whole = voiceLink(one.id, 'aaaaaaaa');
  await customer.pieceVoice('ada', one.id, whole, starts);
  const retake = voiceLink(one.id, 'bbbbbbbb');
  const saved = await customer.pieceVoice('ada', one.id, retake, [0.3], [2]);
  assert.deepEqual(
    saved.uploads.voice!.byBeat!.heard.map((h) => h.play),
    [`${whole}#t=${starts[0]},${starts[1]}`, `${retake}#t=0.3`, `${whole}#t=${starts[2]}`],
  );
  // Recorded whole again, the voiceover is that one take, and both before it can go.
  const latest = voiceLink(one.id, 'cccccccc');
  assert.deepEqual(
    (await customer.pieceVoice('ada', one.id, latest, starts)).replaced.toSorted(),
    [whole, retake].toSorted(),
  );
});

test('a Reel made in Edits records its voiceover whole, from one recording', async () => {
  const { customer, one } = await experiment();
  await customer.pieceMaker('ada', one.id, 'edits');
  await assert.rejects(
    customer.pieceVoice('ada', one.id, voiceLink(one.id, 'aaaaaaaa'), [0], [1]),
    /made in Edits, from one recording/,
  );
});

test('the voice step names what changed beat by beat, and records again whole where the take kept no beats', () => {
  const beats = ['Hook.', 'Promise.', 'Ask.'].map((line, i) => ({
    beat: i + 1,
    line,
    seconds: { from: i * 3, to: i * 3 + 3 },
    text: null,
    need: null,
    options: [{ media: `Text card: ${i}`, source: 'card', state: 'picked' }],
  }));
  const take = {
    link: `${ORIGIN}/media/acme/p1/voice-aaaaaaaa.m4a`,
    by: 'ada',
    at: '2026-12-01T00:00:00.000Z',
    beats: [1, 2, 3],
    starts: [0, 3, 6],
    lines: ['Hook.', 'Promise.', 'Ask.'],
  };
  const piece = (voice: unknown, changed: string) =>
    ({
      id: 'p1',
      kind: 'reel',
      status: 'approved',
      handoff: { script: 'Hook. Promise. Ask.', hooks: [] },
      brief: { title: 'Plans' },
      voice,
      made: {},
      captured: {},
      links: {},
      posts: [],
      beats: beats.map((b) => (b.beat === 2 ? { ...b, line: changed } : b)),
    }) as never;
  const changed = piece({ takes: [take] }, 'A new promise.');
  assert.equal(
    voiceStep(changed).does,
    'Beat 2 says something new. Record just beat 2 with the teleprompter.',
  );
  assert.deepEqual(voiceStep(changed).record, { beats: [2], uses: null, again: true });
  assert.equal(byBeat(changed, [])!.heard[1]!.state, 'changed');
  // A take kept with no beats, as one recorded before them, is recorded again whole.
  const plain = piece(
    {
      takes: [
        { link: take.link, by: take.by, at: take.at, beats: [], script: 'Hook. Promise. Ask.' },
      ],
    },
    'A new promise.',
  );
  assert.equal(byBeat(plain, []), null);
  assert.equal(
    voiceStep(plain).does,
    'Beat 2 says something new, so record the voiceover again with the teleprompter.',
  );
  assert.deepEqual(voiceStep(plain).reread, [2]);
});
