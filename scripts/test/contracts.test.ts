import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  contracts,
  declarations,
  exportedTypes,
  reachable,
  typedPackages,
  shape,
  staleContracts,
  toolsContract,
  typesContract,
} from '../contracts.ts';

test('a tool keeps its shape and loses its prose, except arguments named like prose', () => {
  const tool = {
    name: 'piece_save',
    title: 'Save a piece',
    description: 'Saves it.',
    lead: 'Say nothing.',
    inputSchema: {
      type: 'object',
      description: 'The input.',
      properties: {
        title: { type: 'string', description: "The piece's title." },
        description: { type: 'string', enum: ['a', 'b'] },
      },
      required: ['title'],
    },
    annotations: { title: 'Save a piece', readOnlyHint: false },
  };
  assert.deepEqual(shape(tool), {
    name: 'piece_save',
    inputSchema: {
      type: 'object',
      properties: { title: { type: 'string' }, description: { type: 'string', enum: ['a', 'b'] } },
      required: ['title'],
    },
    annotations: { readOnlyHint: false },
  });
});

test('the tools contract lists tools by name, whatever order they come in', () => {
  const tools = [{ name: 'b_tool' }, { name: 'a_tool' }];
  assert.equal(toolsContract(tools), toolsContract([...tools].reverse()));
  assert.deepEqual(
    JSON.parse(toolsContract(tools)).map((t: { name: string }) => t.name),
    ['a_tool', 'b_tool'],
  );
});

test('declarations leave out comments and blank lines, so rewording a comment changes nothing', () => {
  const before =
    '/** Old words. */\nexport declare function f(a: string): void;\n\n// note\nexport type T = 1;\n';
  const after =
    '/**\n * New words,\n * on two lines.\n */\nexport declare function f(a: string): void;\nexport type T = 1;\n';
  assert.equal(declarations(before), declarations(after));
  assert.equal(
    declarations(before),
    'export declare function f(a: string): void;\nexport type T = 1;',
  );
});

test('a trailing comma in a list is layout, not a change', () => {
  assert.equal(
    declarations("export { a, b, } from './x.ts';\nexport type L = [1, 2,];"),
    "export { a, b } from './x.ts';\nexport type L = [1, 2];",
  );
});

test("a package's types contract names each file, in path order", () => {
  const contract = typesContract('@x/y', [
    { path: 'dist/b.d.ts', text: 'export type B = 2;' },
    { path: 'dist/a.d.ts', text: 'export type A = 1;' },
  ]);
  assert.ok(
    contract.indexOf('// dist/a.d.ts\nexport type A = 1;') <
      contract.indexOf('// dist/b.d.ts\nexport type B = 2;'),
  );
  assert.ok(contract.startsWith('// The published types of @x/y'));
});

test('every contract is named by its file, and a package with no declarations is refused', () => {
  const wanted = contracts(
    [{ name: 'a_tool' }],
    [
      {
        dir: 'cli',
        name: '@x/cli',
        files: [{ path: 'dist/index.d.ts', text: 'export type A = 1;' }],
      },
    ],
  );
  assert.deepEqual([...wanted.keys()], ['mcp-tools.json', 'cli.d.ts']);
  assert.throws(
    () => contracts([], [{ dir: 'edge', name: '@x/edge', files: [] }]),
    /packages\/edge has no declarations/,
  );
});

test('a contract that differs, or a file that is no contract, is stale; the README is neither', () => {
  const wanted = new Map([
    ['mcp-tools.json', '[]\n'],
    ['cli.d.ts', 'A'],
  ]);
  assert.deepEqual(
    staleContracts(
      wanted,
      new Map([
        ['mcp-tools.json', '[]\n'],
        ['cli.d.ts', 'A'],
        ['README.md', 'x'],
      ]),
    ),
    [],
  );
  assert.deepEqual(
    staleContracts(
      wanted,
      new Map([
        ['mcp-tools.json', '[]\n'],
        ['old.d.ts', 'B'],
      ]),
    ),
    ['docs/contracts/cli.d.ts is not current', 'docs/contracts/old.d.ts is no contract'],
  );
});

