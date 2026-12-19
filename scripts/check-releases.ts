// Runs the release rules of ADR-0070 (scripts/releases.ts) on a pull request, comparing it with the
// base PR_BASE names; CI sets it on a pull request. `npm run check:releases`. Also prints a package's
// release notes for publish.yml: `node scripts/check-releases.ts notes <package dir>`.

import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { releaseNotes, releaseProblems, type Change } from './releases.ts';

const root = join(import.meta.dirname, '..');

// `node scripts/check-releases.ts notes <package dir>`: the release notes for the package's current version.
if (process.argv[2] === 'notes') {
  const dir = join(root, 'packages', process.argv[3]!);
  const { version } = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
  let changelog = '';
  try { changelog = readFileSync(join(dir, 'CHANGELOG.md'), 'utf8'); } catch { /* none yet */ }
  console.log(releaseNotes(changelog, version) ?? `Version ${version}.`);
  process.exit(0);
}

{
  const base = process.env.PR_BASE;
  if (!base) {
    console.log('PR_BASE is not set, so the release rules are not checked.');
    process.exit(0);
  }
  const git = (...args: string[]) => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  const at = (ref: string | undefined, path: string) => {
    try { return ref ? git('show', `${ref}:${path}`) : readFileSync(join(root, path), 'utf8'); } catch { return undefined; }
  };
  const packages = (ref?: string) => readdirSync(join(root, 'packages')).flatMap((dir) => {
    const text = at(ref, `packages/${dir}/package.json`);
    if (!text) return [];
    const manifest = JSON.parse(text);
    return manifest.private ? [] : [{ dir, name: manifest.name, version: manifest.version }];
  });
  const status = git('diff', '--name-status', base).split('\n').filter(Boolean).map((line) => line.split('\t'));
  const isChangeset = (path: string) => /^\.changeset\/[^/]+\.md$/.test(path) && path !== '.changeset/README.md';
  const head = packages();
  const change: Change = {
    base: packages(base),
    head,
    changed: status.map((parts) => parts.at(-1)!),
    added: new Map(status.filter(([s, path]) => s === 'A' && isChangeset(path)).map(([, path]) => [path, at(undefined, path)!])),
    deleted: status.filter(([s, path]) => s === 'D' && isChangeset(path)).length,
    contracts: new Map(head.flatMap((p) => {
      const path = `docs/contracts/${p.dir}.d.ts`;
      const before = at(base, path);
      const after = at(undefined, path);
      return before && after ? [[p.dir, { before, after }]] : [];
    })),
  };
  const problems = releaseProblems(change);
  if (problems.length) {
    console.error(problems.join('\n'));
    process.exit(1);
  }
  console.log('The release rules hold.');
}
