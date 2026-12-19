import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  gatherChange,
  lostLines,
  notesFor,
  parseChangeset,
  releaseNotes,
  releaseProblems,
  ships,
  type Change,
} from '../releases.ts';

const cli = { dir: 'cli', name: '@cmokit/cli', version: '0.4.1' };
const edge = { dir: 'edge', name: '@cmokit/edge', version: '0.4.0' };
const change = (over: Partial<Change>): Change => ({
  base: [cli, edge],
  head: [cli, edge],
  changed: [],
  added: new Map(),
  deleted: 0,
  contracts: new Map(),
  ...over,
});
const changeset = (lines: string[]) => `---\n${lines.join('\n')}\n---\n\nWhat changed.\n`;

test('a changeset names its packages and bumps, and an empty one names none', () => {
  assert.deepEqual(
    [...parseChangeset(changeset(['"@cmokit/cli": minor', "'create-cmokit': patch"]))],
    [
      ['@cmokit/cli', 'minor'],
      ['create-cmokit', 'patch'],
    ],
  );
  assert.equal(parseChangeset('---\n---\n').size, 0);
});

test("a package ships its source, template, manifest and README, not its tests or its template's installs", () => {
  for (const path of [
    'src/index.ts',
    'template/src/pages/index.astro',
    'package.json',
    'README.md',
  ])
    assert.ok(ships(path), path);
  for (const path of [
    'test/index.test.ts',
    'tsconfig.build.json',
    'template/node_modules/x/index.js',
    'dist/index.js',
  ])
    assert.ok(!ships(path), path);
});

test('a shipped change needs a changeset naming the package, or an empty one', () => {
  const changed = ['packages/cli/src/index.ts', 'packages/edge/test/edge.test.ts'];
  const [problem, ...rest] = releaseProblems(change({ changed }));
  assert.match(problem!, /^@cmokit\/cli changes what it ships with no changeset/);
  assert.deepEqual(rest, [], 'a test-only change to edge needs nothing');
  assert.deepEqual(
    releaseProblems(
      change({
        changed,
        added: new Map([['.changeset/a.md', changeset(['"@cmokit/cli": patch'])]]),
      }),
    ),
    [],
  );
  assert.deepEqual(
    releaseProblems(change({ changed, added: new Map([['.changeset/a.md', changeset([])]]) })),
    [],
  );
  assert.match(
    releaseProblems(
      change({
        changed,
        added: new Map([['.changeset/a.md', changeset(['"@cmokit/edge": patch'])]]),
      }),
    )[0]!,
    /^@cmokit\/cli/,
  );
});

test('a contract that loses a line needs a minor or major changeset; one that only gains needs any', () => {
  const before = 'export declare function f(a: string): void;\nexport type T = 1;';
  assert.ok(lostLines(before, before.replace('a: string', 'a: number')));
  assert.ok(lostLines(before, 'export type T = 1;'));
  assert.ok(!lostLines(before, `${before}\nexport type U = 2;`));
  assert.ok(
    !lostLines(`// written by an old script\n${before}`, `// written by a new one\n${before}`),
    "a contract's own comment is no declaration",
  );

  const changed = ['packages/cli/src/index.ts', 'docs/contracts/cli.d.ts'];
  const broken = new Map([['cli', { before, after: 'export type T = 1;' }]]);
  for (const [bump, ok] of [
    ['patch', false],
    ['minor', true],
    ['major', true],
  ] as const) {
    const problems = releaseProblems(
      change({
        changed,
        contracts: broken,
        added: new Map([['.changeset/a.md', changeset([`"@cmokit/cli": ${bump}`])]]),
      }),
    );
    assert.equal(problems.length === 0, ok, bump);
    if (!ok) assert.match(problems[0]!, /needs a minor bump, not patch$/);
  }
  const grown = new Map([['cli', { before, after: `${before}\nexport type U = 2;` }]]);
  assert.deepEqual(
    releaseProblems(
      change({
        changed,
        contracts: grown,
        added: new Map([['.changeset/a.md', changeset(['"@cmokit/cli": patch'])]]),
      }),
    ),
    [],
  );
});

