// What changed in a brief since it was approved (CNT-34): each change against the wording approved, linked
// edits counted once, nothing asked about what only follows from the words, and approval of every change at
// once or one at a time.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  beatChange,
  beatParts,
  changeTitle,
  changesHeading,
  diff,
  draftOf,
  editable,
  editOf,
  partChange,
  partEdit,
  status,
  waiting,
} from '../apps/brief/view.ts';
import { beatsNamed, changes, followsLines } from '../src/changes.ts';
import type { Beat, Handoff } from '../src/customer.ts';
import { readyCustomer } from './fixtures.ts';

const beat = (n: number, text: string | null, extra: Partial<Beat> = {}): Beat => ({
  beat: n,
  seconds: null,
  need: null,
  text,
  line: null,
  options: [],
  ...extra,
});
const handoff = (extra: Partial<Handoff> = {}): Handoff => ({
  hooks: [{ text: 'Plans change', line: null, frame: null }],
  script: null,
  cover: null,
  caption: null,
  alt_text: [],
  story: null,
  comment_word: null,
  music: null,
  ...extra,
});
const brief = {
  title: 'The quiet table',
  emotion: null,
  structure: null,
  seconds: null,
  promote: null,
  ai: null,
  flags: [],
  notes: null,
};

test("a beat's new line and the caption line that repeats it are one change", () => {
  const before = {
    brief,
    beats: [beat(1, 'Plans change'), beat(2, 'Recorded off my screen.'), beat(3, 'Join us.')],
    handoff: handoff({ caption: 'Planning out loud.\n\nRecorded off my screen.\n\nJoin us.' }),
  };
  const now = {
    beats: [
      beat(1, 'Plans change', { seconds: { from: 0, to: 4 } }),
      beat(2, 'The actual chat where the plan changed.'),
      beat(3, 'Join us. You approve every piece.'),
    ],
    handoff: handoff({
      caption: 'Planning out loud.\n\nIn the actual chat where the plan changed.\n\nJoin us.',
      music: { search: 'calm', title: null, artist: null },
    }),
  };
  assert.deepEqual(
    changes(before, now),
    [
      {
        id: 'beat-2',
        beat: 2,
        label: 'Beat 2',
        part: 'On screen',
        before: 'Recorded off my screen.',
        after: 'The actual chat where the plan changed.',
        with: [
          {
            label: 'Caption',
            before: 'Recorded off my screen.',
            after: 'In the actual chat where the plan changed.',
          },
        ],
      },
      {
        id: 'beat-3',
        beat: 3,
        label: 'Beat 3',
        part: 'On screen',
        before: 'Join us.',
        after: 'Join us. You approve every piece.',
        with: [],
      },
      {
        id: 'music',
        beat: null,
        label: 'Music',
        part: 'Music',
        before: null,
        after: 'Search for calm',
        with: [],
      },
    ],
    'timing alone is no change, and the caption shows only its changed paragraph',
  );
});

test('a beat whose spoken line alone changed shows the change as what is said, not what is on screen', () => {
  const shown = 'Measure it';
  const was = 'It measures what brings people in.';
  const is = 'It measures what converts.';
  const before = { brief, beats: [beat(4, shown, { line: was })], handoff: handoff() };
  const [change] = changes(before, { beats: [beat(4, shown, { line: is })], handoff: handoff() });
  assert.ok(change);
  assert.equal(change.label, 'Beat 4');
  assert.equal(change.part, 'Said over it');
  assert.deepEqual([change.before, change.after], [was, is]);
  assert.equal(partEdit(change, 'Said over it'), change);
  assert.equal(partEdit(change, 'On screen'), null, 'the words on screen did not change');

  const [both] = changes(before, {
    beats: [beat(4, 'Measure what converts', { line: is })],
    handoff: handoff(),
  });
  assert.ok(both);
  assert.equal(both.part, 'On screen');
  assert.deepEqual(partEdit(both, 'On screen'), both);
  assert.deepEqual(partEdit(both, 'Said over it'), {
    label: 'Said over it',
    before: was,
    after: is,
  });
});

