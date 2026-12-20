import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Customer, aesGcmVault, type Events } from '../src/index.ts';
import {
  approvePiece,
  brandSave,
  CALENDAR_KEY,
  eventsStandIn,
  KEY,
  sqlite,
  T0,
} from './fixtures.ts';

// A brand's object takes the next request while one waits on an outside call (ADR-0030). These hold an
// outside call open, run a second request meanwhile, then let the first finish.

/** A call that waits until `open` is called, with `reached` settling once the call is waiting. */
function hold() {
  let open!: () => void;
  let reached!: () => void;
  const opened = new Promise<void>((resolve) => {
    open = resolve;
  });
  const arrived = new Promise<void>((resolve) => {
    reached = resolve;
  });
  return {
    open,
    reached: arrived,
    wait: () => {
      reached();
      return opened;
    },
  };
}

/** A customer whose event platform's `verify` or `list` waits on `held` when it is set. */
function customer() {
  const { events: inner } = eventsStandIn();
  const gate: { verify?: ReturnType<typeof hold>; list?: ReturnType<typeof hold> } = {};
  const events: Events = {
    ...inner,
    async verify(key) {
      await gate.verify?.wait();
      return inner.verify(key);
    },
    async list(key, range) {
      await gate.list?.wait();
      return inner.list(key, range);
    },
  };
  let n = 0;
  const made = new Customer(sqlite(), {
    vault: aesGcmVault(KEY),
    events,
    now: () => T0,
    newId: () => `p${++n}`,
  });
  return { customer: made, gate };
}

async function linkFrom(made: Customer) {
  await made.addUser('ada');
  const { missing } = await made.status('ada', 'https://content.example/customers/acme');
  return new URL(missing[0]!.link).searchParams.get('t')!;
}

test('a one-time link given twice while the event platform checks the key connects once', async () => {
  const { customer: made, gate } = customer();
  const token = await linkFrom(made);
  gate.verify = hold();
  const first = made.connect(token, CALENDAR_KEY);
  await gate.verify.reached;
  const { verify } = gate;
  delete gate.verify;
  const second = await made.connect(token, CALENDAR_KEY);
  verify.open();
  assert.deepEqual(second, { ok: true, calendar: 'Supper calendar' });
  assert.deepEqual(await first, {
    ok: false,
    problem: 'This link has expired or was already used. Ask Claude for a new one.',
  });
});

test('numbers reported while results are read from the event platform are kept', async () => {
  const { customer: made, gate } = customer();
  await made.connect(await linkFrom(made), CALENDAR_KEY);
  await brandSave(made, 'ada', {
    base_version: 0,
    reason: 'First',
    sections: { voice: 'Warm' },
    offers: [{ id: 'supper', name: 'Supper', pattern: 'series' }],
  });
  await made.pieceSave('ada', {
    signal: 'planned',
    week: '2026-W46',
    offer: 'supper',
    format: 'teaser',
    kind: 'reel',
    destination: 'https://luma.com/supper-nov',
  });
  await made.pieceSave('ada', { id: 'p1', signal: 'drafted', brief: { title: 'Hook' } });
  await approvePiece(made, 'ada', 'p1');
  await made.pieceSave('ada', { id: 'p1', signal: 'posted', posted_at: '2026-11-10' });

  gate.list = hold();
  const reading = made.resultsRead({ from: '2026-11-09', to: '2026-11-15' });
  await gate.list.reached;
  await made.pieceSave('ada', { id: 'p1', signal: 'reported', numbers: { views: 1200 } });
  gate.list.open();
  const read = await reading;
  assert.deepEqual(read.pieces[0]!.reported, { views: 1200 });
  const [piece] = await made.piecesList();
  assert.deepEqual(piece!.reported, { views: 1200 }, 'the numbers reported meanwhile stay');
  assert.ok(piece!.results, 'and the results read are kept beside them');
});
