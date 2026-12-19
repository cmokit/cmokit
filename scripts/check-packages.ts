// Checks what each published package would put on npm (ADR-0070): publint packs it as `npm pack` would
// and fails on a missing file, an export that points nowhere, or types that do not resolve. Run with
// `npm run check:packages` after `npm run build`.

import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

export interface Manifest {
  name: string;
  private?: boolean;
}

/** Each published package's problems, as `<name>: <message>`; private packages are not published, so not checked. */
export async function packageProblems(
  packages: { dir: string; manifest: Manifest }[],
  lint: (dir: string, manifest: Manifest) => Promise<string[]>,
): Promise<string[]> {
  const problems: string[] = [];
  for (const { dir, manifest } of packages) {
    if (manifest.private) continue;
    for (const message of await lint(dir, manifest)) problems.push(`${manifest.name}: ${message}`);
  }
  return problems;
}

/** Every workspace package under a repository's `packages/`, with its manifest. */
export const readPackages = (root: string) =>
  readdirSync(join(root, 'packages')).map((dir) => ({
    dir: join(root, 'packages', dir),
    manifest: JSON.parse(
      readFileSync(join(root, 'packages', dir, 'package.json'), 'utf8'),
    ) as Manifest,
  }));

if (import.meta.main) {
  const { publint } = await import('publint');
  const { formatMessage } = await import('publint/utils');
  const packages = readPackages(join(import.meta.dirname, '..'));
  const problems = await packageProblems(packages, async (pkgDir, manifest) => {
    const { messages } = await publint({ pkgDir, strict: true, pack: 'npm' });
    return messages.map((message) => formatMessage(message, manifest as never) ?? message.code);
  });
  if (problems.length) {
    console.error(
      `${problems.join('\n')}\n\n${problems.length} problem${problems.length === 1 ? '' : 's'} in what the packages would publish.`,
    );
    process.exit(1);
  }
  console.log('Every published package packs cleanly.');
}