test("a package's exports map names its entries' declaration files, however its conditions nest", () => {
  assert.deepEqual(
    exportedTypes({
      '.': {
        'cmokit-source': './src/index.ts',
        types: './dist/index.d.ts',
        default: './dist/index.js',
      },
      './worker': { node: { types: './dist/worker.d.ts' }, default: './dist/worker.js' },
      './package.json': './package.json',
    }),
    ['dist/index.d.ts', 'dist/worker.d.ts'],
  );
  assert.deepEqual(exportedTypes(undefined), []);
});

/** A package's built declarations: an entry that imports a type, re-exports a module, and names one in import(). */
const BUILT = [
  {
    path: 'dist/index.d.ts',
    text: "import type { A } from './a.ts';\nexport * from './b.js';\nexport type C = typeof import('./c');\nexport declare const f: (a: A) => void;\n",
  },
  { path: 'dist/a.d.ts', text: "export type A = { d: import('./nested/d.ts').D };\n" },
  { path: 'dist/b.d.ts', text: 'export declare const b = 1;\n' },
  { path: 'dist/c/index.d.ts', text: 'export declare const c = 1;\n' },
  { path: 'dist/nested/d.d.ts', text: "import type { Z } from '@x/other';\nexport type D = Z;\n" },
  { path: 'dist/command.d.ts', text: 'export declare function run(): void;\n' },
  { path: 'dist/bin.d.ts', text: "import './command.ts';\n" },
];

test('the contract holds what the entries reach, by import, re-export or import(), and nothing else', () => {
  assert.deepEqual(
    reachable(['dist/index.d.ts'], BUILT).map((file) => file.path),
    ['dist/index.d.ts', 'dist/a.d.ts', 'dist/b.d.ts', 'dist/c/index.d.ts', 'dist/nested/d.d.ts'],
  );
});

test('a change to a module no export reaches leaves the contract as it was; a reached one changes it', () => {
  const contract = (files: typeof BUILT) =>
    typesContract('@x/cli', reachable(['dist/index.d.ts'], files));
  const changed = (path: string) =>
    BUILT.map((file) =>
      file.path === path ? { ...file, text: 'export declare function other(): number;\n' } : file,
    );
  assert.equal(contract(changed('dist/command.d.ts')), contract(BUILT));
  assert.equal(contract(changed('dist/bin.d.ts')), contract(BUILT));
  assert.notEqual(contract(changed('dist/nested/d.d.ts')), contract(BUILT));
});

test('the published packages are read from their manifests and built declarations; a private one is not', () => {
  const root = mkdtempSync(join(tmpdir(), 'contracts-'));
  const write = (path: string, text: string) => {
    mkdirSync(join(root, path, '..'), { recursive: true });
    writeFileSync(join(root, path), text);
  };
  try {
    write(
      'packages/cli/package.json',
      JSON.stringify({ name: '@x/cli', exports: { '.': { types: './dist/index.d.ts' } } }),
    );
    write('packages/cli/dist/index.d.ts', "export * from './lib/a.ts';\n");
    write('packages/cli/dist/lib/a.d.ts', 'export type A = 1;\n');
    write('packages/cli/dist/bin.d.ts', 'export {};\n');
    write('packages/cli/dist/index.js', '');
    write(
      'packages/server/package.json',
      JSON.stringify({ name: '@x/server', private: true, exports: {} }),
    );
    write(
      'packages/starter/package.json',
      JSON.stringify({ name: 'create-x', bin: 'dist/index.js' }),
    );
    write(
      'packages/unbuilt/package.json',
      JSON.stringify({ name: '@x/unbuilt', exports: { '.': { types: './dist/index.d.ts' } } }),
    );
    assert.deepEqual(
      typedPackages(root).map((p) => [p.dir, p.name, p.files.map((f) => f.path)]),
      [
        ['cli', '@x/cli', ['dist/index.d.ts', 'dist/lib/a.d.ts']],
        ['unbuilt', '@x/unbuilt', []],
      ],
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
