// The package boundaries of scripts/check-boundaries.ts, checked over a repository built here: a sound
// one holds, and each way of crossing a boundary is reported once, naming the file or package.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { test } from 'node:test';
import { boundaryProblems, type Tree } from '../check-boundaries.ts';

type Files = Record<string, string>;

/** A tree over these files: read gives a file's text, list a folder's direct entries. */
function treeOf(files: Files): Tree {
  return {
    read: (path) => files[path],
    list: (dir) => [
      ...new Set(
        Object.keys(files)
          .filter((path) => path.startsWith(`${dir}/`))
          .map((path) => path.slice(dir.length + 1).split('/')[0] ?? ''),
      ),
    ],
  };
}

const manifest = (name: string, dependencies: string[] = []) =>
  JSON.stringify({ name, dependencies: Object.fromEntries(dependencies.map((d) => [d, '*'])) });

/** A workflow in the production environment, in the production-data queue. */
const PRODUCTION = [
  'name: deploy',
  'concurrency:',
  '  group: production-data',
  '  queue: max',
  'jobs:',
  '  deploy:',
  '    environment: production',
  '',
].join('\n');

/** A repository whose boundaries hold, with `changes` laid over it. */
function repository(changes: Files = {}): Tree {
  return treeOf({
    'packages/edge/package.json': manifest('@cmokit/edge', ['@cmokit/config']),
    'packages/edge/src/index.ts': "import { config } from '@cmokit/config';\n",
    'packages/edge/src/posthog.ts': 'export const host = "posthog";\n',
    'packages/config/package.json': manifest('@cmokit/config'),
    'packages/config/src/index.ts': 'export const config = {};\n',
    'packages/cli/package.json': manifest('@cmokit/cli', ['@cmokit/config']),
    'packages/cli/src/command.ts': "import { config } from '@cmokit/config';\n",
    'packages/lifecycle/package.json': manifest('@cmokit/lifecycle'),
    'packages/lifecycle/src/send.ts': 'export const send = () => {};\n',
    'packages/content/package.json': manifest('@cmokit/content'),
    'packages/content/src/server.ts': 'export {};\n',
    'packages/issuer/package.json': manifest('@cmokit/issuer'),
    'packages/issuer/src/worker.ts': 'export {};\n',
    'plugins/cmokit/.claude-plugin/plugin.json': JSON.stringify({
      name: 'cmokit',
      mcpServers: { cmokit: { url: 'https://mcp.example/mcp' } },
    }),
    'packages/content/src/frozen.ts': 'export const frozen = 1;\n',
    '.github/workflows/deploy.yml': PRODUCTION,
    '.github/workflows/ci.yml': 'name: ci\njobs:\n  test:\n    runs-on: ubuntu-latest\n',
    ...changes,
  });
}

test('a repository whose boundaries hold reports nothing', () => {
  assert.deepEqual(boundaryProblems(repository()), []);
});

test('the edge reaches neither the lifecycle nor a database client, even through another package', () => {
  for (const forbidden of ['@cmokit/lifecycle', 'kysely']) {
    assert.deepEqual(
      boundaryProblems(
        repository({
          'packages/edge/package.json': manifest('@cmokit/edge', ['@cmokit/astro']),
          'packages/astro/package.json': manifest('@cmokit/astro', [forbidden]),
        }),
      ).filter((p) => p.startsWith('@cmokit/edge')),
      [`@cmokit/edge depends on ${forbidden} through @cmokit/astro`],
    );
  }
});

test('no package depends on a database client', () => {
  assert.deepEqual(
    boundaryProblems(
      repository({ 'packages/content/package.json': manifest('@cmokit/content', ['pg']) }),
    ),
    ['packages/content depends on the database client pg'],
  );
});

test('only adapters and Workers name a bought tool', () => {
  for (const [pkg, file, tool] of [
    ['edge', 'flags.ts', 'GrowthBook'],
    ['lifecycle', 'send.ts', 'SendGrid'],
    ['issuer', 'pages.ts', 'Stripe'],
  ] as const) {
    assert.deepEqual(
      boundaryProblems(repository({ [`packages/${pkg}/src/${file}`]: `// ${tool}\n` })),
      [`packages/${pkg}/src/${file} names a bought tool`],
    );
  }
  assert.deepEqual(
    boundaryProblems(repository({ 'packages/edge/src/notes.md': 'PostHog\n' })),
    [],
    'only TypeScript is read',
  );
});

test('no package names a KV namespace, the issuer included', () => {
  assert.deepEqual(
    boundaryProblems(repository({ 'packages/content/src/store.ts': 'type A = KVNamespace;\n' })),
    ['packages/content/src/store.ts names a KV namespace'],
  );
  assert.deepEqual(
    boundaryProblems(repository({ 'packages/issuer/src/worker.ts': 'env.OAUTH_KV.list();\n' })),
    ['packages/issuer/src/worker.ts names a KV namespace'],
  );
  assert.deepEqual(
    boundaryProblems(repository({ 'packages/issuer/src/grants.ts': 'interface KvNamespace {}\n' })),
    ['packages/issuer/src/grants.ts names a KV namespace'],
  );
});

