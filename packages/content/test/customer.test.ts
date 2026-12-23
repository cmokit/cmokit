import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  CALENDAR_KEY,
  approvePiece,
  brandSave,
  brief,
  guest,
  newCustomer,
  T0,
  readyCustomer,
} from './fixtures.ts';
import { INVITE_MS } from '../src/customer.ts';
import { TAP_SECONDS } from '../src/taps.ts';
import type { InstagramApp } from '../src/instagram.ts';
import type { MetaAdsApp } from '../src/meta.ts';

const BASE = 'https://content.example/customers/acme';

test('a missing calendar gets a one-time link, and the key given on its page is kept sealed', async () => {
  const { customer, sql } = newCustomer();
  const status = await customer.status('ada', BASE);
  assert.equal(status.access, 'active');
  assert.equal(status.missing.length, 1);
  assert.equal(status.missing[0]!.optional, true);
  const token = new URL(status.missing[0]!.link).searchParams.get('t')!;
  assert.ok(status.missing[0]!.link.startsWith(`${BASE}/connect?t=`));

  assert.deepEqual(await customer.linkFor(token), {
    vendor: 'stand-in',
    label: 'Stand-in Events',
    help: 'Make a key in the stand-in.',
  });
  assert.deepEqual(await customer.connect(token, 'wrong'), {
    ok: false,
    problem: 'Stand-in Events did not accept that key. Check it and try again.',
  });
  assert.deepEqual(await customer.connect(token, CALENDAR_KEY), {
    ok: true,
    calendar: 'Supper calendar',
  });
  assert.equal(await customer.linkFor(token), undefined, 'a link works once');
  assert.equal((await customer.connect(token, CALENDAR_KEY)).ok, false);

  const stored = JSON.stringify(sql.all('SELECT * FROM connections'));
  assert.doesNotMatch(stored, new RegExp(CALENDAR_KEY), 'the key is kept only sealed');
  assert.doesNotMatch(
    JSON.stringify(sql.all('SELECT * FROM links')),
    new RegExp(token),
    'a link is kept only hashed',
  );
  const after = await customer.status('ada', BASE);
  assert.deepEqual(after.missing, []);
  assert.equal(after.connections[0]!.calendar, 'Supper calendar');
});

test('Instagram is offered where the account page connects it, and each connection disconnects on its own page', async () => {
  const { customer, sql } = await readyCustomer();
  assert.deepEqual(
    (await customer.status('ada', BASE)).missing,
    [],
    "without the account page's address, no Instagram",
  );
  const offered = await customer.status('ada', BASE, { instagram: 'https://app.example/waitlist' });
  assert.deepEqual(offered.missing, [
    {
      what: 'instagram',
      vendor: 'instagram',
      label: 'Instagram',
      optional: true,
      link: 'https://app.example/waitlist',
    },
  ]);
  assert.deepEqual(
    offered.connections.map((c) => [c.vendor, c.label]),
    [['stand-in', 'Stand-in Events']],
  );

  await customer.instagramSave('ada', '999', 'acmebrand', 'token');
  const both = await customer.status('ada', BASE, { instagram: 'https://app.example/waitlist' });
  assert.deepEqual(both.missing, []);
  assert.deepEqual(both.connections.map((c) => c.label).sort(), ['Instagram', 'Stand-in Events']);

  const pages = {
    instagram: 'https://app.example/instagram/connect?b=acme',
    events: 'https://app.example/events/connect?b=acme',
  };
  assert.deepEqual(
    (await customer.status('ada', BASE, pages)).connections.map((c) => [c.label, c.page]).sort(),
    [
      ['Instagram', pages.instagram],
      ['Stand-in Events', pages.events],
    ],
    'each ready connection links to its page, where it is disconnected',
  );
  assert.deepEqual(await customer.connection('instagram'), {
    label: 'Instagram',
    name: '@acmebrand',
  });
  assert.deepEqual(await customer.connection('events'), {
    label: 'Stand-in Events',
    name: 'Supper calendar',
  });

  await customer.eventsDisconnect();
  assert.deepEqual(
    sql.all('SELECT vendor FROM connections').map((r) => r.vendor),
    ['instagram'],
  );
  assert.deepEqual(await customer.connection('events'), { label: 'Stand-in Events', name: null });
  const missing = (await customer.status('ada', BASE, pages)).missing;
  assert.deepEqual(
    missing,
    [
      {
        what: 'event platform',
        vendor: 'stand-in',
        label: 'Stand-in Events',
        optional: true,
        link: pages.events,
      },
    ],
    'with the account page, a missing event platform links to its page, not a one-time link',
  );
  await customer.instagramDisconnect();
  assert.deepEqual(sql.all('SELECT vendor FROM connections'), []);
});

test("the event platform's page makes a one-time link for its key", async () => {
  const { customer, sql } = newCustomer();
  const link = await customer.eventsLink('ada', BASE);
  assert.ok(link.startsWith(`${BASE}/connect?t=`));
  assert.equal(sql.all('SELECT vendor FROM links')[0]!.vendor, 'stand-in');
});