test("a beat's own view shows each part under its heading with that part's own change", () => {
  const was = 'It measures what brings people in.';
  const is = 'It measures what converts.';
  const shown = beat(4, 'Measure it', { line: is });
  const [said] = changes(
    { brief, beats: [beat(4, 'Measure it', { line: was })], handoff: handoff() },
    { beats: [shown], handoff: handoff() },
  );
  assert.ok(said);
  assert.deepEqual(beatParts(shown, said), [
    { heading: 'Says', edit: said, words: is },
    { heading: 'On screen', edit: null, words: 'Measure it' },
  ]);
  assert.deepEqual(beatParts(shown, null), [
    { heading: 'Says', edit: null, words: is },
    { heading: 'On screen', edit: null, words: 'Measure it' },
  ]);

  const spoken = beat(2, null, { line: is });
  const [only] = changes(
    { brief, beats: [beat(2, null, { line: was })], handoff: handoff() },
    { beats: [spoken], handoff: handoff() },
  );
  assert.ok(only);
  assert.deepEqual(beatParts(spoken, only), [{ heading: 'Says', edit: only, words: is }]);

  const cleared = beat(3, null);
  const [gone] = changes(
    { brief, beats: [beat(3, 'Join us.')], handoff: handoff() },
    { beats: [cleared], handoff: handoff() },
  );
  assert.ok(gone);
  assert.deepEqual(
    beatParts(cleared, gone),
    [{ heading: 'On screen', edit: gone, words: null }],
    'words taken off the screen still show, struck',
  );
  assert.deepEqual(beatParts(beat(5, ''), null), [], 'a beat with no words has no parts');
});

test('a voiceover follows the lines only when each new line in place of its old one gives it', () => {
  const lines = ['Plans change.', 'Sit with us.', 'Join us Thursday.'];
  const read3 = lines.join(' ');
  const edit = (i: number, after: string) => ({ label: 'Said over it', before: lines[i]!, after });
  const now = [...lines];
  now[0] = 'Plans always change.';
  now[2] = 'Join us on Thursday.';
  const voiceover = { label: 'Voiceover', before: lines.join(' '), after: now.join(' ') };
  const both = [edit(0, now[0]), edit(2, now[2])];
  assert.equal(followsLines(voiceover, both), true);
  assert.equal(
    followsLines(voiceover, [both[0]!]),
    false,
    'a line changed with no beat to show it',
  );
  assert.equal(
    followsLines({ ...voiceover, after: `${now.join(' ')} Bring a friend.` }, both),
    false,
    'words added beyond the lines',
  );
  assert.equal(followsLines(voiceover, []), false, 'no lines changed');
  assert.equal(
    followsLines({ label: 'Voiceover', before: read3, after: 'Plans change. Join us Thursday.' }, [
      { label: 'Said over it', before: 'Sit with us.', after: null },
    ]),
    true,
    'a line taken out, and out of the voiceover',
  );
  assert.equal(
    followsLines(voiceover, [{ label: 'Said over it', before: null, after: 'Plans change.' }]),
    false,
    'a line added where there was none is not in the approved voiceover to change',
  );
  assert.equal(followsLines({ ...voiceover, before: null }, both), false, 'no voiceover before');
  assert.equal(
    followsLines(voiceover, [{ label: 'Said over it', before: 'Not in it.', after: 'x' }]),
    false,
  );
  assert.equal(
    followsLines({ label: 'Voiceover', before: 'Pay $5.', after: 'Pay $$5.' }, [
      { label: 'Said over it', before: 'Pay $5.', after: 'Pay $$5.' },
    ]),
    true,
    'new words are put in as written',
  );
});