test('nothing depends on the command line, and the configuration depends on nothing', () => {
  for (const dir of ['edge', 'astro']) {
    assert.deepEqual(
      boundaryProblems(
        repository({
          [`packages/${dir}/package.json`]: manifest(`@cmokit/${dir}`, ['@cmokit/cli']),
        }),
      ),
      [`packages/${dir} depends on @cmokit/cli, the command line, which nothing depends on`],
    );
  }
  assert.deepEqual(
    boundaryProblems(
      repository({ 'packages/config/package.json': manifest('@cmokit/config', ['zod']) }),
    ),
    ['packages/config depends on zod, and @cmokit/config depends on nothing'],
  );
});

test("the edge imports nothing of the command line, and the configuration's main entry imports nothing local", () => {
  for (const specifier of ['@cmokit/cli', '@cmokit/cli/experiments', '@cmokit/config/paths'])
    assert.deepEqual(
      boundaryProblems(
        repository({ 'packages/edge/src/admin.ts': `import { key } from '${specifier}';\n` }),
      ),
      [`packages/edge/src/admin.ts imports ${specifier}`],
    );
  assert.deepEqual(
    boundaryProblems(repository({ 'packages/config/src/index.ts': "export * from './paths';\n" })),
    ['packages/config/src/index.ts imports a module of its own, which the edge would bundle'],
  );
});

test('the edge imports are parsed, so a subfolder, double quotes, a re-export or import() is caught', () => {
  for (const [file, text] of [
    ['admin/key.ts', "import { key } from '@cmokit/cli/experiments';\n"],
    ['admin.ts', 'import { key } from "@cmokit/cli/experiments";\n'],
    ['admin.ts', "export { key } from '@cmokit/cli/experiments';\n"],
    ['admin.ts', "const { key } = await import('@cmokit/cli/experiments');\n"],
    ['admin.ts', "import '@cmokit/cli/experiments';\n"],
  ] as const) {
    assert.deepEqual(
      boundaryProblems(repository({ [`packages/edge/src/${file}`]: text })),
      [`packages/edge/src/${file} imports @cmokit/cli/experiments`],
      text,
    );
  }
  assert.deepEqual(
    boundaryProblems(
      repository({ 'packages/edge/src/admin.ts': 'const m = await import(name);\n' }),
    ),
    ["packages/edge/src/admin.ts imports a module named at run time, which the check can't follow"],
  );
  assert.deepEqual(
    boundaryProblems(
      repository({
        'packages/edge/src/routes.ts':
          "import type { Config } from '@cmokit/config';\nconst url = import.meta.url;\nexport const f = (c: Config) => c;\n",
      }),
    ),
    [],
    'the main entry, a type import and import.meta are allowed',
  );
  assert.deepEqual(
    boundaryProblems(repository({ 'packages/edge/src/broken.ts': 'import { from;\n' })),
    ["packages/edge/src/broken.ts can't be parsed, so its imports can't be checked"],
  );
});

test('a subfolder of src is read like src itself', () => {
  assert.deepEqual(
    boundaryProblems(repository({ 'packages/lifecycle/src/mail/send.ts': '// SendGrid\n' })),
    ['packages/lifecycle/src/mail/send.ts names a bought tool'],
  );
  assert.deepEqual(
    boundaryProblems(repository({ 'packages/lifecycle/src/mail/sendgrid.ts': '// SendGrid\n' })),
    [],
    'an adapter in a subfolder is still an adapter',
  );
  assert.deepEqual(
    boundaryProblems(repository({ 'packages/content/src/kv/store.ts': 'type A = KVNamespace;\n' })),
    ['packages/content/src/kv/store.ts names a KV namespace'],
  );
});

test("the configuration's entry imports nothing local, however it imports it", () => {
  for (const text of [
    'export * from "./command";\n',
    "export { run } from '../bin';\n",
    "const m = await import('./command');\n",
    'const m = await import(name);\n',
  ]) {
    assert.deepEqual(
      boundaryProblems(repository({ 'packages/config/src/index.ts': text })),
      ['packages/config/src/index.ts imports a module of its own, which the edge would bundle'],
      text,
    );
  }
  assert.deepEqual(
    boundaryProblems(repository({ 'packages/config/src/index.ts': "import { z } from 'zod';\n" })),
    [],
    'a package is not a module of its own',
  );
});