test('Meta ads are offered where the account page connects them, kept with their ad accounts, and disconnect on their own', async () => {
  const { customer, sql } = await readyCustomer();
  const offered = await customer.status('ada', BASE, { meta: 'https://app.example/' });
  assert.deepEqual(offered.missing, [
    {
      what: 'meta ads',
      vendor: 'meta',
      label: 'Meta ads',
      optional: true,
      link: 'https://app.example/',
    },
  ]);
  assert.equal(await customer.metaAds(), null);

  await customer.metaSave('ada', 'su-1', 'system-token', []);
  assert.deepEqual(
    await customer.metaAds(),
    { adAccounts: [] },
    'connected with no ad account yet',
  );
  const adAccounts = [{ id: 'act_1', name: 'Acme ads', currency: 'USD', status: 'active' }];
  await customer.metaSave('ada', 'su-1', 'system-token', adAccounts);
  assert.deepEqual(await customer.metaAds(), { adAccounts });
  const connected = await customer.status('ada', BASE, { meta: 'https://app.example/' });
  assert.deepEqual(connected.missing, []);
  assert.deepEqual(
    connected.connections.find((c) => c.vendor === 'meta'),
    {
      vendor: 'meta',
      label: 'Meta ads',
      calendar: 'Acme ads',
      connected_at: connected.connections.find((c) => c.vendor === 'meta')!.connected_at,
      page: 'https://app.example/',
    },
  );
  const row = sql.all('SELECT sealed FROM connections WHERE vendor = ?', 'meta')[0];
  assert.doesNotMatch(String(row!.sealed), /system-token/, 'the token is sealed');

  await customer.metaDisconnect();
  assert.equal(await customer.metaAds(), null);
  assert.deepEqual(sql.all(`SELECT name FROM settings WHERE name = 'meta_ad_accounts'`), []);
});

/** Instagram and Meta ads stand-ins that only hear which tokens CMOKit revokes at Meta, refusing those named. */
function revokes(refused: string[] = []) {
  const revoked: string[] = [];
  const revoke = async (token: string) => {
    if (refused.includes(token)) throw new Error('Meta refused');
    revoked.push(token);
  };
  return {
    revoked,
    more: {
      instagram: { revoke } as unknown as InstagramApp,
      meta: { revoke } as unknown as MetaAdsApp,
    },
  };
}

test('disconnecting Instagram or Meta ads revokes its token at Meta, unless the other connection still uses it', async () => {
  const { revoked, more } = revokes();
  const { customer, sql } = await readyCustomer({}, more);
  await customer.instagramSave('ada', '999', 'acmebrand', 'ig-token', {
    id: 'page-1',
    name: 'Acme',
    token: 'page-token',
  });
  await customer.metaSave('ada', 'su-1', 'ads-token', []);
  await customer.instagramDisconnect();
  assert.deepEqual(revoked, ['ig-token']);
  await customer.metaDisconnect();
  assert.deepEqual(revoked, ['ig-token', 'ads-token']);

  await customer.instagramSave('ada', '999', 'acmebrand', 'shared-token');
  await customer.metaSave('ada', 'su-1', 'shared-token', []);
  await customer.instagramDisconnect();
  assert.deepEqual(
    revoked,
    ['ig-token', 'ads-token'],
    'a token Meta ads still uses is kept working',
  );
  await customer.metaDisconnect();
  assert.deepEqual(revoked, ['ig-token', 'ads-token', 'shared-token']);
  assert.deepEqual(
    sql.all(
      `SELECT vendor FROM connections WHERE vendor IN ('instagram', 'instagram_messages', 'meta')`,
    ),
    [],
  );
});

test('a revoke Meta refuses never stops the disconnect', async () => {
  const { revoked, more } = revokes(['ig-token']);
  const { customer, sql } = await readyCustomer({}, more);
  await customer.instagramSave('ada', '999', 'acmebrand', 'ig-token');
  await customer.instagramDisconnect();
  assert.deepEqual(revoked, []);
  assert.deepEqual(
    sql.all(`SELECT vendor FROM connections WHERE vendor = 'instagram'`),
    [],
    'the token is forgotten all the same',
  );
});

test('erasing a brand revokes its Instagram and Meta ads tokens at Meta, once each', async () => {
  const { revoked, more } = revokes();
  const { customer } = await readyCustomer({}, more);
  await customer.instagramSave('ada', '999', 'acmebrand', 'shared-token');
  await customer.metaSave('ada', 'su-1', 'shared-token', []);
  assert.deepEqual(await customer.leave('ada'), { erased: true });
  assert.deepEqual(revoked, ['shared-token']);
});

test('a one-time link expires within minutes', async () => {
  const { customer, later } = newCustomer();
  const token = new URL((await customer.status('ada', BASE)).missing[0]!.link).searchParams.get(
    't',
  )!;
  later(16 * 60_000);
  assert.equal(await customer.linkFor(token), undefined);
  assert.equal((await customer.connect(token, CALENDAR_KEY)).ok, false);
});