test("a voiceover that changed as two beats' lines did is no change of its own, and approving each beat approves the brief", async () => {
  const { customer } = await readyCustomer();
  await customer.pieceSave('ada', {
    signal: 'planned',
    week: '2026-W46',
    offer: 'supper',
    format: 'teaser',
    kind: 'reel',
    destination: 'https://supper.example/',
  });
  const lines = ['Plans change.', 'Sit with us.', 'Join us Thursday.'];
  const save = (said: string[], signal: 'drafted' | 'edited', script = said.join(' ')) =>
    customer.pieceSave('ada', {
      id: 'p1',
      signal,
      brief: {
        title: 'The quiet table',
        beats: said.map((line, i) => ({ beat: i + 1, text: `Beat ${i + 1}`, line })),
      },
      handoff: { hooks: [{ text: 'Beat 1' }], caption: 'Join us.', script },
    });
  await save(lines, 'drafted');
  const first = await customer.pieceShow('p1');
  await customer.pieceApprove('ada', 'p1', first.piece.updated_at);

  const now = [lines[0]!, 'Sit with us a while.', 'Join us on Thursday.'];
  await save(now, 'edited');
  let shown = await customer.pieceShow('p1');
  assert.deepEqual(
    shown.changes!.map((c) => [c.id, c.part, c.after]),
    [
      ['beat-2', 'Said over it', now[1]],
      ['beat-3', 'Said over it', now[2]],
    ],
  );
  shown = await customer.pieceApprove('ada', 'p1', shown.piece.updated_at, ['beat-2']);
  assert.equal(shown.piece.status, 'drafted');
  shown = await customer.pieceApprove('ada', 'p1', shown.piece.updated_at, ['beat-2', 'beat-3']);
  assert.equal(shown.piece.status, 'approved', 'the last one approves the brief');

  const later = [...now.slice(0, 2), 'Join us on Thursday night.'];
  await save(later, 'edited', `${later.join(' ')} Bring a friend.`);
  shown = await customer.pieceShow('p1');
  assert.deepEqual(
    shown.changes!.map((c) => [c.id, c.label]),
    [
      ['beat-3', 'Beat 3'],
      ['voiceover', 'Voiceover'],
    ],
    'a voiceover that says more than the lines is a change of its own',
  );

  // A beat whose words on screen and spoken line both changed: the voiceover still follows its line.
  const approved = await customer.pieceApprove('ada', 'p1', shown.piece.updated_at);
  assert.equal(approved.piece.status, 'approved');
  const final = [...later.slice(0, 2), 'Come Thursday.'];
  await customer.pieceSave('ada', {
    id: 'p1',
    signal: 'edited',
    brief: {
      title: 'The quiet table',
      beats: final.map((line, i) => ({
        beat: i + 1,
        text: i === 2 ? 'Thursday' : `Beat ${i + 1}`,
        line,
      })),
    },
    handoff: {
      hooks: [{ text: 'Beat 1' }],
      caption: 'Join us.',
      script: `${final.join(' ')} Bring a friend.`,
    },
  });
  shown = await customer.pieceShow('p1');
  assert.deepEqual(
    shown.changes!.map((c) => [c.id, c.part, c.with.map((w) => w.label)]),
    [['beat-3', 'On screen', ['Said over it']]],
  );
});

test('nothing the audience sees or hears changed means no change', () => {
  const before = {
    brief,
    beats: [beat(1, 'Plans change', { need: 'the notes app' })],
    handoff: handoff(),
  };
  assert.deepEqual(
    changes(before, {
      beats: [beat(1, 'Plans change', { need: 'the chat', shot: 'Record the chat' })],
      handoff: handoff(),
    }),
    [],
  );
});

