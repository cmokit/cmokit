import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  MIGRATIONS,
  backUp,
  drill,
  markPoint,
  recordDeletion,
  restoreFromCopy,
  restorePoints,
  restoreToPoint,
  type BrandStore,
  type RestoreBucket,
  type StoreBackup,
} from '../src/index.ts';
import { migrate, schemaVersion } from '../src/migrations.ts';
import { drillKey, keepDrill } from '../src/restore.ts';
import { newCustomer } from './fixtures.ts';
import type { InstagramApp } from '../src/instagram.ts';
import type { MetaAdsApp } from '../src/meta.ts';

/** A bucket kept in memory, listed in key order as R2 lists it. */
function bucket(): RestoreBucket & { kept: Map<string, string> } {
  const kept = new Map<string, string>();
  return {
    kept,
    put: async (key, value) => void kept.set(key, value),
    get: async (key) => (kept.has(key) ? { text: async () => kept.get(key)! } : null),
    list: async ({ prefix }) => ({
      objects: [...kept.keys()]
        .filter((k) => k.startsWith(prefix))
        .sort()
        .map((key) => ({ key })),
      truncated: false,
    }),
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
  assert.deepEqual(
    (await customer.waitlistList()).map((e) => e.email),
    ['lin@example.com'],
  );
  assert.equal(schemaVersion(sql), MIGRATIONS.length);
});

test("a brand's billing, who pays and whether its subscription is paid, is in its nightly copy and comes back from it", async () => {
  const { customer } = newCustomer();
  await customer.provision('ada', 'cus_paid_by_ada');
  await customer.setAccess('trial');
  const night = bucket();
  await backUp({
    bucket: night,
    issuer: async () => ({ tables: { brand: [{ person: 'ada', slug: 'acme' }] } }),
    brand: async () => customer.backup(),
    mark: async () => undefined,
    at: new Date('2026-12-23T03:00:00Z'),
  });

  await customer.provision('bo', 'cus_someone_else');
  await customer.setAccess('lapsed');
  const store: BrandStore = {
    pointInTime: async () => 'undo',
    bookmark: async () => 'now',
    restart: async () => {},
    restore: async (copy) => customer.restore(copy),
    backup: async () => customer.backup(),
    forgetAgain: async () => {},
  };
  const { rows } = await restoreFromCopy(
    { bucket: night, brand: () => store },
    'acme',
    '2026-12-23',
  );
  assert.equal(rows.settings, 2);
  assert.equal(await customer.billing(), 'cus_paid_by_ada');
  assert.equal(await customer.access(), 'trial');
  assert.deepEqual(await customer.users(), ['ada']);
});

test('a copy made at an older schema version is rebuilt, then brought up to date', async () => {
  const old = newCustomer();
  old.sql.all('DROP TABLE migrations');
  for (const { name } of old.sql.all("SELECT name FROM sqlite_master WHERE type = 'table'"))
    old.sql.all(`DROP TABLE "${name}"`);
  migrate(old.sql, MIGRATIONS.slice(0, 2));
  old.sql.all('INSERT INTO users (person, added_at) VALUES (?, ?)', 'ada', 1);
  const copy = await old.customer.backup();
  assert.equal(copy.version, 2);
  const { customer, sql } = newCustomer();
  await customer.restore(copy);
  assert.deepEqual(await customer.users(), ['ada']);
  assert.equal(schemaVersion(sql), MIGRATIONS.length);
});

test('a copy with a row the brand cannot hold leaves the brand as it was', async () => {
  const { customer, sql } = newCustomer();
  await customer.addUser('ada');
  await customer.waitlistJoin('lin@example.com');
  const copy = await customer.backup();
  // The second of two users carries a column no version of the users table has.
  const bad: StoreBackup = {
    ...copy,
    tables: { ...copy.tables, users: [...copy.tables.users!, { person: 'bo', nickname: 'b' }] },
  };
  await assert.rejects(customer.restore(bad), /nickname/);
  assert.deepEqual(await customer.users(), ['ada']);
  assert.deepEqual(
    (await customer.waitlistList()).map((e) => e.email),
    ['lin@example.com'],
  );
  assert.equal(schemaVersion(sql), MIGRATIONS.length);
});