test('the brand context changes only with an approval, from the current version, and restores exactly', async () => {
  const { customer } = newCustomer();
  assert.deepEqual(await customer.brandRead(), {
    version: 0,
    context: { sections: {}, offers: [] },
    at: null,
  });
  await assert.rejects(
    customer.brandChange('ada', { base_version: 0, reason: ' ', sections: { voice: 'Warm' } }),
    /reason/,
  );
  await assert.rejects(
    customer.brandChange('ada', {
      base_version: 0,
      reason: 'x',
      sections: { tone: 'Warm' } as never,
    }),
    /no section tone/,
  );

  const proposed = await customer.brandChange('ada', {
    base_version: 0,
    reason: 'First',
    sections: { voice: 'Warm', values: 'No cure claims' },
  });
  assert.deepEqual(proposed, {
    proposal: {
      id: 'c1',
      base_version: 0,
      reason: 'First',
      signals: [],
      restored_from: null,
      by: 'ada',
      at: '2026-11-09T12:00:00.000Z',
      saved: null,
    },
    before: { sections: {}, offers: [] },
    after: { sections: { voice: 'Warm', values: 'No cure claims' }, offers: [] },
  });
  assert.equal((await customer.brandRead()).version, 0, 'a proposal saves nothing');
  const approved = await customer.brandApprove('bea', 'c1');
  assert.equal(approved.proposal.saved, 1);
  assert.deepEqual(
    await customer.brandApprove('bea', 'c1'),
    approved,
    'a second tap saves nothing more',
  );
  assert.equal((await customer.brandRead()).version, 1);
  await assert.rejects(
    customer.brandChange('ada', { base_version: 0, reason: 'Stale', sections: { voice: 'Cold' } }),
    /now version 1/,
  );
  await assert.rejects(
    customer.brandChange('ada', { base_version: 1, reason: 'Same', sections: { voice: 'Warm' } }),
    /changes nothing/,
  );

  await brandSave(customer, 'ada', {
    base_version: 1,
    reason: 'Five edits shortened the hook',
    signals: ['p1', 'p2'],
    sections: { voice: 'Warm and short', values: '' },
    offers: [{ id: 'supper', name: 'Supper', pattern: 'series' }],
  });
  const second = await customer.brandRead();
  assert.deepEqual(second.context, {
    sections: { voice: 'Warm and short' },
    offers: [{ id: 'supper', name: 'Supper', pattern: 'series' }],
  });

  await brandSave(customer, 'bob', { base_version: 2, reason: 'Undo', restore: 1 });
  const third = await customer.brandRead();
  assert.equal(third.version, 3);
  assert.deepEqual(third.context, {
    sections: { voice: 'Warm', values: 'No cure claims' },
    offers: [],
  });
  const history = await customer.brandHistory();
  assert.deepEqual(
    history.map((v) => [v.version, v.approved_by, v.reason, v.restored_from]),
    [
      [3, 'bob', 'Undo', 1],
      [2, 'ada', 'Five edits shortened the hook', null],
      [1, 'bea', 'First', null],
    ],
  );
  assert.deepEqual(history[1]!.signals, ['p1', 'p2']);
  await assert.rejects(
    customer.brandChange('ada', {
      base_version: 3,
      reason: 'x',
      offers: [{ id: 'Bad Id', name: 'x', pattern: 'series' }],
    }),
    /lower-case/,
  );
});

test('a newer proposal replaces one still waiting, and a proposal is not saved over a newer version', async () => {
  const { customer } = await readyCustomer();
  const first = await customer.brandChange('ada', {
    base_version: 1,
    reason: 'Warmer',
    sections: { voice: 'Warmer' },
  });
  const second = await customer.brandChange('ada', {
    base_version: 1,
    reason: 'Shorter',
    sections: { voice: 'Short' },
  });
  await assert.rejects(customer.brandApprove('ada', first.proposal.id), /newer one replaced it/);
  assert.deepEqual(
    second.before.sections.voice,
    'Warm, plain, short.\n\n- **No** hype',
    'the card shows the context the change was made from',
  );

  // A version saved some other way between the proposal and the tap, as a restore from a backup would.
  const { customer: other, sql } = await readyCustomer();
  const waiting = await other.brandChange('ada', {
    base_version: 1,
    reason: 'Warmer',
    sections: { voice: 'Warmer' },
  });
  sql.all(
    "INSERT INTO brand (version, context, approved_by, at, reason, signals, restored_from) VALUES (2, '{\"sections\":{},\"offers\":[]}', 'ada', 0, 'x', '[]', NULL)",
  );
  await assert.rejects(other.brandApprove('ada', waiting.proposal.id), /changed to version 2/);
});