async function approvedOnce() {
  const { customer, later } = await readyCustomer();
  await customer.pieceSave('ada', {
    signal: 'planned',
    week: '2026-W46',
    offer: 'supper',
    format: 'teaser',
    kind: 'reel',
    destination: 'https://supper.example/',
  });
  const save = (
    beats: { beat: number; from?: number; to?: number; text: string }[],
    caption: string,
    notes?: string,
  ) =>
    customer.pieceSave('ada', {
      id: 'p1',
      signal: 'edited',
      brief: { title: 'The quiet table', notes, beats },
      handoff: { hooks: [{ text: 'Founders, breathe' }], caption },
    });
  await customer.pieceSave('ada', {
    id: 'p1',
    signal: 'drafted',
    brief: {
      title: 'The quiet table',
      beats: [
        { beat: 1, text: 'Founders, breathe' },
        { beat: 2, text: 'Sit with us' },
      ],
    },
    handoff: { hooks: [{ text: 'Founders, breathe' }], caption: 'Join us Thursday.' },
  });
  const first = await customer.pieceShow('p1');
  assert.equal(first.changes, null, 'a brief never approved is approved whole');
  await customer.pieceApprove('ada', 'p1', first.piece.updated_at);
  return { customer, save, later };
}

test('a brief never approved is approved whole, even when the tap names changes', async () => {
  const { customer } = await readyCustomer();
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
    signal: 'drafted',
    brief: { title: 'The quiet table', beats: [{ beat: 1, text: 'Sit with us' }] },
    handoff: { hooks: [{ text: 'Sit with us' }], caption: 'Join us.' },
  });
  const shown = await customer.pieceShow('p1');
  const approved = await customer.pieceApprove('ada', 'p1', shown.piece.updated_at, ['beat-1']);
  assert.equal(approved.piece.status, 'approved');
  assert.equal(approved.approved?.by, 'ada');
});

test('a save that changes only timing or notes keeps the approval', async () => {
  const { customer, save } = await approvedOnce();
  await save(
    [
      { beat: 1, from: 0, to: 3, text: 'Founders, breathe' },
      { beat: 2, from: 3, to: 9, text: 'Sit with us' },
    ],
    'Join us Thursday.',
    'Crop the cup',
  );
  const shown = await customer.pieceShow('p1');
  assert.equal(shown.piece.status, 'approved');
  assert.equal(shown.approved?.by, 'ada');
  assert.deepEqual(shown.changes, []);
});

test('Approve all approves every change, and one at a time the last one approves the brief', async () => {
  const { customer, save } = await approvedOnce();
  await save(
    [
      { beat: 1, text: 'Founders, breathe' },
      { beat: 2, text: 'Sit with us, Thursday' },
    ],
    'Join us on Thursday night.',
  );
  let shown = await customer.pieceShow('p1');
  assert.equal(shown.piece.status, 'drafted');
  assert.deepEqual(
    shown.changes!.map((c) => c.id),
    ['beat-2', 'caption'],
  );

  await assert.rejects(
    customer.pieceApprove('ada', 'p1', shown.piece.updated_at, ['beat-9']),
    /No change beat-9 is waiting/,
  );
  shown = await customer.pieceApprove('ada', 'p1', shown.piece.updated_at, ['caption']);
  assert.equal(shown.piece.status, 'drafted');
  assert.deepEqual(shown.accepted, ['caption']);
  shown = await customer.pieceApprove('ada', 'p1', shown.piece.updated_at, ['caption', 'beat-2']);
  assert.equal(shown.piece.status, 'approved');
  assert.deepEqual(shown.accepted, []);

  await save(
    [
      { beat: 1, text: 'Founders, rest' },
      { beat: 2, text: 'Sit with us, Thursday' },
    ],
    'Join us on Thursday night.',
  );
  shown = await customer.pieceShow('p1');
  assert.deepEqual(
    shown.changes!.map((c) => [c.id, c.before, c.after]),
    [['beat-1', 'Founders, breathe', 'Founders, rest']],
    'against the last approval, not the first',
  );
  shown = await customer.pieceApprove('ada', 'p1', shown.piece.updated_at);
  assert.equal(shown.piece.status, 'approved', 'Approve all');
});

