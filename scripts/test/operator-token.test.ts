// A workflow's operator token (NFR-07): masked in its logs before anything else, then handed to the
// job's later steps through its environment file, and never written anywhere else.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { operatorToken } from '../../packages/content/src/operator.ts';
import { handOver } from '../operator-token.ts';

const KEY = Buffer.alloc(32, 3).toString('base64');

test('the token is masked first, then appended to the job environment, and nothing else is written', async () => {
  const token = await operatorToken(KEY);
  const written: string[] = [];
  const appended: [string, string][] = [];
  const problem = await handOver(
    { CREDENTIAL_KEY: KEY, GITHUB_ENV: '/runner/env' },
    (line) => written.push(line),
    (file, line) => appended.push([file, line]),
  );
  assert.equal(problem, undefined);
  assert.deepEqual(written, [`::add-mask::${token}`]);
  assert.deepEqual(appended, [['/runner/env', `OPERATOR_TOKEN=${token}\n`]]);
});

test('without the credential key or a job environment it hands over nothing', async () => {
  for (const env of [{ GITHUB_ENV: '/runner/env' }, { CREDENTIAL_KEY: KEY }]) {
    const touched: string[] = [];
    const problem = await handOver(
      env,
      (line) => touched.push(line),
      (file) => touched.push(file),
    );
    assert.equal(problem, 'Run with CREDENTIAL_KEY and GITHUB_ENV set, in a workflow step.');
    assert.deepEqual(touched, []);
  }
});

test('run as the program, it masks the token and writes it to the job environment file', async () => {
  const file = join(mkdtempSync(join(tmpdir(), 'operator-')), 'env');
  const run = spawnSync(process.execPath, [join(import.meta.dirname, '..', 'operator-token.ts')], {
    encoding: 'utf8',
    env: { PATH: process.env.PATH, CREDENTIAL_KEY: KEY, GITHUB_ENV: file },
  });
  const token = await operatorToken(KEY);
  assert.equal(run.status, 0, run.stderr);
  assert.equal(run.stdout, `::add-mask::${token}\n`);
  assert.equal(readFileSync(file, 'utf8'), `OPERATOR_TOKEN=${token}\n`);
  const bare = spawnSync(process.execPath, [join(import.meta.dirname, '..', 'operator-token.ts')], {
    encoding: 'utf8',
    env: { PATH: process.env.PATH },
  });
  assert.equal(bare.status, 1);
  assert.match(bare.stderr, /Run with CREDENTIAL_KEY and GITHUB_ENV set/);
});