test('a version moves only in a release pull request, which deletes changesets and changes nothing else', () => {
  const released = [{ ...cli, version: '0.5.0' }, edge];
  const releaseFiles = [
    'packages/cli/package.json',
    'packages/cli/CHANGELOG.md',
    'package-lock.json',
    '.changeset/a.md',
  ];
  assert.deepEqual(
    releaseProblems(change({ head: released, changed: releaseFiles, deleted: 1 })),
    [],
  );

  const cases: [Partial<Change>, string][] = [
    [
      { changed: releaseFiles.filter((f) => !f.startsWith('.changeset')), deleted: 0 },
      'no changeset deleted',
    ],
    [
      { changed: [...releaseFiles, 'packages/cli/src/index.ts'], deleted: 1 },
      'beside a code change',
    ],
    [
      {
        changed: [...releaseFiles, '.changeset/b.md'],
        deleted: 1,
        added: new Map([['.changeset/b.md', changeset([])]]),
      },
      'beside a new changeset',
    ],
  ];
  for (const [over, why] of cases) {
    const problems = releaseProblems(change({ head: released, ...over }));
    assert.equal(problems.length, 1, why);
    assert.match(
      problems[0]!,
      /^@cmokit\/cli moves from 0\.4\.1 to 0\.5\.0: a version moves only in a release pull request/,
      why,
    );
  }
});

test("a release's notes are its version's section of the changelog", () => {
  const changelog =
    '# @cmokit/cli\n\n## 0.5.0\n\n### Minor Changes\n\n- abc1234: Sites set their own consent banner.\n\n## 0.4.1\n\n- Older.\n';
  assert.equal(
    releaseNotes(changelog, '0.5.0'),
    '### Minor Changes\n\n- abc1234: Sites set their own consent banner.',
  );
  assert.equal(releaseNotes(changelog, '0.4.1'), '- Older.');
  assert.equal(releaseNotes(changelog, '0.6.0'), undefined);
});

test('the change is read from the diff and both sides of each file, leaving private packages out', () => {
  const files: Record<string, [string | undefined, string | undefined]> = {
    'packages/cli/package.json': [
      JSON.stringify({ name: '@cmokit/cli', version: '0.4.1' }),
      JSON.stringify({ name: '@cmokit/cli', version: '0.4.1' }),
    ],
    'packages/content/package.json': [
      JSON.stringify({ name: '@cmokit/content', version: '0.1.0' }),
      JSON.stringify({ name: '@cmokit/content', version: '0.1.0', private: true }),
    ],
    'docs/contracts/cli.d.ts': ['export type A = 1;', 'export type B = 2;'],
    '.changeset/new.md': [undefined, changeset(['"@cmokit/cli": minor'])],
  };
  const change = gatherChange({
    dirs: ['cli', 'content'],
    status: [
      ['M', 'packages/cli/src/index.ts'],
      ['A', '.changeset/new.md'],
      ['D', '.changeset/old.md'],
      ['A', '.changeset/README.md'],
      ['R100', 'a.md', 'b.md'],
    ],
    read: (path, atBase) => files[path]?.[atBase ? 0 : 1],
  });
  assert.deepEqual(
    change.base.map((p) => p.dir),
    ['cli', 'content'],
  );
  assert.deepEqual(
    change.head.map((p) => p.dir),
    ['cli'],
    'content is private in the change',
  );
  assert.deepEqual(change.changed, [
    'packages/cli/src/index.ts',
    '.changeset/new.md',
    '.changeset/old.md',
    '.changeset/README.md',
    'b.md',
  ]);
  assert.deepEqual(
    [...change.added.keys()],
    ['.changeset/new.md'],
    'the changesets README is no changeset',
  );
  assert.equal(change.deleted, 1);
  assert.deepEqual(change.contracts.get('cli'), {
    before: 'export type A = 1;',
    after: 'export type B = 2;',
  });
});

test("a package's notes are its changelog section for its version, or a line naming the version", () => {
  const dir = mkdtempSync(join(tmpdir(), 'notes-'));
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: '@x/y', version: '0.2.0' }));
  assert.equal(notesFor(dir), 'Version 0.2.0.');
  writeFileSync(join(dir, 'CHANGELOG.md'), '# @x/y\n\n## 0.2.0\n\n- Faster.\n');
  assert.equal(notesFor(dir), '- Faster.');
});