test('a piece is planned with its tracked link, and every signal is kept', async () => {
  const { customer } = await readyCustomer();
  await assert.rejects(
    customer.pieceSave('ada', {
      signal: 'planned',
      week: '2026-W47',
      offer: 'nope',
      format: 'teaser',
      kind: 'reel',
    }),
    /No offer nope/,
  );
  await assert.rejects(
    customer.pieceSave('ada', {
      signal: 'planned',
      week: '2026-W47',
      offer: 'supper',
      format: 'teaser',
      kind: 'reel',
    }),
    /destination/,
  );
  const planned = await customer.pieceSave('ada', {
    signal: 'planned',
    week: '2026-W47',
    offer: 'supper',
    format: 'teaser',
    kind: 'reel',
    destination: 'https://luma.com/supper-nov',
  });
  assert.equal(planned.id, 'p1');
  assert.equal(planned.audience, 'primary');
  assert.equal(planned.brand_version, 1);
  assert.deepEqual(planned.links, {
    instagram:
      'https://luma.com/supper-nov?utm_source=instagram&utm_medium=social&utm_campaign=supper&utm_content=p1',
  });

  await assert.rejects(
    customer.pieceSave('ada', { id: 'p1', signal: 'approved' } as never),
    /tapping Approve on the brief card/,
  );
  await assert.rejects(customer.pieceShow('p1'), /no brief yet/);
  await customer.pieceSave('ada', { id: 'p1', signal: 'drafted', brief: brief('Hook A') });
  await customer.pieceSave('ada', { id: 'p1', signal: 'edited', brief: brief('Hook B') });
  await assert.rejects(customer.pieceSave('ada', { id: 'p1', signal: 'posted' }), /approved/);
  await customer.pieceSave('ada', {
    id: 'p1',
    signal: 'rejected',
    reason: 'weak_hook',
    note: 'Too slow',
  });
  await assert.rejects(approvePiece(customer, 'ada', 'p1'), /was rejected/);
  await customer.pieceSave('ada', { id: 'p1', signal: 'edited', brief: brief('Hook C') });
  const approved = await approvePiece(customer, 'ada', 'p1');
  assert.deepEqual(approved.approved, { by: 'ada', at: '2026-11-09T12:00:00.000Z' });
  assert.equal(approved.piece.status, 'approved');
  assert.equal(approved.brief?.title, 'Hook C');
  const posted = await customer.pieceSave('ada', {
    id: 'p1',
    signal: 'posted',
    posted_at: '2026-11-10',
  });
  assert.equal(posted.status, 'posted');
  assert.equal(posted.posts[0]!.at, '2026-11-10');
  await assert.rejects(
    customer.pieceSave('ada', { id: 'p1', signal: 'reported', numbers: { vibes: 3 } }),
    /vibes/,
  );
  await assert.rejects(
    customer.pieceSave('ada', { id: 'p1', signal: 'reported', numbers: { revenue: 30 } }),
    /currency/,
  );
  const reported = await customer.pieceSave('ada', {
    id: 'p1',
    signal: 'reported',
    numbers: { views: 1200, skip_rate: 0.4 },
  });
  assert.deepEqual(reported.reported, { views: 1200, skip_rate: 0.4 });

  const signals = await customer.signals('p1');
  assert.deepEqual(
    signals.map((s) => s.kind),
    ['planned', 'drafted', 'edited', 'rejected', 'edited', 'approved', 'posted', 'reported'],
  );
  assert.deepEqual(signals[2]!.data, { brief: { title: 'Hook B' } });
  assert.deepEqual(
    signals[5]!.data,
    { brief: approved.brief, beats: [], handoff: null },
    'the approval keeps the brief as approved',
  );
  assert.deepEqual(signals[3]!.data, { reason: 'weak_hook', note: 'Too slow' });
  assert.deepEqual(
    (await customer.piecesList({ status: 'posted' })).map((p) => p.id),
    ['p1'],
  );
  assert.deepEqual(await customer.piecesList({ week: '2026-W48' }), []);
});