test('a saved brief clears the changes approved one at a time', async () => {
  const { customer, save } = await approvedOnce();
  await save(
    [
      { beat: 1, text: 'Founders, rest' },
      { beat: 2, text: 'Sit with us, Thursday' },
    ],
    'Join us Thursday.',
  );
  const shown = await customer.pieceShow('p1');
  await customer.pieceApprove('ada', 'p1', shown.piece.updated_at, ['beat-1']);
  await save(
    [
      { beat: 1, text: 'Founders, rest' },
      { beat: 2, text: 'Sit with us on Thursday' },
    ],
    'Join us Thursday.',
  );
  assert.deepEqual((await customer.pieceShow('p1')).accepted, []);
});

test('the brief card strikes the old words and marks the new, and sums up what is approved and what waits', async () => {
  assert.deepEqual(diff('Shot on the back porch.', 'Made at the wheel, start to finish.'), {
    pre: '',
    del: 'Shot on the back porch.',
    ins: 'Made at the wheel, start to finish.',
    post: '',
  });
  assert.deepEqual(
    diff('Bring a friend. Book a wheel.', 'Bring a friend. Leave with two bowls. Book a wheel.'),
    { pre: 'Bring a friend. ', del: '', ins: 'Leave with two bowls.', post: ' Book a wheel.' },
  );
  assert.deepEqual(diff(null, 'New words'), { pre: '', del: '', ins: 'New words', post: '' });

  const { customer, save } = await approvedOnce();
  let shown = await customer.pieceShow('p1');
  assert.deepEqual(
    status(shown).map((l) => `${l.name} ${l.value}`),
    ['Hook approved', 'Script approved', 'Caption approved', 'Clips 0 of 2 in', 'Checks passed'],
  );

  await save(
    [
      { beat: 1, text: 'Founders, breathe' },
      { beat: 2, text: 'Sit with us at the quiet table' },
    ],
    'Join us Thursday at the quiet table.',
  );
  shown = await customer.pieceShow('p1');
  assert.equal(waiting(shown).length, 1, 'the caption that repeats the beat comes with it');
  const change = beatChange(shown, 2)!;
  assert.equal(changesHeading(waiting(shown).length), '1 change since you approved');
  assert.equal(changeTitle(change), 'Beat 2: “at the quiet table”');
  assert.equal(partChange(shown, 'Caption'), change);
  assert.equal(partEdit(change, 'Caption')?.after, 'Join us Thursday at the quiet table.');
  assert.deepEqual(
    status(shown).map((l) => `${l.name} ${l.value}`),
    [
      'Hook approved',
      'Script 1 to approve',
      'Caption in change 1',
      'Clips 0 of 2 in',
      'Checks passed',
    ],
  );
});

test('an edit on the card waits for Approve as changes, and approving it keeps it', async () => {
  const { customer, later } = await approvedOnce();
  later(1000);
  let shown = await customer.pieceShow('p1');
  assert.equal(editable(shown), true);
  const draft = draftOf(shown);
  assert.equal(editOf(shown, draft), null, 'nothing typed is nothing to save');
  draft.beats[1]!.text = 'Sit with us, Thursday ';
  draft.caption = 'Join us Thursday night.';
  const edit = editOf(shown, draft)!;
  assert.deepEqual(
    edit,
    { beats: [{ beat: 2, text: 'Sit with us, Thursday ' }], caption: 'Join us Thursday night.' },
    'only the words changed are sent',
  );

  const seen = shown.piece.updated_at;
  shown = await customer.pieceEdit('ada', 'p1', seen, edit);
  assert.equal(shown.piece.status, 'drafted', 'an edit waits for Approve');
  assert.equal(shown.beats[1]!.text, 'Sit with us, Thursday', 'trimmed');
  assert.equal(shown.handoff!.caption, 'Join us Thursday night.');
  assert.deepEqual(
    waiting(shown).map((c) => c.id),
    ['beat-2', 'caption'],
  );
  await assert.rejects(
    customer.pieceEdit('ada', 'p1', seen, { caption: 'Older' }),
    /changed after this card showed it/,
    'an edit never overwrites one it did not see',
  );

  shown = await customer.pieceApprove('ada', 'p1', shown.piece.updated_at);
  assert.equal(shown.piece.status, 'approved');
  assert.equal(shown.handoff!.caption, 'Join us Thursday night.');
});

