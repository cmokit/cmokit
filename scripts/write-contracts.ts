// Writes docs/contracts/ (ADR-0071) from the content server's tool list and each published package's
// built declarations, with the functions in scripts/contracts.ts. `npm run contracts` writes them
// after `npm run build`; `npm run check:contracts` fails when the committed copies are not current.

import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { toolsContract, typesContract } from './contracts.ts';

const root = join(import.meta.dirname, '..');
const target = join(root, 'docs', 'contracts');

/** Every file under a directory, recursively. */
const walk = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? walk(join(dir, entry.name)) : [join(dir, entry.name)]);

/** The published packages that export types: not private, with an `exports` map. */
function typedPackages(): { dir: string; name: string }[] {
  return readdirSync(join(root, 'packages')).flatMap((dir) => {
    const manifest = JSON.parse(readFileSync(join(root, 'packages', dir, 'package.json'), 'utf8'));
    return !manifest.private && manifest.exports ? [{ dir, name: manifest.name as string }] : [];
  });
}

async function contracts(): Promise<Map<string, string>> {
  const { listTools } = await import('../packages/content/src/index.ts');
  // Every card built, as hosted CMOKit runs, so card-only tools and the upload probe are listed.
  const apps = { waitlist: '', setup: '', boost: '', make: '', status: '', brief: '', brand: '', plan: '', messages: '', probe: '' };
  const out = new Map([['mcp-tools.json', toolsContract(listTools(apps) as { name: string }[])]]);
  for (const { dir, name } of typedPackages()) {
    const dist = join(root, 'packages', dir, 'dist');
    const files = walk(dist).filter((path) => path.endsWith('.d.ts'))
      .map((path) => ({ path: relative(join(root, 'packages', dir), path), text: readFileSync(path, 'utf8') }));
    if (files.length === 0) throw new Error(`packages/${dir} has no declarations; run npm run build first`);
    out.set(`${dir}.d.ts`, typesContract(name, files));
  }
  return out;
}

{
  const wanted = await contracts();
  if (process.argv.includes('--check')) {
    const stale = [...wanted].filter(([file, text]) => {
      try { return readFileSync(join(target, file), 'utf8') !== text; } catch { return true; }
    }).map(([file]) => file);
    const extra = readdirSync(target).filter((file) => !wanted.has(file) && file !== 'README.md');
    if (stale.length || extra.length) {
      console.error([...stale.map((f) => `docs/contracts/${f} is not current`), ...extra.map((f) => `docs/contracts/${f} is no contract`)].join('\n'));
      console.error('\nRun `npm run build && npm run contracts`, and commit the result for a code owner to review.');
      process.exit(1);
    }
    console.log(`${wanted.size} contracts are current.`);
  } else {
    mkdirSync(target, { recursive: true });
    for (const [file, text] of wanted) writeFileSync(join(target, file), text);
    console.log(`Wrote ${wanted.size} contracts to docs/contracts/.`);
  }
}