test('a brief is saved as fields, and approved only as the card showed it', async () => {
  const { customer, later } = await readyCustomer();
  await customer.pieceSave('ada', {
    signal: 'planned',
    week: '2026-W47',
    offer: 'supper',
    format: 'teaser',
    kind: 'reel',
    destination: 'https://luma.com/supper-nov',
  });
  const draft = (b: object) =>
    customer.pieceSave('ada', { id: 'p1', signal: 'drafted', brief: b as never });
  await assert.rejects(draft({ emotion: 'calm' }), /its title/);
  await assert.rejects(
    draft({ title: 'T', notes: '| Beat | Shot |\n|---|---|\n| 1 | x |' }),
    /not as a table in its notes/,
  );
  await assert.rejects(draft({ title: 'T', promote: 'yes' }), /true or false/);
  await assert.rejects(draft({ title: 'T', ai: { level: 'L9' } }), /ai level/);
  await assert.rejects(draft({ title: 'T', beats: [{ beat: 1, from: 2 }] }), /both from and to/);
  await assert.rejects(
    draft({ title: 'T', beats: [{ beat: 1, from: 2, to: 1 }] }),
    /end after it starts/,
  );

  const saved = await draft({
    title: 'The quiet table',
    emotion: 'calm',
    structure: 'problem, turn, invite',
    seconds: 12,
    promote: true,
    ai: { level: 'L1', check: 'Captions only' },
    flags: ['names a venue'],
    notes: 'Post Thursday.',
    beats: [
      {
        beat: 1,
        from: 0,
        to: 2,
        text: 'Founders, breathe',
        line: 'Breathe.',
        need: 'Close on coffee',
      },
    ],
  });
  assert.deepEqual(saved.brief, {
    title: 'The quiet table',
    emotion: 'calm',
    structure: 'problem, turn, invite',
    seconds: 12,
    promote: true,
    ai: { level: 'L1', check: 'Captions only' },
    flags: ['names a venue'],
    notes: 'Post Thursday.',
  });
  assert.deepEqual(saved.beats, [
    {
      beat: 1,
      seconds: { from: 0, to: 2 },
      text: 'Founders, breathe',
      line: 'Breathe.',
      need: 'Close on coffee',
      options: [],
    },
  ]);

  const shown = await customer.pieceShow('p1');
  assert.equal(shown.piece.status, 'drafted');
  assert.equal(shown.approved, null);
  assert.deepEqual(shown.offer, { name: 'Supper', goal: null });
  assert.equal(shown.experiment, null);

  later(60_000);
  await customer.pieceSave('ada', {
    id: 'p1',
    signal: 'edited',
    brief: { title: 'The quieter table' },
  });
  await assert.rejects(
    customer.pieceApprove('ada', 'p1', shown.piece.updated_at),
    /changed after this card showed it/,
  );
  const fresh = await customer.pieceShow('p1');
  const approved = await customer.pieceApprove('bea', 'p1', fresh.piece.updated_at);
  assert.deepEqual(approved.approved, { by: 'bea', at: '2026-11-09T12:01:00.000Z' });
  later(60_000);
  assert.deepEqual(
    await customer.pieceApprove('ada', 'p1', fresh.piece.updated_at),
    approved,
    'a second tap records nothing',
  );
  assert.equal((await customer.signals('p1')).filter((x) => x.kind === 'approved').length, 1);

  const renamed = await customer.pieceSave('ada', {
    id: 'p1',
    signal: 'edited',
    brief: { title: 'Quieter still' },
  });
  assert.equal(
    renamed.status,
    'approved',
    'a save that changes nothing the audience sees or hears keeps the approval',
  );
  const redrafted = await customer.pieceSave('ada', {
    id: 'p1',
    signal: 'edited',
    brief: { title: 'Quieter still', beats: [{ beat: 1, text: 'Founders, rest' }] },
  });
  assert.equal(redrafted.status, 'drafted');
  assert.equal(
    redrafted.approved,
    null,
    'a brief whose words changed after approval needs approving again',
  );
  assert.deepEqual(
    (await customer.pieceMake('p1')).paused,
    { waiting: 1 },
    'the make card pauses until the change is approved',
  );
});

test('offers come with upcoming events, and past ones when asked', async () => {
  const { customer, calls } = await readyCustomer();
  const found = await customer.offersList();
  assert.equal(found.calendar, 'Supper calendar');
  assert.deepEqual(
    found.offers.map((o) => o.id),
    ['supper'],
  );
  assert.deepEqual(
    found.upcoming.map((e) => e.id),
    ['evt-1', 'evt-2'],
  );
  assert.deepEqual(found.past, []);
  assert.ok(
    calls.filter((c) => c.call === 'list').every((c) => c.key === CALENDAR_KEY),
    'the key is opened only to call the vendor',
  );
  await customer.offersList({ past_days: 365 });
  assert.equal(calls.filter((c) => c.call === 'list').length, 3);

  const { customer: bare } = newCustomer();
  assert.deepEqual(await bare.offersList(), { offers: [], upcoming: [], past: [], calendar: null });
});

test('results count nothing as 0 that was never read or reported', async () => {
  const { customer } = newCustomer();
  await customer.addUser('ada');
  await brandSave(customer, 'ada', {
    base_version: 0,
    reason: 'First version',
    sections: { positioning: 'A tool for makers.' },
    offers: [{ id: 'waitlist', name: 'Waitlist', pattern: 'series' }],
  });
  await customer.pieceSave('ada', {
    signal: 'planned',
    week: '2026-W46',
    offer: 'waitlist',
    kind: 'reel',
    format: 'teaser',
    destination: 'https://example.com/',
  });
  await customer.pieceSave('ada', { id: 'p1', signal: 'drafted', brief: brief('b') });
  await approvePiece(customer, 'ada', 'p1');
  await customer.pieceSave('ada', { id: 'p1', signal: 'posted', posted_at: '2026-11-10' });

  const results = await customer.resultsRead({ from: '2026-11-09', to: '2026-11-15' });
  assert.equal(results.event_platform, 'not connected');
  assert.equal(results.unattributed, null, 'nothing was read, so nothing is unattributed');
  assert.deepEqual(results.by_kind, {
    reel: {
      pieces: 1,
      registrations: null,
      check_ins: null,
      views: null,
      reported_conversions: null,
    },
  });

  await customer.pieceSave('ada', { id: 'p1', signal: 'reported', numbers: { views: 0 } });
  const reported = await customer.resultsRead({ from: '2026-11-09', to: '2026-11-15' });
  assert.equal(reported.by_kind.reel!.views, 0, 'a reported 0 is a 0');
});

