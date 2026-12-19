import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MIGRATIONS, backUp, type StoreBackup } from '../src/index.ts';
import { CALENDAR_KEY, newCustomer } from './fixtures.ts';

function bucket() {
  const kept = new Map<string, string>();
  return { kept, put: async (key: string, value: string) => void kept.set(key, value) };
}

test("a brand's backup holds every table it keeps, at its schema version, with credentials still sealed", async () => {
  const { customer } = newCustomer();
  const status = await customer.status('ada', 'https://content.example/customers/acme');
  await customer.connect(new URL(status.missing[0]!.link).searchParams.get('t')!, CALENDAR_KEY);
  const { version, tables } = await customer.backup();
  assert.equal(version, MIGRATIONS.length);
  for (const table of ['users', 'connections', 'migrations', 'visits', 'boosts', 'experiments'])
    assert.ok(table in tables, table);
  assert.equal(tables.connections!.length, 1);
  assert.equal(JSON.stringify(tables).includes(CALENDAR_KEY), false, 'the key is kept sealed');
});

test('the nightly backup marks a restore point for and copies the issuer and every brand it lists, then writes what it copied', async () => {
  const b = bucket();
  const marked: string[] = [];
  const brands: Record<string, StoreBackup> = {
    acme: { version: 3, tables: { users: [{ person: 'p1', added_at: 0 }] } },
    cmokit: { version: 3, tables: { users: [], waitlist: [{ email: 'x@example.com' }] } },
  };
  const manifest = await backUp({
    bucket: b,
    issuer: async () => ({
      tables: {
        user: [{ id: 'p1' }],
        brand: [
          { person: 'p1', slug: 'acme' },
          { person: 'p2', slug: 'acme' },
        ],
      },
    }),
    brand: async (slug) => brands[slug]!,
    mark: async (slug) => marked.push(slug),
    also: ['cmokit'],
    at: new Date('2026-12-04T07:00:00Z'),
  });
  assert.deepEqual([...b.kept.keys()].sort(), [
    '2026-12-04/brands/acme.json',
    '2026-12-04/brands/cmokit.json',
    '2026-12-04/issuer.json',
    '2026-12-04/manifest.json',
  ]);
  assert.deepEqual(JSON.parse(b.kept.get('2026-12-04/brands/acme.json')!), brands.acme);
  assert.deepEqual(
    manifest.brands.map((x) => [x.slug, x.rows]),
    [
      ['acme', { users: 1 }],
      ['cmokit', { users: 0, waitlist: 1 }],
    ],
  );
  assert.deepEqual(manifest.issuer, { user: 1, brand: 2 });
  assert.deepEqual(manifest.failed, []);
  assert.deepEqual(marked, ['acme', 'cmokit']);
});

test('a brand that fails to copy does not stop the others, and the run fails after writing its manifest', async () => {
  const b = bucket();
  await assert.rejects(
    backUp({
      bucket: b,
      issuer: async () => ({ tables: { brand: [{ slug: 'broken' }, { slug: 'fine' }] } }),
      brand: async (slug) => {
        if (slug === 'broken') throw new Error('unreachable');
        return { version: 3, tables: {} };
      },
      mark: async () => undefined,
      at: new Date('2026-12-04T07:00:00Z'),
    }),
    /copied 1 brands and failed 1: broken/,
  );
  assert.ok(b.kept.has('2026-12-04/brands/fine.json'));
  assert.deepEqual(JSON.parse(b.kept.get('2026-12-04/manifest.json')!).failed, [
    { slug: 'broken', error: 'unreachable' },
  ]);
});