test('an edit back to the approved words keeps the approval, and an edit is refused where it does not fit', async () => {
  const { customer, later } = await approvedOnce();
  later(1000);
  let shown = await customer.pieceShow('p1');
  shown = await customer.pieceEdit('ada', 'p1', shown.piece.updated_at, {
    beats: [{ beat: 2, text: 'Sit with us now' }],
  });
  assert.equal(shown.piece.status, 'drafted');
  later(1000);
  shown = await customer.pieceEdit('ada', 'p1', shown.piece.updated_at, {
    beats: [{ beat: 2, text: 'Sit with us' }],
  });
  assert.equal(shown.piece.status, 'approved', 'back to what was approved');
  later(1000);
  const same = await customer.pieceEdit('ada', 'p1', shown.piece.updated_at, {
    beats: [{ beat: 2, text: 'Sit with us' }],
  });
  assert.equal(same.piece.updated_at, shown.piece.updated_at, 'the same words save nothing');

  await assert.rejects(
    customer.pieceEdit('ada', 'p1', shown.piece.updated_at, { beats: [{ beat: 9, text: 'x' }] }),
    /no beat 9/,
  );
  await assert.rejects(
    customer.pieceEdit('ada', 'p1', shown.piece.updated_at, {
      beats: [{ beat: 1, text: 'x'.repeat(301) }],
    }),
    /under 300/,
  );
  await assert.rejects(
    customer.pieceEdit('ada', 'p1', shown.piece.updated_at, { caption: 'x'.repeat(2201) }),
    /under 2200/,
  );
  await customer.pieceSave('ada', {
    id: 'p1',
    signal: 'posted',
    url: 'https://www.instagram.com/reel/abc/',
  });
  const posted = await customer.pieceShow('p1');
  assert.equal(editable(posted), false);
  await assert.rejects(
    customer.pieceEdit('ada', 'p1', posted.piece.updated_at, { caption: 'Late' }),
    /before it is posted/,
  );
});

test('beats are named in a phrase: one, two, a run of three or more as a range, and a comma before the last and', () => {
  assert.equal(beatsNamed([4]), 'Beat 4');
  assert.equal(beatsNamed([5, 4]), 'Beats 4 and 5');
  assert.equal(beatsNamed([1, 2, 3, 6]), 'Beats 1 to 3 and 6');
  assert.equal(beatsNamed([1, 3, 5]), 'Beats 1, 3, and 5');
  assert.equal(beatsNamed([1, 2, 3, 5, 7, 8, 9, 9]), 'Beats 1 to 3, 5, and 7 to 9');
});

test("a saved brief's beat sheet is the whole of it: a beat it names that the piece lacks is added, and a beat keeps its recording steps when the sheet gives none", async () => {
  const { customer } = await readyCustomer();
  await customer.pieceSave('ada', {
    signal: 'planned',
    week: '2026-W46',
    offer: 'supper',
    format: 'teaser',
    kind: 'reel',
    destination: 'https://supper.example/',
  });
  const save = (beats: { beat: number; text: string; shot?: string }[]) =>
    customer.pieceSave('ada', {
      id: 'p1',
      signal: 'edited',
      brief: { title: 'The quiet table', beats },
    });
  await save([{ beat: 1, text: 'Plans change', shot: 'Record the chat' }]);
  await save([
    { beat: 2, text: 'Then dinner' },
    { beat: 1, text: 'Plans changed' },
  ]);
  const shown = await customer.pieceShow('p1');
  assert.deepEqual(
    shown.beats.map((b) => [b.beat, b.text, b.shot ?? null, b.options]),
    [
      [1, 'Plans changed', 'Record the chat', []],
      [2, 'Then dinner', null, []],
    ],
  );
});