// The last schema version before the brand's migrations made the visit counts' table; until then
// the visit counts' adapter made it itself.
const BEFORE_VISITS = MIGRATIONS.findIndex((m) => m.name.includes('visit counts'));
const OLD_VISITS_TABLE = `CREATE TABLE IF NOT EXISTS visits (day TEXT NOT NULL, page TEXT NOT NULL,
  source TEXT NOT NULL, count INTEGER NOT NULL, PRIMARY KEY (day, page, source))`;

test('a copy from before the migrations made the visits table gets its visit counts back', async () => {
  assert.ok(BEFORE_VISITS > 0, 'a migration makes the visit counts table');
  const old = newCustomer();
  for (const { name } of old.sql.all("SELECT name FROM sqlite_master WHERE type = 'table'"))
    old.sql.all(`DROP TABLE "${name}"`);
  migrate(old.sql, MIGRATIONS.slice(0, BEFORE_VISITS));
  old.sql.all(OLD_VISITS_TABLE);
  const counted = [
    { day: '2026-12-01', page: '/join', source: '{}', count: 3 },
    { day: '2026-12-02', page: '/join', source: '{"utm_source":"reel"}', count: 1 },
  ];
  for (const v of counted)
    old.sql.all('INSERT INTO visits VALUES (?, ?, ?, ?)', v.day, v.page, v.source, v.count);
  const copy = await old.customer.backup();
  assert.equal(copy.version, BEFORE_VISITS);
  const { customer, sql } = newCustomer();
  const { rows } = await customer.restore(copy);
  assert.equal(rows.visits, counted.length);
  assert.deepEqual(
    sql.all('SELECT day, page, source, count FROM visits ORDER BY day').map((r) => ({ ...r })),
    counted,
  );
  assert.equal(schemaVersion(sql), MIGRATIONS.length);
});

test('a copy holding a table no version of the records keeps is refused, and the brand stays as it was', async () => {
  const { customer, sql } = newCustomer();
  await customer.addUser('ada');
  const copy = await customer.backup();
  await assert.rejects(
    customer.restore({ ...copy, tables: { ...copy.tables, scratch: [{ note: 'x' }] } }),
    /scratch/,
  );
  assert.deepEqual(await customer.users(), ['ada']);
  assert.equal(schemaVersion(sql), MIGRATIONS.length);
});

test("the runtime's own tables in a brand's store are never copied, and a restore leaves them as they were", async () => {
  const { customer, sql } = newCustomer();
  // The runtime keeps tables of its own in an object's store: the platform's, and in local development
  // the object's name.
  const runtime = { _cf_KV: 'kept by the platform', __miniflare_do_name: 'acme' };
  for (const [table, value] of Object.entries(runtime)) {
    sql.all(`CREATE TABLE "${table}" (value TEXT)`);
    sql.all(`INSERT INTO "${table}" (value) VALUES (?)`, value);
  }
  await customer.addUser('ada');
  const copy = await customer.backup();
  for (const table of Object.keys(runtime))
    assert.equal(copy.tables[table], undefined, `${table} is not copied`);
  await customer.addUser('bo');
  await customer.restore(copy);
  assert.deepEqual(await customer.users(), ['ada']);
  for (const [table, value] of Object.entries(runtime))
    assert.deepEqual(
      sql.all(`SELECT value FROM "${table}"`).map((row) => row.value),
      [value],
      `${table} is left as it was`,
    );
});

test('a copy from code newer than this is refused', async () => {
  const { customer } = newCustomer();
  await assert.rejects(
    customer.restore({ version: MIGRATIONS.length + 1, tables: {} }),
    /doesn't know/,
  );
});

