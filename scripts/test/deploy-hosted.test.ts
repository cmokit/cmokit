import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

// GitHub runs deploy-hosted as it is on main now, against the commit CI passed on. A commit main
// has moved past still deploys, unless a later commit's own deploy will ship it: when the deploy steps
// changed after it, or a later commit already passed CI (ADR-0066).

const root = join(import.meta.dirname, '..', '..');
const workflow = readFileSync(join(root, '.github/workflows/deploy-hosted.yml'), 'utf8');
const lines = workflow.split('\n');
const STEP = 'Skip a commit a later deploy will ship';
const STEPS = '.github/workflows/deploy-hosted.yml';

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

interface Main {
  /** The commit main is at. */
  head: string;
  /** The commits on main after the one deployed, oldest first. */
  later?: string[];
  /** The files changed since the one deployed. */
  files?: string[];
  /** The later commits whose CI has passed. */
  passed?: string[];
}

/** Runs the step for a deploy of `sha`, with main as given, and returns what it set and noted. */
function decide(event: string, sha: string, main: Main) {
  const dir = mkdtempSync(join(tmpdir(), 'deploy-newest-'));
  try {
    const compare = JSON.stringify({
      files: (main.files ?? []).map((filename) => ({ filename })),
      commits: (main.later ?? []).map((later) => ({ sha: later })),
    });
    writeFileSync(join(dir, 'compare.json'), compare);
    const passed = new Set(main.passed ?? []);
    const checks = (main.later ?? [])
      .map(
        (later) =>
          `  "api repos/owner/repo/commits/${later}/check-runs?check_name=All%20gates --jq "*) echo ${passed.has(later) ? 1 : 0} ;;`,
      )
      .join('\n');
    const gh = join(dir, 'gh');
    writeFileSync(
      gh,
      [
        '#!/bin/sh',
        'case "$*" in',
        `  "api repos/owner/repo/commits/main --jq .sha") echo ${main.head} ;;`,
        `  "api repos/owner/repo/compare/${sha}...${main.head}") cat "${join(dir, 'compare.json')}" ;;`,
        checks,
        '  *) echo "unexpected: $*" >&2; exit 1 ;;',
        'esac',
        '',
      ].join('\n'),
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
const middle = 'c'.repeat(40);
const newer = 'b'.repeat(40);

test('a commit main is still at is deployed', () => {
  assert.deepEqual(decide('workflow_run', newer, { head: newer }), {
    output: 'deploy=true',
    notice: '',
  });
});

test('a commit main has moved past still deploys while no later one has passed CI and the steps are the same', () => {
  const main = { head: newer, later: [middle, newer], files: ['packages/content/src/index.ts'] };
  assert.deepEqual(decide('workflow_run', older, main), { output: 'deploy=true', notice: '' });
});

test('a commit is skipped once a later one has passed CI, since that deploy ships it and comes first', () => {
  for (const passed of [[newer], [middle]]) {
    const { output, notice } = decide('workflow_run', older, {
      head: newer,
      later: [middle, newer],
      passed,
    });
    assert.equal(output, 'deploy=false', `passed ${passed.join()}`);
    assert.ok(notice.startsWith('::notice::'), notice);
    assert.ok(notice.includes(older) && notice.includes(passed[0]!), notice);
  }
});

test('a commit is skipped when the deploy steps changed after it, and the run says which commit ships it', () => {
  const { output, notice } = decide('workflow_run', older, {
    head: newer,
    later: [newer],
    files: ['README.md', STEPS],
  });
  assert.equal(output, 'deploy=false');
  assert.ok(notice.startsWith('::notice::'), notice);
  assert.ok(notice.includes(older) && notice.includes(newer), notice);
});

test('a run by hand deploys main as it is', () => {
  assert.equal(decide('workflow_dispatch', older, { head: newer }).output, 'deploy=true');
});

test('the deploy job waits on that step and runs only when it says to', () => {
  const job = workflow.slice(workflow.indexOf('\n  deploy:\n'));
  assert.match(job, /^\s+needs: newest$/m);
  assert.match(job, /^\s+if: needs\.newest\.outputs\.deploy == 'true'$/m);
  assert.match(workflow, /deploy: \$\{\{ steps\.newest\.outputs\.deploy \}\}/);
});
