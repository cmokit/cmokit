import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MIGRATIONS, drill, recordDeletion, restoreFromCopy, restoreToTime, type BrandStore, type RestoreBucket, type StoreBackup } from '../src/index.ts';
import { migrate, schemaVersion } from '../src/migrations.ts';
import { newCustomer } from './fixtures.ts';

/** A bucket kept in memory, listed in key order as R2 lists it. */
function bucket(): RestoreBucket & { kept: Map<string, string> } {
  const kept = new Map<string, string>();
  return {
    kept,
    put: async (key, value) => void kept.set(key, value),
    get: async (key) => (kept.has(key) ? { text: async () => kept.get(key)! } : null),
    list: async ({ prefix }) => ({ objects: [...kept.keys()].filter((k) => k.startsWith(prefix)).sort().map((key) => ({ key })), truncated: false }),
  };
}

test('a brand rebuilt from its copy holds exactly what was copied, at the latest schema version', async () => {
  const { customer, sql } = newCustomer();
  await customer.addUser('ada');
  await customer.waitlistJoin('lin@example.com');
  const copy = await customer.backup();
  await customer.addUser('bo');
  await customer.waitlistJoin('kim@example.com');
  const { rows } = await customer.restore(copy);
  assert.equal(rows.users, 1);
  assert.deepEqual(await customer.users(), ['ada']);
  assert.deepEqual((await customer.waitlistList()).map((e) => e.email), ['lin@example.com']);
  assert.equal(schemaVersion(sql), MIGRATIONS.length);
});

test('a copy made at an older schema version is rebuilt, then brought up to date', async () => {
  const old = newCustomer();
  old.sql.all('DROP TABLE migrations');
  for (const { name } of old.sql.all("SELECT name FROM sqlite_master WHERE type = 'table'")) old.sql.all(`DROP TABLE "${name}"`);
  migrate(old.sql, MIGRATIONS.slice(0, 2));
  old.sql.all('INSERT INTO users (person, added_at) VALUES (?, ?)', 'ada', 1);
  const copy = await old.customer.backup();
  assert.equal(copy.version, 2);
  const { customer, sql } = newCustomer();
  await customer.restore(copy);
  assert.deepEqual(await customer.users(), ['ada']);
  assert.equal(schemaVersion(sql), MIGRATIONS.length);
});

test('a copy from code newer than this is refused', async () => {
  const { customer } = newCustomer();
  await assert.rejects(customer.restore({ version: MIGRATIONS.length + 1, tables: {} }), /doesn't know/);
});

test('a rebuild deletes again the accounts deleted since the copy, and only those', async () => {
  const b = bucket();
  const { customer } = newCustomer();
  await customer.addUser('ada');
  await customer.addUser('bo');
  await customer.addUser('cy');
  await customer.waitlistJoin('bo@example.com');
  await customer.waitlistJoin('lin@example.com');
  await recordDeletion(b, 'cy', ['cmokit'], 'cy@example.com', null, Date.parse('2026-12-03T12:00:00Z'));
  await b.put('2026-12-04/manifest.json', JSON.stringify({ at: '2026-12-04T07:00:00.000Z' }));
  await b.put('2026-12-04/brands/cmokit.json', JSON.stringify(await customer.backup()));
  await recordDeletion(b, 'bo', ['cmokit'], ' Bo@Example.com', null, Date.parse('2026-12-04T09:00:00Z'));
  assert.equal([...b.kept.values()].some((v) => v.includes('bo@example.com')), true, 'only the copy holds the address');
  assert.equal([...b.kept.entries()].filter(([k]) => k.startsWith('deletions/')).some(([, v]) => v.includes('example.com')), false, 'a deletion record holds no address');
  const store: BrandStore = {
    pointInTime: async () => 'x', bookmark: async () => 'x', restart: async () => {},
    restore: (copy) => customer.restore(copy),
    forgetAgain: (people, forgotten) => customer.forgetAgain(people, forgotten),
  };
  const result = await restoreFromCopy({ bucket: b, brand: () => store, owner: 'cmokit' }, 'cmokit', '2026-12-04');
  assert.equal(result.deletionsRedone, 1);
  assert.deepEqual(await customer.users(), ['ada', 'cy']);
  assert.deepEqual((await customer.waitlistList()).map((e) => e.email), ['lin@example.com']);
});

test('a restore to a moment returns the bookmark that undoes it, and deletes again what was deleted after', async () => {
  const b = bucket();
  const calls: string[] = [];
  await recordDeletion(b, 'bo', ['acme'], null, null, 2000);
  await recordDeletion(b, 'cy', ['other'], null, null, 3000);
  const store: BrandStore = {
    pointInTime: async (to) => { calls.push(`to ${to}`); return 'undo-1'; },
    bookmark: async () => 'x',
    restart: async () => void calls.push('restart'),
    restore: async () => ({ rows: {} }),
    forgetAgain: async (people) => void calls.push(`forget ${people.join()}`),
  };
  const result = await restoreToTime({ bucket: b, brand: () => store }, 'acme', 1000);
  assert.deepEqual(result, { undo: 'undo-1', deletionsRedone: 1 });
  assert.deepEqual(calls, ['to 1000', 'restart', 'forget bo']);
});

test('the drill restores to a moment, undoes it and rebuilds the nightly copy, then empties its store', async () => {
  const b = bucket();
  const source = newCustomer();
  await source.customer.addUser('ada');
  await source.customer.waitlistJoin('lin@example.com');
  await b.put('2026-12-04/brands/cmokit.json', JSON.stringify(await source.customer.backup()));
  const { customer } = newCustomer();
  // Point-in-time recovery stood in by the users at each moment.
  let clock = 0;
  const history: { at: number; users: string[] }[] = [];
  let pending: string[] | undefined;
  let lookups = 0;
  const store: BrandStore = {
    pointInTime: async (to) => {
      const undo = String(clock);
      const at = typeof to === 'number' ? to : Number(to);
      pending = [...history].reverse().find((h) => h.at <= at)?.users ?? [];
      return undo;
    },
    // Cloudflare finds a moment late at first: the first lookup lands before every write.
    bookmark: async (at) => at !== undefined && lookups++ === 0 ? '0' : String(at ?? clock).padStart(12, '0'),
    restart: async () => {
      if (!pending) return;
      await customer.erase();
      for (const person of pending) await customer.addUser(person);
      pending = undefined;
    },
    restore: (copy: StoreBackup) => customer.restore(copy),
    forgetAgain: (people, forgotten) => customer.forgetAgain(people, forgotten),
  };
  const result = await drill({
    bucket: b, owner: 'cmokit', drill: 'restore-drill', brand: () => store,
    users: () => customer.users(),
    addUser: async (_slug, person) => { await customer.addUser(person); history.push({ at: clock, users: await customer.users() }); },
    erase: async () => { await customer.erase(); history.push({ at: clock, users: [] }); },
    wait: async (ms) => { clock += ms; },
    now: () => clock,
  });
  assert.deepEqual(result.checks.map((c) => [c.name, c.passed]), [['Restore to a moment', true], ['Undo the restore', true], ['Rebuild from the nightly copy', true]]);
  assert.equal(result.passed, true);
  assert.match(result.checks[0]!.detail, /found a bookmark between the writes after 15s/);
  assert.deepEqual(await customer.users(), [], 'the drill empties its store');
});
