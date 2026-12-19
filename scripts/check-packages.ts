// Checks what each published package would put on npm (ADR-0070): publint packs it as `npm pack` would
// and fails on a missing file, an export that points nowhere, or types that do not resolve. Run with
// `npm run check:packages` after `npm run build`.

import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { publint } from 'publint';
import { formatMessage } from 'publint/utils';

const root = join(import.meta.dirname, '..');
let problems = 0;
for (const dir of readdirSync(join(root, 'packages'))) {
  const pkgDir = join(root, 'packages', dir);
  const manifest = JSON.parse(readFileSync(join(pkgDir, 'package.json'), 'utf8'));
  if (manifest.private) continue;
  const { messages } = await publint({ pkgDir, strict: true, pack: 'npm' });
  for (const message of messages) {
    console.error(`${manifest.name}: ${formatMessage(message, manifest) ?? message.code}`);
    problems++;
  }
}
if (problems) {
  console.error(`\n${problems} problem${problems === 1 ? '' : 's'} in what the packages would publish.`);
  process.exit(1);
}
console.log('Every published package packs cleanly.');
