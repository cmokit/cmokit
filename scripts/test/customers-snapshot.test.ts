import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { unstable_readConfig } from 'wrangler';
import { compare, configLosses, type DeployConfig, type Snapshot } from '../customers-snapshot.ts';

const before: Snapshot = {
  namespace: { id: 'ns1' },
  objects: [
    { id: 'a', hasStoredData: true },
    { id: 'b', hasStoredData: false },
  ],
};
const later = (objects: Snapshot['objects'], id = 'ns1'): Snapshot => ({
  namespace: { id },
  objects,
});

test('a deploy that keeps every object passes', () => {
  assert.deepEqual(compare(before, later(before.objects)), []);
});

test('new objects and objects gaining data are not losses', () => {
  assert.deepEqual(
    compare(
      before,
      later([
        { id: 'a', hasStoredData: true },
        { id: 'b', hasStoredData: true },
        { id: 'c', hasStoredData: true },
      ]),
    ),
    [],
  );
});

test('a missing object, an emptied object or a new namespace fails', () => {
  assert.deepEqual(compare(before, later([{ id: 'a', hasStoredData: false }])), [
    '1 of 2 objects are missing',
    '1 of 1 objects holding data no longer do',
  ]);
  assert.deepEqual(compare(before, later(before.objects, 'ns2')), [
    'the namespace changed from ns1 to ns2',
  ]);
});

// The configuration check runs before anything is deployed. Its cases start from the content server's
// own configuration, read as Wrangler reads it, and change one thing each.
const root = join(import.meta.dirname, '..', '..');
const CONFIG = join(root, 'hosted/content/wrangler.jsonc');
const shipped = (): DeployConfig => structuredClone(unstable_readConfig({ config: CONFIG }));

test("the content server's own configuration keeps every Customer object", () => {
  assert.deepEqual(configLosses(shipped()), []);
});

test('a configuration that deletes, renames, moves or re-homes Customer would lose its objects', () => {
  const cases: [string, (c: DeployConfig) => void][] = [
    ['the Worker would be cmokit-next, not cmokit', (c) => (c.name = 'cmokit-next')],
    ['Customer is not declared in exports', (c) => delete c.exports?.['Customer']],
    [
      'Customer is declared deleted',
      (c) => (c.exports = { ...c.exports, Customer: { type: 'durable-object', state: 'deleted' } }),
    ],
    [
      'Customer is declared renamed',
      (c) => (c.exports = { ...c.exports, Customer: { type: 'durable-object', state: 'renamed' } }),
    ],
    [
      "Customer's storage would be legacy-kv, not sqlite",
      (c) =>
        (c.exports = { ...c.exports, Customer: { type: 'durable-object', storage: 'legacy-kv' } }),
    ],
    ['a migration deletes Customer', (c) => (c.migrations = [{ deleted_classes: ['Customer'] }])],
    [
      'a migration renames Customer',
      (c) => (c.migrations = [{ renamed_classes: [{ from: 'Customer', to: 'Brand' }] }]),
    ],
    [
      'a migration moves Customer to another Worker',
      (c) => (c.migrations = [{ transferred_classes: [{ from: 'Customer', to: 'Customer' }] }]),
    ],
    [
      'no binding reaches Customer',
      (c) =>
        (c.durable_objects = {
          bindings: (c.durable_objects?.bindings ?? []).filter((b) => b.class_name !== 'Customer'),
        }),
    ],
    [
      'a binding reaches Customer on cmokit-old, not cmokit',
      (c) =>
        (c.durable_objects = {
          bindings: (c.durable_objects?.bindings ?? []).map((b) =>
            b.class_name === 'Customer' ? { ...b, script_name: 'cmokit-old' } : b,
          ),
        }),
    ],
  ];
  for (const [problem, change] of cases) {
    const config = shipped();
    change(config);
    assert.deepEqual(configLosses(config), [problem]);
  }
});

test('migrations and bindings about other classes, and a binding naming this Worker, lose nothing', () => {
  const config = shipped();
  config.migrations = [
    {
      deleted_classes: ['Old'],
      renamed_classes: [{ from: 'Draft', to: 'Piece' }],
      transferred_classes: [{ from: 'Job', to: 'Job' }],
    },
  ];
  config.durable_objects = {
    bindings: [
      ...(config.durable_objects?.bindings ?? []),
      { class_name: 'Customer', script_name: 'cmokit' },
    ],
  };
  assert.deepEqual(configLosses(config), []);
});

test('`before` stops on a configuration that would lose records, and passes the shipped one', () => {
  const dir = mkdtempSync(join(tmpdir(), 'customers-'));
  try {
    const broken = join(dir, 'wrangler.json');
    writeFileSync(
      broken,
      JSON.stringify({
        name: 'cmokit',
        main: join(root, 'hosted/content/worker.ts'),
        compatibility_date: '2026-10-01',
        durable_objects: { bindings: [{ name: 'CUSTOMERS', class_name: 'Customer' }] },
        exports: { Customer: { type: 'durable-object', state: 'deleted' } },
      }),
    );
    const failed = run('before', broken);
    assert.equal(failed.status, 1, failed.stderr);
    assert.match(failed.stdout, /::error::Customer is declared deleted/);
    const passed = run('before', CONFIG);
    assert.equal(passed.status, 0, passed.stderr);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the deploy checks the configuration before it deploys anything, and before the content server', () => {
  const lines = readFileSync(join(root, '.github/workflows/deploy-hosted.yml'), 'utf8').split('\n');
  const first = (pattern: RegExp) => lines.findIndex((line) => pattern.test(line));
  const deploys = lines.flatMap((line, i) => (/wrangler deploy/.test(line) ? [i] : []));
  const checked = first(/customers-snapshot\.ts before hosted\/content\/wrangler\.jsonc/);
  assert.ok(deploys.length >= 2, 'both Workers are deployed');
  assert.ok(checked >= 0 && deploys.every((i) => checked < i), 'checked before any deploy');
  const content = deploys.find((i) => lines[i]?.includes('"$config"')) ?? -1;
  const again = first(/customers-snapshot\.ts before "\$config"/);
  assert.ok(
    again >= 0 && again < content,
    "the content server's own file is checked before it ships",
  );
});

function run(...args: string[]) {
  return spawnSync(process.execPath, ['scripts/customers-snapshot.ts', ...args], {
    cwd: root,
    encoding: 'utf8',
  });
}