test('a rebuild deletes again the accounts deleted since the copy, and only those', async () => {
  const b = bucket();
  const { customer } = newCustomer();
  await customer.addUser('ada');
  await customer.addUser('bo');
  await customer.addUser('cy');
  await customer.waitlistJoin('bo@example.com');
  await customer.waitlistJoin('lin@example.com');
  await recordDeletion(
    b,
    'cy',
    ['cmokit'],
    ['cy@example.com'],
    null,
    Date.parse('2026-12-03T12:00:00Z'),
  );
  await b.put('2026-12-04/manifest.json', JSON.stringify({ at: '2026-12-04T07:00:00.000Z' }));
  await b.put('2026-12-04/brands/cmokit.json', JSON.stringify(await customer.backup()));
  await recordDeletion(
    b,
    'bo',
    ['cmokit'],
    [' Bo@Example.com'],
    null,
    Date.parse('2026-12-04T09:00:00Z'),
  );
  assert.equal(
    [...b.kept.values()].some((v) => v.includes('bo@example.com')),
    true,
    'only the copy holds the address',
  );
  assert.equal(
    [...b.kept.entries()]
      .filter(([k]) => k.startsWith('deletions/'))
      .some(([, v]) => v.includes('example.com')),
    false,
    'a deletion record holds no address',
  );
  const store: BrandStore = {
    pointInTime: async () => 'x',
    bookmark: async () => 'x',
    restart: async () => {},
    restore: (copy) => customer.restore(copy),
    backup: () => customer.backup(),
    forgetAgain: (people, forgotten) => customer.forgetAgain(people, forgotten),
  };
  const result = await restoreFromCopy(
    { bucket: b, brand: () => store, owner: 'cmokit' },
    'cmokit',
    '2026-12-04',
  );
  assert.equal(result.deletionsRedone, 1);
  assert.deepEqual(await customer.users(), ['ada', 'cy']);
  assert.deepEqual(
    (await customer.waitlistList()).map((e) => e.email),
    ['lin@example.com'],
  );
});

test('a restore goes to a recorded restore point, returns the bookmark that undoes it, and deletes again what was deleted after', async () => {
  const b = bucket();
  const calls: string[] = [];
  await recordDeletion(b, 'bo', ['acme'], [], null, 2000);
  await recordDeletion(b, 'cy', ['other'], [], null, 3000);
  const store: BrandStore = {
    pointInTime: async (to) => {
      calls.push(`to ${to}`);
      return 'undo-1';
    },
    bookmark: async () => 'bm-1',
    restart: async () => void calls.push('restart'),
    restore: async () => ({ rows: {} }),
    backup: async () => ({ version: 0, tables: {} }),
    forgetAgain: async (people) => void calls.push(`forget ${people.join()}`),
  };
  const deps = { bucket: b, brand: () => store };
  await markPoint(deps, 'acme', 'nightly', new Date(1000));
  await markPoint(deps, 'acme', 'deploy abc', new Date(500));
  assert.deepEqual(
    (await restorePoints(b, 'acme')).map((p) => [p.at, p.reason]),
    [
      ['1970-01-01T00:00:01.000Z', 'nightly'],
      ['1970-01-01T00:00:00.500Z', 'deploy abc'],
    ],
  );
  const result = await restoreToPoint(deps, 'acme', '1970-01-01T00:00:01.000Z');
  assert.deepEqual(
    [result.undo, result.deletionsRedone, result.point.reason],
    ['undo-1', 1, 'nightly'],
  );
  assert.deepEqual(calls, ['to bm-1', 'restart', 'forget bo']);
  await assert.rejects(
    restoreToPoint(deps, 'acme', '1970-01-01T00:00:02.000Z'),
    /acme has no restore point at 1970-01-01T00:00:02.000Z/,
  );
});