test('results join each piece to its registrations, beside what the person reported', async () => {
  const { customer } = await readyCustomer({
    'evt-1': [
      guest('p1', 2500, true),
      guest('p1', 2500),
      guest('p2'),
      guest(null),
      guest('px-unknown'),
    ],
    'evt-2': [guest('p1', 2500)],
  });
  const plan = {
    signal: 'planned' as const,
    week: '2026-W46',
    offer: 'supper',
    kind: 'reel',
    destination: 'https://luma.com/supper-nov',
  };
  await customer.pieceSave('ada', { ...plan, format: 'teaser' });
  await customer.pieceSave('ada', { ...plan, format: 'spotlight', audience: 'secondary' });
  for (const id of ['p1', 'p2']) {
    await customer.pieceSave('ada', { id, signal: 'drafted', brief: brief('b') });
    await approvePiece(customer, 'ada', id);
    await customer.pieceSave('ada', { id, signal: 'posted', posted_at: '2026-11-10' });
  }
  await customer.pieceSave('ada', { id: 'p1', signal: 'reported', numbers: { views: 900 } });

  const results = await customer.resultsRead({ from: '2026-11-09', to: '2026-11-15' });
  assert.equal(results.event_platform, 'read');
  assert.deepEqual(
    results.pieces.map((p) => [
      p.id,
      p.events?.registrations,
      p.events?.check_ins,
      p.events?.revenue,
    ]),
    [
      ['p1', 3, 1, { amount: 75, currency: 'USD' }],
      ['p2', 1, 0, { amount: 0, currency: 'USD' }],
    ],
  );
  // A total sums the pieces that have the number; where none does, it is unknown, never 0.
  assert.deepEqual(results.by_format, {
    teaser: { pieces: 1, registrations: 3, check_ins: 1, views: 900, reported_conversions: null },
    spotlight: {
      pieces: 1,
      registrations: 1,
      check_ins: 0,
      views: null,
      reported_conversions: null,
    },
  });
  assert.deepEqual(
    results.by_offer.supper,
    { pieces: 2, registrations: 4, check_ins: 1, views: 900, reported_conversions: null },
    'a group sums only the pieces that have each number',
  );
  assert.deepEqual(results.unattributed, { registrations: 2, check_ins: 0, revenue: null });
  assert.equal(
    (await customer.piecesList())[0]!.results?.registrations,
    3,
    'the counts are kept with the piece',
  );

  const none = await customer.resultsRead({ from: '2026-10-01', to: '2026-10-07' });
  assert.deepEqual(none.pieces, []);
  await assert.rejects(
    customer.resultsRead({ from: '2026-11-15', to: '2026-11-09' }),
    /on or before/,
  );
});

