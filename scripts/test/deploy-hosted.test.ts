import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

// GitHub runs deploy-hosted as it is on main now, against the commit CI passed on, so a commit main
// has moved past is skipped rather than deployed with steps that may not match it (ADR-0066).

const root = join(import.meta.dirname, '..', '..');
const workflow = readFileSync(join(root, '.github/workflows/deploy-hosted.yml'), 'utf8');
const lines = workflow.split('\n');
const STEP = 'Skip a commit that main has moved past';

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

/** Runs the step with main at `head`, for a deploy of `sha`, and returns what it set and noted. */
function decide(event: string, sha: string, head: string) {
  const dir = mkdtempSync(join(tmpdir(), 'deploy-newest-'));
  try {
    const gh = join(dir, 'gh');
    writeFileSync(
      gh,
      `#!/bin/sh\n[ "$*" = "api repos/owner/repo/commits/main --jq .sha" ] && echo ${head}\n`,
    );
    chmodSync(gh, 0o755);
    const output = join(dir, 'output');
    writeFileSync(output, '');
    const run = spawnSync('bash', ['-e', '-c', decider()], {
      encoding: 'utf8',
      env: {
        PATH: `${dir}:${process.env.PATH ?? ''}`,
        GITHUB_REPOSITORY: 'owner/repo',
        GITHUB_OUTPUT: output,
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

test('a commit main is still at is deployed', () => {
  assert.deepEqual(decide('workflow_run', newer, newer), { output: 'deploy=true', notice: '' });
});

test('a commit main has moved past is skipped, and the run says which commit will ship it', () => {
  const { output, notice } = decide('workflow_run', older, newer);
  assert.equal(output, 'deploy=false');
  assert.ok(notice.startsWith('::notice::'), notice);
  assert.ok(notice.includes(older) && notice.includes(newer), notice);
});

test('a run by hand deploys main as it is', () => {
  assert.equal(decide('workflow_dispatch', older, newer).output, 'deploy=true');
});

test('the deploy job waits on that step and runs only when it says to', () => {
  const job = workflow.slice(workflow.indexOf('\n  deploy:\n'));
  assert.match(job, /^\s+needs: newest$/m);
  assert.match(job, /^\s+if: needs\.newest\.outputs\.deploy == 'true'$/m);
  assert.match(workflow, /deploy: \$\{\{ steps\.newest\.outputs\.deploy \}\}/);
});
