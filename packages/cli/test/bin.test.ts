// The `cmokit` command, run as a program: it prints what the command returns and exits with its code.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { test } from 'node:test';

const bin = join(import.meta.dirname, '..', 'src', 'bin.ts');
const tsx = join(import.meta.dirname, '..', '..', '..', 'scripts', 'tsx.ts');

const cmokit = (...args: string[]) =>
  spawnSync(process.execPath, ['--conditions=cmokit-source', '--import', tsx, bin, ...args], {
    encoding: 'utf8',
  });

test('help prints the usage and exits 0; an unknown command prints it and exits 2', () => {
  const help = cmokit('--help');
  assert.equal(help.status, 0);
  assert.match(help.stdout, /^Usage: cmokit /);
  const unknown = cmokit('nonsense');
  assert.equal(unknown.status, 2);
  assert.equal(unknown.stdout, help.stdout);
});