/** Instagram and Meta ads stand-ins that only hear which tokens CMOKit revokes at Meta. */
function revokes() {
  const revoked: string[] = [];
  const revoke = async (token: string) => {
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

test("the drill restores to a point, undoes it and rebuilds the nightly copy, then empties its store, revoking none of the brand's tokens", async () => {
  const b = bucket();
  const source = newCustomer();
  await source.customer.addUser('ada');
  await source.customer.waitlistJoin('lin@example.com');
  await source.customer.instagramSave('ada', '999', 'cmokitbrand', 'ig-token', {
    id: 'page-1',
    name: 'CMOKit',
    token: 'page-token',
  });
  await source.customer.metaSave('ada', 'su-1', 'ads-token', []);
  await b.put('2026-12-04/brands/cmokit.json', JSON.stringify(await source.customer.backup()));
  const { revoked, more } = revokes();
  const { customer, sql } = newCustomer({}, more);
  // Point-in-time recovery stood in by the users after each write, a bookmark being the write's number.
  const history: string[][] = [];
  let pending: string[] | undefined;
  const store: BrandStore = {
    pointInTime: async (bookmark) => {
      pending = history[Number(bookmark)] ?? [];
      return String(history.length - 1);
    },
    bookmark: async () => String(history.length - 1),
    restart: async () => {
      if (!pending) return;
      await customer.erase();
      for (const person of pending) await customer.addUser(person);
      history.push(await customer.users());
      pending = undefined;
    },
    restore: (copy: StoreBackup) => customer.restore(copy),
    backup: () => customer.backup(),
    forgetAgain: (people, forgotten) => customer.forgetAgain(people, forgotten),
  };
  const result = await drill({
    bucket: b,
    owner: 'cmokit',
    drill: 'restore-drill',
    brand: () => store,
    users: () => customer.users(),
    addUser: async (_slug, person) => {
      await customer.addUser(person);
      history.push(await customer.users());
    },
    erase: async () => {
      await customer.erase();
      history.push([]);
    },
    now: () => Date.parse('2026-12-04T10:00:00Z'),
  });
  assert.deepEqual(
    result.checks.map((c) => [c.name, c.passed]),
    [
      ['Restore to a point', true],
      ['Undo the restore', true],
      ['Rebuild from the nightly copy', true],
    ],
  );
  assert.equal(result.passed, true);
  assert.ok(b.kept.has('points/restore-drill/2026-12-04T10:00:00.000Z.json'));
  assert.deepEqual(await customer.users(), [], 'the drill empties its store');
  assert.deepEqual(revoked, [], "the brand's Instagram and Meta tokens keep working");
  assert.deepEqual(sql.all('SELECT vendor FROM connections'), []);

  // The result is kept as evidence, by when the drill started, whole, as JSON.
  const types: (string | undefined)[] = [];
  const evidence: RestoreBucket & { kept: Map<string, string> } = {
    ...bucket(),
    kept: new Map(),
    put: async (key, value, options) => {
      types.push(options?.httpMetadata?.contentType);
      evidence.kept.set(key, value);
    },
  };
  await keepDrill(evidence, result);
  assert.deepEqual([...evidence.kept.keys()], [`drills/${result.at}.json`]);
  assert.equal(drillKey(result), 'drills/2026-12-04T10:00:00.000Z.json');
  assert.deepEqual(JSON.parse(evidence.kept.get(drillKey(result))!), result);
  assert.deepEqual(types, ['application/json']);
  await keepDrill(undefined, result);
});

test('the drill fails a rebuild whose store lost or changed a row, and names the table', async () => {
  const b = bucket();
  const source = newCustomer();
  await source.customer.addUser('ada');
  await source.customer.waitlistJoin('lin@example.com');
  await source.customer.waitlistJoin('max@example.com');
  await b.put('2026-12-04/brands/cmokit.json', JSON.stringify(await source.customer.backup()));
  const { customer, sql, later } = newCustomer();
  // The rebuilt store records its own migrations at its own time, which is no difference from the copy.
  later(60_000);
  let hidden: string | undefined;
  const drillWith = (after: () => void) =>
    drill({
      bucket: b,
      owner: 'cmokit',
      drill: 'restore-drill',
      brand: () => ({
        pointInTime: async () => '0',
        bookmark: async () => '0',
        restart: async () => {},
        restore: async (copy: StoreBackup) => {
          const done = await customer.restore(copy);
          after();
          return done;
        },
        // The store's own read, less any table the case says it lost.
        backup: async () => {
          const { version, tables } = await customer.backup();
          return {
            version,
            tables: Object.fromEntries(Object.entries(tables).filter(([t]) => t !== hidden)),
          };
        },
        forgetAgain: async () => {},
      }),
      users: () => customer.users(),
      addUser: (_slug, person) => customer.addUser(person),
      erase: () => customer.erase(),
      now: () => Date.parse('2026-12-04T10:00:00Z'),
    });
  const rebuilt = async (after: () => void) =>
    (await drillWith(after)).checks.find((c) => c.name === 'Rebuild from the nightly copy');
  const whole = await rebuilt(() => {});
  assert.equal(whole?.passed, true);
  const rows = Object.entries((await source.customer.backup()).tables)
    .filter(([t]) => t !== 'migrations')
    .reduce((n, [, r]) => n + r.length, 0);
  assert.equal(whole?.detail, `cmokit from 2026-12-04: ${rows} rows back`);
  const lost = await rebuilt(() => sql.all("DELETE FROM waitlist WHERE email = 'max@example.com'"));
  assert.equal(lost?.passed, false, 'a row lost on the way fails it');
  assert.equal(
    lost?.detail,
    `cmokit from 2026-12-04: ${rows - 1} rows back; differs from the copy in waitlist`,
  );
  const both = await rebuilt(() => {
    sql.all('DELETE FROM waitlist');
    sql.all('DELETE FROM users');
  });
  assert.match(both?.detail ?? '', /differs from the copy in users, waitlist$/);
  hidden = 'card_trace';
  const gone = await rebuilt(() => {});
  assert.equal(gone?.passed, true, 'an empty table missing from the store loses nothing');
  await source.customer.traceAdd({
    source: 'server',
    event: 'call',
    fields: { tool: 'piece_show' },
  });
  await b.put('2026-12-04/brands/cmokit.json', JSON.stringify(await source.customer.backup()));
  const missing = await rebuilt(() => {});
  assert.match(missing?.detail ?? '', /differs from the copy in card_trace$/);
  hidden = undefined;
  const changed = await rebuilt(() =>
    sql.all("UPDATE users SET added_at = 0 WHERE person = 'ada'"),
  );
  assert.equal(changed?.passed, false, 'a row changed on the way fails it');
  assert.match(changed?.detail ?? '', /differs from the copy in users$/);
});

test('a copy rebuilt into another store leaves behind what belongs to its brand alone, and its own store keeps it', async () => {
  const b = bucket();
  const source = newCustomer();
  await source.customer.addUser('ada');
  await source.customer.waitlistJoin('lin@example.com');
  await source.customer.instagramSave('ada', '999', 'acmebrand', 'ig-token');
  const copy = await source.customer.backup();
  const bound = ['connections', 'links', 'invites', 'instagram_starts'];
  assert.ok(copy.tables.connections!.length > 0);
  await b.put('2026-12-04/manifest.json', JSON.stringify({ at: '2026-12-04T07:00:00.000Z' }));
  await b.put('2026-12-04/brands/acme.json', JSON.stringify(copy));
  const stores = { acme: newCustomer(), other: newCustomer() };
  let marks = 0;
  const store = (slug: string) =>
    ({
      restore: (c: StoreBackup) => stores[slug as keyof typeof stores].customer.restore(c),
      bookmark: async () => `bookmark-${slug}-${++marks}`,
      forgetAgain: async () => {},
    }) as unknown as BrandStore;
  const deps = { bucket: b, brand: store };

  const elsewhere = await restoreFromCopy(deps, 'acme', '2026-12-04', 'other');
  for (const table of bound) assert.equal(elsewhere.rows[table] ?? 0, 0, table);
  assert.deepEqual(stores.other.sql.all('SELECT vendor FROM connections'), []);
  assert.deepEqual(await stores.other.customer.users(), ['ada'], 'everything else comes back');

  const home = await restoreFromCopy(deps, 'acme', '2026-12-04');
  assert.equal(home.rows.connections, copy.tables.connections!.length);
  // Rebuilding the brand itself first marks where its store was, and returns that bookmark to undo it.
  assert.equal(home.undo, 'bookmark-acme-1');
  const [point] = await restorePoints(b, 'acme');
  assert.deepEqual(
    [point?.reason, point?.bookmark],
    ['before rebuild from 2026-12-04', 'bookmark-acme-1'],
  );
  assert.equal(elsewhere.undo, undefined, 'another store is marked nowhere');
  assert.deepEqual(await restorePoints(b, 'other'), []);
  assert.deepEqual(
    stores.acme.sql.all('SELECT vendor FROM connections').length,
    copy.tables.connections!.length,
  );
});