test("no package's modules import each other in a cycle, by the imports that run", () => {
  assert.deepEqual(
    boundaryProblems(
      repository({
        'packages/content/src/index.ts':
          "import { page } from './account.ts';\nexport const a = 1;\n",
        'packages/content/src/account.ts':
          'import { a } from "./index.ts";\nexport const page = a;\n',
      }),
    ),
    ['packages/content/src has an import cycle: index.ts → account.ts → index.ts'],
  );
  assert.deepEqual(
    boundaryProblems(
      repository({
        'packages/lifecycle/src/a.ts': "export * from './deep/b.ts';\n",
        'packages/lifecycle/src/deep/b.ts': "const c = await import('./c.ts');\n",
        'packages/lifecycle/src/deep/c.ts': "import '../a.ts';\n",
      }),
    ),
    ['packages/lifecycle/src has an import cycle: a.ts → deep/b.ts → deep/c.ts → a.ts'],
    'through subfolders, re-exports and import()',
  );
  assert.deepEqual(
    boundaryProblems(
      repository({
        'packages/content/src/index.ts':
          "import type { Page } from './account.ts';\nexport type A = Page;\n",
        'packages/content/src/account.ts':
          "import { a } from './index.ts';\nexport type Page = 1;\n",
      }),
    ),
    [],
    'a type-only import is erased, so it makes no cycle',
  );
});

/** A card module that renders another card it imports. */
const card = (other: string) =>
  `import { Other } from '${other}';\nexport function Card() {\n  return <div className="card"><Other /></div>;\n}\n`;

test("the cards' modules import each other in no cycle either, read as they run", () => {
  assert.deepEqual(
    boundaryProblems(
      repository({
        'packages/content/apps/make/live.tsx': card('../brief/live.tsx'),
        'packages/content/apps/brief/live.tsx': card('../make/live.tsx'),
      }),
    ),
    ['packages/content/apps has an import cycle: make/live.tsx → brief/live.tsx → make/live.tsx'],
  );
  assert.deepEqual(
    boundaryProblems(
      repository({
        'packages/content/apps/make/live.tsx': card('../ui/opened.tsx'),
        'packages/content/apps/brief/live.tsx': card('../ui/opened.tsx'),
        'packages/content/apps/ui/opened.tsx':
          "import { type Shown } from '../brief/view.ts';\nimport type { Live } from '../make/live.tsx';\nexport const Other = () => <p />;\n",
        'packages/content/apps/brief/view.ts': 'export type Shown = 1;\n',
      }),
    ),
    [],
    'a module both import breaks it, and a type-only import makes no cycle',
  );
  assert.deepEqual(
    boundaryProblems(repository({ 'packages/content/apps/bad.tsx': 'export const = <\n' })),
    ["packages/content/apps/bad.tsx can't be parsed, so its imports can't be checked"],
    'a module the check cannot read is named, not skipped',
  );
});

test('the plugin declares no local MCP server and pins no version', () => {
  const local = { mcpServers: { tool: { command: 'node' } } };
  assert.deepEqual(
    boundaryProblems(repository({ 'plugins/cmokit/.mcp.json': JSON.stringify(local) })),
    ['plugins/cmokit/.mcp.json declares tool, a local MCP server'],
  );
  assert.deepEqual(
    boundaryProblems(
      repository({
        'plugins/cmokit/.claude-plugin/plugin.json': JSON.stringify({
          name: 'cmokit',
          version: '1.0.0',
          ...local,
        }),
      }),
    ),
    [
      'plugins/cmokit/.claude-plugin/plugin.json declares tool, a local MCP server',
      'plugins/cmokit/.claude-plugin/plugin.json pins a version, so a Claude Code install would stay on its first copy',
    ],
  );
});

test("what the shipped migrations call imports nothing, so it can't change with the live code", () => {
  assert.deepEqual(
    boundaryProblems(
      repository({
        'packages/content/src/frozen.ts': "import { RATES } from './experiments.ts';\n",
      }),
    ),
    [
      'packages/content/src/frozen.ts imports a module, which shipped migrations would then change with',
    ],
  );
  for (const text of [
    'import { RATES } from "./experiments.ts";\n',
    "export { RATES } from './experiments.ts';\n",
    "const { RATES } = await import('./experiments.ts');\n",
  ]) {
    assert.deepEqual(
      boundaryProblems(repository({ 'packages/content/src/frozen.ts': text })),
      [
        'packages/content/src/frozen.ts imports a module, which shipped migrations would then change with',
      ],
      text,
    );
  }
});

test('every workflow in the production environment waits in the one production-data queue', () => {
  const own = PRODUCTION.replace('group: production-data', 'group: restore');
  const single = PRODUCTION.replace('  queue: max\n', '');
  const none = PRODUCTION.replace(/concurrency:\n(?: {2}.*\n)+/, '');
  assert.deepEqual(
    boundaryProblems(
      repository({
        '.github/workflows/restore.yml': own,
        '.github/workflows/record.yml': single,
        '.github/workflows/clips.yml': none,
      }),
    ),
    ['restore.yml', 'record.yml', 'clips.yml'].map(
      (file) =>
        `.github/workflows/${file} runs in production outside the production-data queue (group: production-data, queue: max)`,
    ),
  );
});

test("this repository's boundaries hold, run as the program CI runs", () => {
  const root = join(import.meta.dirname, '..', '..');
  const run = spawnSync(process.execPath, ['scripts/check-boundaries.ts'], {
    cwd: root,
    encoding: 'utf8',
  });
  assert.equal(run.status, 0, run.stderr);
  assert.equal(run.stdout, 'Package boundaries hold.\n');
});
