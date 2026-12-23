import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

// GitHub runs deploy-hosted as it is on main when the run starts, against the commit CI passed on, so a
// commit whose own copy of the workflow differs is skipped rather than deployed with steps that don't
// match it, and every other commit deploys, however far main has moved on (ADR-0066).

const root = join(import.meta.dirname, '..', '..');
const workflow = readFileSync(join(root, '.github/workflows/deploy-hosted.yml'), 'utf8');
const lines = workflow.split('\n');
const STEP = 'Skip a commit whose deploy steps have changed since';

/** The shell of the step that decides, as the runner gets it: the `run: |` block under that step. */
function decider(): string {
  const named = lines.findIndex((line) => line.trim() === `name: ${STEP}`);
  assert.ok(named >= 0, 'the workflow has the step that decides');
  const start = lines.findIndex((line, i) => i > named && line.trim() === 'run: |');
  const indent = (lines[start + 1] ?? '').search(/\S/);
  const body: string[] = [];
  for (const line of lines.slice(start + 1)) {
    if (line.trim() !== '' && line.search(/\S/) < indent) break;
    body.push(line.slice(indent));
  }
  return body.join('\n');
}

/**
 * Runs the step for a deploy of `sha` from the workflow as it is at `running`, where `steps` gives each
 * commit's copy of the workflow, and returns what it set and noted.
 */
function decide(event: string, sha: string, running: string, steps: Record<string, string>) {
  const dir = mkdtempSync(join(tmpdir(), 'deploy-newest-'));
  try {
    const gh = join(dir, 'gh');
    const answers = Object.entries(steps)
      .map(
        ([ref, blob]) =>
          `[ "$*" = "api repos/owner/repo/contents/.github/workflows/deploy-hosted.yml?ref=${ref} --jq .sha" ] && echo ${blob}`,
      )
      .join('\n');
    writeFileSync(gh, `#!/bin/sh\n${answers}\nexit 0\n`);
    chmodSync(gh, 0o755);
    const output = join(dir, 'output');
    writeFileSync(output, '');
    const run = spawnSync('bash', ['-e', '-c', decider()], {
      encoding: 'utf8',
      env: {
        PATH: `${dir}:${process.env.PATH ?? ''}`,
        GITHUB_REPOSITORY: 'owner/repo',
        GITHUB_OUTPUT: output,
        GITHUB_SHA: running,
        EVENT: event,
        DEPLOY_SHA: sha,
      },
    });
    assert.equal(run.status, 0, run.stderr);
    return { output: readFileSync(output, 'utf8').trim(), notice: run.stdout.trim() };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const older = 'a'.repeat(40);
const newer = 'b'.repeat(40);
const same = { [older]: 'blob1', [newer]: 'blob1' };
const changed = { [older]: 'blob1', [newer]: 'blob2' };

test('the commit main is at deploys', () => {
  assert.deepEqual(decide('workflow_run', newer, newer, same), {
    output: 'deploy=true',
    notice: '',
  });
});

test('a commit main has moved past still deploys while its deploy steps are the same', () => {
  assert.deepEqual(decide('workflow_run', older, newer, same), {
    output: 'deploy=true',
    notice: '',
  });
});

test('a commit whose deploy steps changed after it is skipped, and the run says by which commit', () => {
  const { output, notice } = decide('workflow_run', older, newer, changed);
  assert.equal(output, 'deploy=false');
  assert.ok(notice.startsWith('::notice::'), notice);
  assert.ok(notice.includes(older) && notice.includes(newer), notice);
});

test('a run by hand deploys main as it is', () => {
  assert.equal(decide('workflow_dispatch', older, newer, changed).output, 'deploy=true');
});

test('the deploy job waits on that step and runs only when it says to', () => {
  const job = workflow.slice(workflow.indexOf('\n  deploy:\n'));
  assert.match(job, /^\s+needs: newest$/m);
  assert.match(job, /^\s+if: needs\.newest\.outputs\.deploy == 'true'$/m);
  assert.match(workflow, /deploy: \$\{\{ steps\.newest\.outputs\.deploy \}\}/);
});
