// A take read to the beats on the teleprompter (ADR-0059, ADR-0060): the upload page sends when each
// beat's line came to the band, the voiceover keeps it, and the video cuts each beat where its line was
// read, at the pause nearest it, rather than where the plan alone would put it.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { beatStarts } from '../src/customer.ts';
import {
  beatLengths,
  kept,
  MIN_BEAT,
  pauses,
  silences,
  spoken,
  TAIL,
  trimmed,
} from '../src/pace.ts';
import { ffmpegArgs, paced, renderJobs } from '../src/render.ts';
import { readyCustomer } from './fixtures.ts';

const round = (n: number) => Math.round(n * 1000) / 1000;

test("each cut goes to the pause nearest where the next beat's line was read", () => {
  // Three beats planned evenly, a 9 second voice with pauses at 2.1, 4.6 and 6.9 seconds, and a take
  // whose second line came up at 4.5 seconds and third at 7.
  const planned = [3, 3, 3];
  const voice = 9;
  const at = [2.1, 4.6, 6.9];
  const read = [0, 4.5, 7];
  // The pause nearest 4.5 is 4.6, and nearest 7 is 6.9; the last beat holds TAIL after the last word.
  assert.deepEqual(beatLengths(planned, voice, at, read), [
    4.6,
    round(6.9 - 4.6),
    round(voice + TAIL - 6.9),
  ]);
  // Planned alone, the cuts aim at a third and two-thirds of the voice, 3 and 6, and take the pauses nearest those.
  assert.deepEqual(beatLengths(planned, voice, at), [
    2.1,
    round(6.9 - 2.1),
    round(voice + TAIL - 6.9),
  ]);
});

test('with no pause near where a line was read, the cut is where it was read', () => {
  assert.deepEqual(beatLengths([3, 3, 3], 9, [], [0, 4.5, 7]), [4.5, 2.5, round(2 + TAIL)]);
  // A pause farther than half the shorter beat either side is passed over: one at 3 is 1.5 from 4.5,
  // past half of the 2.5 second beat after it.
  assert.deepEqual(beatLengths([3, 3, 3], 9, [3], [0, 4.5, 7]), [4.5, 2.5, round(2 + TAIL)]);
});

test('starts that do not give one a beat are not followed, and every beat keeps its least length', () => {
  const planned = [3, 3, 3];
  assert.deepEqual(
    beatLengths(planned, 9, [], [0, 4.5]),
    beatLengths(planned, 9, []),
    'two starts for three beats: the plan',
  );
  // Lines read all at once at the start still give each beat MIN_BEAT.
  const crowded = beatLengths(planned, 9, [], [0, 0.1, 0.2]);
  assert.ok(
    crowded.every((l) => l >= MIN_BEAT),
    crowded.join(', '),
  );
});

test("the take's starts are kept with the voiceover only as one a beat, from 0, each after the last", () => {
  assert.deepEqual(beatStarts([0, 4.5, '7']), [0, 4.5, 7]);
  assert.deepEqual(beatStarts([0, 1.23456]), [0, 1.235], 'to the millisecond');
  for (const bad of [
    undefined,
    null,
    [],
    'x',
    [0, 3, 2],
    [0, 0],
    [-1, 2],
    [0, Number.NaN],
    [0, 'later'],
    Array.from({ length: 61 }, (_, i) => i),
  ]) {
    assert.equal(beatStarts(bad), null, JSON.stringify(bad));
  }
});

test("the voiceover keeps a take's starts, and a recording chosen as a file has none", async () => {
  const { customer } = await readyCustomer();
  await customer.pieceSave('ada', {
    signal: 'planned',
    week: '2026-W46',
    offer: 'supper',
    format: 'teaser',
    kind: 'reel',
    destination: 'https://supper.example/',
  });
  const link = 'https://app.example/media/acme/p1/voice-k2f9x0aa.m4a';
  await customer.pieceVoice('ada', 'p1', link, [0, 4.5, 7]);
  assert.deepEqual((await customer.piecesList())[0]!.voice!.takes.at(-1)!.starts, [0, 4.5, 7]);
  await customer.pieceVoice('ada', 'p1', link);
  assert.equal((await customer.piecesList())[0]!.voice!.takes.at(-1)!.starts, undefined);
  await customer.pieceVoice('ada', 'p1', link, [3, 1]);
  assert.equal(
    (await customer.piecesList())[0]!.voice!.takes.at(-1)!.starts,
    undefined,
    'starts out of order are not kept',
  );
});

test("the video cuts each beat where the take says its line was read, in the trimmed voice's time", () => {
  const card = (beat: number, from: number, to: number) => ({
    beat,
    seconds: { from, to },
    need: null,
    text: `Card ${beat}`,
    line: `Line ${beat}`,
    options: [{ media: `Card ${beat}`, source: 'card', state: 'picked' }],
  });
  const piece = (starts?: number[]) =>
    ({
      id: 'p1',
      kind: 'reel',
      handoff: null,
      brief: { title: 'Cards', seconds: 9 },
      voice: {
        takes: [
          {
            link: 'https://app.example/media/acme/p1/voice-k2f9x0aa.m4a',
            by: 'ada',
            at: '2026-11-10T00:00:00Z',
            // A take keeps its beats when it kept a start for each, as one kept before them does.
            beats: starts?.length === 3 ? [1, 2, 3] : [],
            ...(starts ? { starts } : {}),
          },
        ],
      },
      beats: [card(1, 0, 3), card(2, 3, 6), card(3, 6, 9)],
    }) as never;
  const jobs = renderJobs(piece([0, 5, 8]));
  assert.ok(Array.isArray(jobs));
  assert.deepEqual(jobs[0]!.plan.starts, [0, 5, 8]);
  const other = renderJobs(piece([0, 5]));
  assert.ok(Array.isArray(other));
  assert.equal(other[0]!.plan.starts, null, 'starts for another number of beats are not followed');

  // A 10 second voice: half a second of silence first, a 1.2 second pause at 3.4, and silence from 9.6.
  const silence = [
    'silence_start: 0',
    'silence_end: 0.5',
    'silence_start: 3.4',
    'silence_end: 4.6',
    'silence_start: 9.6',
    'size=N/A time=00:00:10.00',
  ].join('\n');
  const probe = { lengths: { 'voice.m4a': 10 }, silence };
  const made = paced(jobs[0]!, probe);
  // Worked out the way pace.ts says: the starts move into the trimmed voice's time, then the cuts follow them.
  const silent = silences(silence, 10);
  const keep = kept(silent, 10, 'tight');
  const lengths = beatLengths(
    [3, 3, 3],
    spoken(keep),
    pauses(silent, keep),
    [0, 5, 8].map((s) => trimmed(s, keep)),
  );
  assert.equal(made.seconds, round(lengths.reduce((a, b) => a + b, 0)));
  assert.deepEqual(
    made.args,
    ffmpegArgs(
      jobs[0]!.plan.beats.map((b, i) => ({ ...b, seconds: lengths[i]!, speed: 1 })),
      { file: 'voice.m4a', keep },
      'tight',
    ),
  );
  assert.notDeepEqual(
    made.args,
    paced(other[0]!, probe).args,
    'where the lines were read changes the cuts',
  );
});
