// What the brief card says in a few lines (ADR-0049, CNT-34): what changed and what stays approved, what
// Approve saves, the storyboard's rows with unchanged beats folded, and the warning before an edit reopens
// an approved brief. Each expectation is worked out from the beats and lines the test saves.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  approveLabel,
  approveLine,
  reopening,
  rowsOf,
  summaryOf,
  toApprove,
} from '../apps/brief/summary.ts';
import { readyCustomer } from './fixtures.ts';

const BEATS = 6;
const SPAN = 6.5;
const numbers = Array.from({ length: BEATS }, (_, i) => i + 1);
const screen = (n: number) => `On screen ${n}`;
const said = (n: number, take = 1) => `Spoken line ${n}, take ${take}.`;

async function approvedReel() {
  const { customer } = await readyCustomer();
  await customer.pieceSave('ada', {
    signal: 'planned',
    week: '2026-W46',
    offer: 'supper',
    format: 'teaser',
    kind: 'reel',
    destination: 'https://supper.example/',
  });
  const save = (take: (n: number) => number, signal: 'drafted' | 'edited') =>
    customer.pieceSave('ada', {
      id: 'p1',
      signal,
      brief: {
        title: 'The quiet table',
        beats: numbers.map((n) => ({
          beat: n,
          from: (n - 1) * SPAN,
          to: n * SPAN,
          text: screen(n),
          line: said(n, take(n)),
        })),
      },
      handoff: {
        hooks: [{ text: screen(1) }],
        caption: 'Join us.',
        cover: 'The quiet table',
        script: numbers.map((n) => said(n, take(n))).join(' '),
      },
    });
  await save(() => 1, 'drafted');
  const first = await customer.pieceShow('p1');
  await customer.pieceApprove('ada', 'p1', first.piece.updated_at);
  return { customer, save };
}

test('with spoken lines changed on two beats, the card says what changed, what stays, and what Approve saves', async () => {
  const { customer, save } = await approvedReel();
  const changed = [4, 5];
  await save((n) => (changed.includes(n) ? 2 : 1), 'edited');
  const shown = await customer.pieceShow('p1');

  assert.equal(toApprove(shown), `${changed.length} to approve`);
  assert.equal(approveLabel(shown), `Approve ${changed.length} changes`);
  assert.deepEqual(summaryOf(shown), {
    lead: 'Beats 4 and 5 changed: what is said.',
    rest: 'Beats 1 to 3 and 6, the on-screen text, the caption, and the cover stay approved.',
  });
  assert.equal(
    approveLine(shown),
    'Approving saves the new spoken lines for beats 4 and 5. Nothing else changes.',
  );

  const rows = rowsOf(shown);
  assert.deepEqual(
    rows.map((r) => (r.kind === 'beat' ? r.beat.beat : r.beats.map((b) => b.beat))),
    [[1, 2, 3], 4, 5, [6]],
    'each changed beat open, each run of unchanged beats folded',
  );
  assert.deepEqual(
    rows.flatMap((r) => (r.kind === 'kept' ? [r.heading] : [])),
    [
      `Beats 1 to 3 · 0 to ${3 * SPAN} s · approved, unchanged`,
      `Beat 6 · ${5 * SPAN} to ${6 * SPAN} s · approved, unchanged`,
    ],
  );

  // One approved on its own: the badge, Approve and its line count only what still waits.
  const one = await customer.pieceApprove('ada', 'p1', shown.piece.updated_at, [
    shown.changes![0]!.id,
  ]);
  assert.equal(toApprove(one), '1 to approve');
  assert.equal(approveLabel(one), 'Approve 1 change');
  assert.equal(
    approveLine(one),
    'Approving saves the new spoken line for beat 5. Nothing else changes.',
  );
  assert.equal(summaryOf(one)?.lead, 'Beat 5 changed: what is said.');
});

test('a brief approved whole, with nothing waiting, has no summary and shows every beat open', async () => {
  const { customer } = await approvedReel();
  const shown = await customer.pieceShow('p1');
  assert.equal(toApprove(shown), null);
  assert.equal(approveLabel(shown), 'Approve');
  assert.equal(summaryOf(shown), null);
  assert.equal(approveLine(shown), null);
  assert.deepEqual(
    rowsOf(shown).map((r) => (r.kind === 'beat' ? r.beat.beat : null)),
    numbers,
  );
});

test('changed on-screen text and caption are named, and each kept part stays approved', async () => {
  const { customer } = await approvedReel();
  await customer.pieceSave('ada', {
    id: 'p1',
    signal: 'edited',
    brief: {
      title: 'The quiet table',
      beats: numbers.map((n) => ({
        beat: n,
        from: (n - 1) * SPAN,
        to: n * SPAN,
        text: n === 2 ? 'New words on screen' : screen(n),
        line: said(n),
      })),
    },
    handoff: {
      hooks: [{ text: screen(1) }],
      caption: 'Come sit with us.',
      cover: 'The quiet table',
      script: numbers.map((n) => said(n)).join(' '),
    },
  });
  const now = await customer.pieceShow('p1');
  assert.deepEqual(summaryOf(now), {
    lead: 'Beat 2 changed: what is on screen. The caption changed too.',
    rest: 'Beats 1 and 3 to 6, what is said, and the cover stay approved.',
  });
  assert.equal(
    approveLine(now),
    'Approving saves the new on-screen text for beat 2 and the new caption. Nothing else changes.',
  );
});

test('before an edit reopens an approved brief, the card says what waits again and when the voiceover is redone', async () => {
  const { customer, save } = await approvedReel();
  const shown = await customer.pieceShow('p1');

  assert.deepEqual(reopening(shown, { beats: [{ beat: 4, line: 'Shorter.' }] }), {
    waits: 'Only beat 4 waits for your Approve. Beats 1 to 3, 5, and 6 stay approved.',
    redo: "If beat 4's spoken words change, you'll record the voiceover again.",
  });
  assert.deepEqual(
    reopening(shown, {
      beats: [
        { beat: 1, line: 'Shorter.' },
        { beat: 2, line: 'Shorter too.' },
      ],
    }),
    {
      waits: 'Only beats 1 and 2 wait for your Approve. Beats 3 to 6 stay approved.',
      redo: "If the spoken words of beats 1 and 2 change, you'll record the voiceover again.",
    },
  );
  assert.deepEqual(
    reopening(shown, { beats: [{ beat: 2, text: 'New words on screen' }], caption: 'New.' }),
    {
      waits: 'Only beat 2 and the caption wait for your Approve. Beats 1 and 3 to 6 stay approved.',
      redo: null,
    },
    'words on screen alone need no new recording',
  );
  assert.deepEqual(reopening(shown, { caption: 'New.' }), {
    waits: `Only the caption waits for your Approve. Beats 1 to ${BEATS} stay approved.`,
    redo: null,
  });

  await save(() => 2, 'edited');
  assert.equal(
    reopening(await customer.pieceShow('p1'), { caption: 'New.' }),
    null,
    'a brief already waiting for approval has nothing to reopen',
  );
});