test('export holds every record and no credential, and erasing leaves nothing', async () => {
  const { customer, sql } = await readyCustomer();
  await customer.pieceSave('ada', {
    signal: 'planned',
    week: '2026-W47',
    offer: 'supper',
    format: 'recap',
    kind: 'carousel',
    destination: 'https://luma.com/supper-nov',
  });
  const exported = await customer.exportAll();
  const record = JSON.parse(exported.json);
  assert.equal(record.users[0].person, 'ada');
  assert.equal(record.connections[0].name, 'Supper calendar');
  assert.equal(record.brand.length, 1);
  assert.deepEqual(
    record.signals.map((s: { piece: string }) => s.piece),
    [record.pieces[0].id],
    "the piece's signals are exported with it",
  );
  assert.doesNotMatch(exported.json + exported.markdown, new RegExp(CALENDAR_KEY));
  assert.match(exported.markdown, /## voice\n\nWarm, plain, short\./);
  const [first] = await customer.brandHistory();
  assert.ok(
    exported.markdown.includes(
      `# History\n\n- Version ${first!.version}, ${first!.at}, by ${first!.approved_by}: ${first!.reason}\n`,
    ),
    'the history names each version, when, by whom and why',
  );
  assert.match(exported.markdown, /\*\*Supper\*\* \(`supper`, series\)/);

  await customer.erase();
  for (const table of ['users', 'settings', 'connections', 'links', 'brand', 'pieces', 'signals']) {
    assert.deepEqual(sql.all(`SELECT * FROM ${table}`), [], `${table} is empty`);
  }
  assert.equal(await customer.isUser('ada'), false);
});

test("a card tap's key keeps its answer for the same person and tool, until it lapses or saved nothing", async () => {
  const { direct: customer, later } = await readyCustomer();
  const key = 'k-0123456789abcdef0123';
  assert.deepEqual(await customer.cardCallBegin('ada', key, 'piece_approve'), { state: 'new' });
  assert.deepEqual(
    await customer.cardCallBegin('ada', key, 'piece_approve'),
    { state: 'running' },
    'the first is still running',
  );
  assert.deepEqual(
    await customer.cardCallBegin('bo', key, 'piece_approve'),
    { state: 'new' },
    "another person's key is their own",
  );
  await customer.cardCallDone('ada', key, { structuredContent: { saved: true } });
  assert.deepEqual(await customer.cardCallBegin('ada', key, 'piece_approve'), {
    state: 'done',
    answer: { structuredContent: { saved: true } },
  });
  assert.deepEqual(
    await customer.cardCallBegin('ada', key, 'piece_edit'),
    { state: 'new' },
    'the same key with another tool is another call',
  );

  await customer.cardCallForget('bo', key);
  assert.deepEqual(await customer.cardCallBegin('bo', key, 'piece_approve'), { state: 'new' });
  await customer.cardCallDone('bo', key, { done: 1 });
  later(TAP_SECONDS * 1000);
  assert.deepEqual(
    await customer.cardCallBegin('bo', key, 'piece_approve'),
    { state: 'done', answer: { done: 1 } },
    'kept as long as a tap address lasts',
  );
  later(1);
  assert.deepEqual(
    await customer.cardCallBegin('bo', key, 'piece_approve'),
    { state: 'new' },
    'a key older than a tap address is forgotten',
  );
});

test('erasing empties every table the brand keeps, one added later too, and keeps its schema', async () => {
  const { customer, sql } = await readyCustomer();
  await customer.cardShown('piece:one');
  await customer.traceAdd({ source: 'server', event: 'call', fields: { tool: 'piece_show' } });
  sql.all('CREATE TABLE added_later (note TEXT)');
  sql.all("INSERT INTO added_later (note) VALUES ('kept by a later change')");
  const before = await customer.backup();

  await customer.erase();

  const after = await customer.backup();
  for (const table of Object.keys(before.tables)) {
    if (table === 'migrations') continue;
    assert.deepEqual(after.tables[table], [], `${table} is empty`);
  }
  assert.deepEqual(after.tables.migrations, before.tables.migrations, 'the schema version stays');
  assert.equal(await customer.cardLatest('piece:one'), null);
});

test('export holds every table the brand keeps, each row whole, with no credential or hash', async () => {
  const { customer } = await readyCustomer();
  await customer.setAccess('trial');
  await customer.inviteCreate('ada', 'Bo');
  await customer.brandChange('ada', {
    base_version: 1,
    reason: 'A shorter voice',
    sections: { voice: 'Short.' },
  });
  await customer.traceAdd({ source: 'server', event: 'call', fields: { tool: 'piece_show' } });
  await customer.waitlistJoin('ada@example.com', { source: { utm_source: 'ig' } });
  const { tables } = await customer.backup();
  const record = JSON.parse((await customer.exportAll()).json);
  for (const [table, rows] of Object.entries(tables)) {
    if (table === 'migrations') continue;
    assert.equal(record[table]?.length, rows.length, `${table} is exported row for row`);
  }
  assert.deepEqual(
    Object.keys(record).filter((t) => !(t in tables)),
    [],
    'the export holds nothing the store lacks',
  );
  assert.equal(record.settings.find((s: { name: string }) => s.name === 'access').value, 'trial');
  assert.equal(record.invites[0].name, 'Bo');
  assert.ok(
    record.brand_proposals.some(
      (p: { record: { reason: string } }) => p.record.reason === 'A shorter voice',
    ),
    'a change waiting on the brand card is exported',
  );
  assert.equal(record.card_trace[0].fields.tool, 'piece_show');
  assert.equal(record.waitlist[0].email, 'ada@example.com');
  const added = Number(tables.users?.[0]?.added_at);
  assert.equal(record.users[0].added_at, new Date(added).toISOString(), 'times read as dates');
  const columns = Object.values(record).flatMap((rows) =>
    (rows as Record<string, unknown>[]).flatMap((row) => Object.keys(row)),
  );
  assert.ok(!columns.includes('sealed') && !columns.includes('hash'), 'no credential or hash');
});

test('claiming a brand makes the person its first user only while no one holds it', async () => {
  const { customer } = newCustomer();
  assert.equal(await customer.claim('ada'), true);
  assert.equal(await customer.isUser('ada'), true);
  assert.equal(await customer.claim('bo'), false, 'a brand with a user is never claimed again');
  assert.equal(await customer.isUser('bo'), false);
  assert.equal(await customer.claim('ada'), false, 'nor by its own user');
});

test('leaving a brand as its only user erases it, and leaving one with another user keeps theirs', async () => {
  const alone = await readyCustomer();
  assert.deepEqual(await alone.customer.leave('ada'), { erased: true });
  for (const table of ['users', 'connections', 'brand', 'pieces'])
    assert.deepEqual(alone.sql.all(`SELECT * FROM ${table}`), [], `${table} is empty`);

  const shared = await readyCustomer();
  await shared.customer.addUser('bob');
  assert.deepEqual(await shared.customer.leave('ada'), { erased: false });
  assert.equal(await shared.customer.isUser('ada'), false);
  assert.equal(await shared.customer.isUser('bob'), true);
  assert.equal(
    shared.sql.all('SELECT * FROM brand').length,
    1,
    'the brand stays for its other user',
  );
  assert.deepEqual(await shared.customer.leave('ada'), { erased: false }, 'leaving again is safe');
});

test("leaving a brand takes the leaver's pending invites, whose links then no longer work, and keeps others'", async () => {
  const { customer } = await readyCustomer();
  await customer.addUser('bob');
  const ada = await customer.inviteCreate('ada', 'Acme');
  const bob = await customer.inviteCreate('bob', 'Acme');
  await customer.leave('ada');
  assert.equal(await customer.inviteFor(ada), undefined, "the leaver's invite no longer opens");
  assert.equal(await customer.inviteAccept(ada, 'cy'), undefined, 'nor can anyone join by it');
  assert.equal(await customer.isUser('cy'), false);
  assert.deepEqual(
    (await customer.invites()).map((i) => i.invitedBy),
    ['bob'],
    "the other user's invite stays",
  );
  assert.deepEqual(await customer.inviteFor(bob), { name: 'Acme' });
});

test('the waitlist forgets a person by address and by the Instagram account they signed in with', async () => {
  const { customer, sql } = await readyCustomer();
  await customer.waitlistJoin('Ada@Example.com');
  await customer.waitlistJoin('cy@example.com');
  sql.all("UPDATE waitlist SET instagram_user = 'ig-1' WHERE email = 'cy@example.com'");
  await customer.waitlistJoin('dee@example.com');
  await customer.waitlistForget('ada@example.com', 'ig-1');
  assert.deepEqual(
    sql.all('SELECT email FROM waitlist').map((row) => row.email),
    ['dee@example.com'],
  );
  await customer.waitlistForget(null, null);
  assert.equal(sql.all('SELECT email FROM waitlist').length, 1);
});

test('an invite is made only by a user, works once, and expires after a week', async () => {
  const { customer, later } = await readyCustomer();
  await assert.rejects(customer.inviteCreate('stranger', null), /Only a user/);
  const token = await customer.inviteCreate('ada', 'Acme');
  assert.deepEqual(await customer.inviteFor(token), { name: 'Acme' });
  assert.deepEqual(await customer.inviteAccept(token, 'bob'), { name: 'Acme' });
  assert.equal(await customer.isUser('bob'), true);
  assert.equal(await customer.inviteAccept(token, 'cy'), undefined, 'used up');
  assert.equal(await customer.isUser('cy'), false);
  const late = await customer.inviteCreate('ada', null);
  later(INVITE_MS);
  assert.equal(await customer.inviteFor(late), undefined);
  assert.equal(await customer.inviteAccept(late, 'cy'), undefined);
  assert.equal(await customer.isUser('cy'), false);
});

test('any user cancels an invite or removes another user, but not themselves, and the brand keeps its records', async () => {
  const { customer } = await readyCustomer();
  await customer.addUser('bob');
  const token = await customer.inviteCreate('bob', 'Acme');
  const [pending] = await customer.invites();
  assert.equal(pending!.invitedBy, 'bob');
  await assert.rejects(customer.inviteCancel('stranger', pending!.id), /Only a user/);
  assert.equal(await customer.inviteCancel('ada', pending!.id), true);
  assert.equal(await customer.inviteCancel('ada', pending!.id), false, 'already cancelled');
  assert.equal(
    await customer.inviteAccept(token, 'cy'),
    undefined,
    'a cancelled link no longer works',
  );

  const kept = await customer.inviteCreate('bob', null);
  const before = (await customer.brandRead()).version;
  await assert.rejects(customer.userRemove('stranger', 'bob'), /Only a user/);
  await assert.rejects(customer.userRemove('ada', 'ada'), /cannot remove yourself/);
  assert.equal(await customer.userRemove('ada', 'bob'), true);
  assert.deepEqual(await customer.users(), ['ada']);
  assert.equal(await customer.userRemove('ada', 'bob'), false, 'no longer a user');
  assert.equal(await customer.inviteFor(kept), undefined, 'their invites go with them');
  assert.equal((await customer.brandRead()).version, before, 'the brand keeps its context');
});

test('each copy of a card Claude shows is later than the last, and a tap reads which is newest', async () => {
  const { customer, later } = newCustomer();
  const subject = 'brief piece_show {"id":"p1"}';
  assert.equal(await customer.cardLatest(subject), null, 'never shown');
  const first = await customer.cardShown(subject);
  assert.equal(first, T0, 'shown now');
  const second = await customer.cardShown(subject);
  assert.equal(second, first + 1, 'shown again in the same millisecond, still later');
  later(5_000);
  const third = await customer.cardShown(subject);
  assert.equal(third, T0 + 5_000, 'shown later, at that time');
  assert.equal(await customer.cardLatest(subject), third);
  assert.equal(
    await customer.cardLatest('brief piece_show {"id":"p2"}'),
    null,
    'each subject its own',
  );
});
