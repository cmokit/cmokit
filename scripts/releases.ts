// The release rules of ADR-0070, checked on a pull request against the base it merges into:
// a published package whose shipped files change has a changeset; a package whose published types lose
// a line (ADR-0071) has a minor or major one, since CMOKit's packages are 0.x; and a version moves only
// in a release pull request, which `changeset version` writes. `npm run check:releases` runs it when
// PR_BASE names the base; CI sets it on a pull request.

export type Bump = 'patch' | 'minor' | 'major';

/** The packages a changeset names, with each one's bump. An empty changeset names none. */
export function parseChangeset(text: string): Map<string, Bump> {
  const front = text.match(/^---\n([\s\S]*?)\n?---/);
  const bumps = new Map<string, Bump>();
  for (const line of (front?.[1] ?? '').split('\n')) {
    const entry = line.match(/^\s*["']?([^"':]+)["']?\s*:\s*(patch|minor|major)\s*$/);
    if (entry) bumps.set(entry[1].trim(), entry[2] as Bump);
  }
  return bumps;
}

/** Whether a path inside a package is something it ships: its source, its template, its manifest or its README. */
export const ships = (inPackage: string) =>
  /^(src|template)\//.test(inPackage) && !inPackage.startsWith('template/node_modules/')
  || inPackage === 'package.json' || inPackage === 'README.md';

/** Whether a contract lost a line: a removed or changed declaration, which breaks someone. */
export function lostLines(before: string, after: string): boolean {
  const kept = new Set(after.split('\n'));
  return before.split('\n').some((line) => line.trim() !== '' && !kept.has(line));
}

export interface Package {
  dir: string;
  name: string;
  version: string;
}

export interface Change {
  /** Published packages in the base and in the change, by directory. */
  base: Package[];
  head: Package[];
  /** Every path the change touches, relative to the repository's root. */
  changed: string[];
  /** Changesets the change adds, by file name, and how many it deletes. */
  added: Map<string, string>;
  deleted: number;
  /** Each package's types contract before and after, by directory, where it has one. */
  contracts: Map<string, { before: string; after: string }>;
}

const RELEASE_FILE = /^(packages\/.+\/(package\.json|CHANGELOG\.md)|package-lock\.json|\.changeset\/[^/]+\.md)$/;

export function releaseProblems(change: Change): string[] {
  const problems: string[] = [];
  const baseVersion = new Map(change.base.map((p) => [p.dir, p.version]));
  const moved = change.head.filter((p) => baseVersion.has(p.dir) && baseVersion.get(p.dir) !== p.version);

  // A release pull request: versions move, the changesets that moved them go, and nothing else changes.
  if (moved.length > 0) {
    const others = change.changed.filter((path) => !RELEASE_FILE.test(path));
    if (others.length || change.added.size || change.deleted === 0) {
      for (const p of moved) {
        problems.push(`${p.name} moves from ${baseVersion.get(p.dir)} to ${p.version}: a version moves only in a release pull request, `
          + 'which `npm run release` writes from the changesets and which changes nothing else');
      }
    }
    return problems;
  }

  const bumps = new Map<string, Bump>();
  let empty = false;
  for (const text of change.added.values()) {
    const named = parseChangeset(text);
    if (named.size === 0) empty = true;
    for (const [name, bump] of named) {
      const rank = (b: Bump) => ['patch', 'minor', 'major'].indexOf(b);
      if (!bumps.has(name) || rank(bump) > rank(bumps.get(name)!)) bumps.set(name, bump);
    }
  }

  for (const p of change.head) {
    const shipped = change.changed.some((path) => path.startsWith(`packages/${p.dir}/`) && ships(path.slice(`packages/${p.dir}/`.length)));
    if (shipped && !bumps.has(p.name) && !empty) {
      problems.push(`${p.name} changes what it ships with no changeset: run \`npx changeset\`, or \`npx changeset --empty\` if it needs no release`);
    }
    const contract = change.contracts.get(p.dir);
    if (contract && lostLines(contract.before, contract.after)) {
      const bump = bumps.get(p.name);
      if (bump !== 'minor' && bump !== 'major') {
        problems.push(`${p.name}'s published types lose or change a declaration (docs/contracts/${p.dir}.d.ts), which breaks its users: `
          + `its changeset needs a minor bump${bump ? `, not ${bump}` : ''}`);
      }
    }
  }
  return problems;
}

/** A version's section of a changelog `changeset version` wrote, for its release notes. */
export function releaseNotes(changelog: string, version: string): string | undefined {
  const lines = changelog.split('\n');
  const start = lines.findIndex((line) => line.trim() === `## ${version}`);
  if (start < 0) return undefined;
  const end = lines.findIndex((line, i) => i > start && line.startsWith('## '));
  return lines.slice(start + 1, end < 0 ? undefined : end).join('\n').trim() || undefined;
}
