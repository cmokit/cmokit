import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { packageProblems, readPackages } from '../check-packages.ts';

test('each published package is linted, its problems named by package, and a private one is left out', async () => {
  const linted: string[] = [];
  const problems = await packageProblems(
    [
      { dir: 'packages/cli', manifest: { name: '@x/cli' } },
      { dir: 'packages/content', manifest: { name: '@x/content', private: true } },
      { dir: 'packages/edge', manifest: { name: '@x/edge' } },
    ],
    async (dir) => {
      linted.push(dir);
      return dir.endsWith('edge') ? ['exports points to a file that does not exist'] : [];
    },
  );
  assert.deepEqual(linted, ['packages/cli', 'packages/edge']);
  assert.deepEqual(problems, ['@x/edge: exports points to a file that does not exist']);
});

test('the packages are read from the repository, private ones marked', () => {
  const root = join(import.meta.dirname, '..', '..');
  const packages = readPackages(root);
  const named = (name: string) => packages.find((p) => p.manifest.name === name);
  assert.equal(packages.length, readdirSync(join(root, 'packages')).length);
  assert.equal(named('@cmokit/content')?.manifest.private, true);
  assert.equal(named('@cmokit/cli')?.dir, join(root, 'packages', 'cli'));
});
