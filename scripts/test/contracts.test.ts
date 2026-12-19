import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  contracts,
  declarations,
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
