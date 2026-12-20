import assert from 'node:assert/strict';
import { test } from 'node:test';
import { marker } from '../review-policy.ts';
import { classifyPullRequest, decideFrom, outputs, select, type Host } from '../review.ts';

const SHA = 'c'.repeat(40);

test('select reviews open pull requests from this repository with no verdict at their head', () => {
  const views: Record<string, object> = {
    1: { headRefOid: SHA, isCrossRepository: false, state: 'OPEN' },
    2: { headRefOid: SHA, isCrossRepository: true, state: 'OPEN' },
    3: { headRefOid: SHA, isCrossRepository: false, state: 'MERGED' },
    4: { headRefOid: SHA, isCrossRepository: false, state: 'OPEN' },
  };
  const host: Host = {
    gh: (...args) => {
      if (args[0] === 'pr' && args[1] === 'list') return [1, 2, 3, 4].map((number) => ({ number }));
      if (args[0] === 'pr' && args[1] === 'view') return views[args[2]!];
      // #4 already has the reviewer's verdict at its head.
      return args[3]!.endsWith('/4/comments')
        ? [[{ user: { type: 'Bot' }, body: marker(SHA) }]]
        : [[]];
    },
    git: () => '',
  };
  assert.deepEqual(select(host, 'o/r', ''), {
    prs: [1],
    skipped: ['#2: from a fork', '#3: not open', `#4: a verdict exists at ${SHA.slice(0, 7)}`],
  });
  assert.deepEqual(select(host, 'o/r', '1').prs, [1], 'a named pull request is the only candidate');
});

test("classify reads the pull request, its diff and its manifests, and gives the policy's tier", () => {
  const before = JSON.stringify({ name: 'x', devDependencies: { a: '1.0.0' } });
  const shown: Record<string, string> = {
    'base:package.json': before,
    [`${SHA}:package.json`]: JSON.stringify({ name: 'x', devDependencies: { a: '1.1.0' } }),
  };
  const host: Host = {
    gh: () => ({
      author: { login: 'app/dependabot' },
      headRefName: 'dependabot/npm_and_yarn/npm-1',
      baseRefOid: 'b',
      headRefOid: SHA,
    }),
    git: (...args) => {
      if (args[0] === 'merge-base') return 'base\n';
      if (args[0] === 'diff') return 'package.json\npackage-lock.json\n';
      if (args[0] === 'show') {
        if (!(args[1]! in shown)) throw new Error('no such file');
        return shown[args[1]!]!;
      }
      if (args[0] === 'log' && args[1] === '-1')
        return 'Bump a\n\nupdated-dependencies:\n- dependency-name: a\n  update-type: version-update:semver-minor\n...\n';
      return 'Bump a\0';
    },
  };
  assert.deepEqual(classifyPullRequest(host, '9', '/.github/ @o\n'), {
    tier: 'auto',
    reasons: '[]',
    dependabot: 'true',
    rounds: '0',
    sha: SHA,
    branch: 'dependabot/npm_and_yarn/npm-1',
  });
  shown[`${SHA}:package.json`] = JSON.stringify({
    name: 'x',
    devDependencies: { a: '1.1.0', b: '1.0.0' },
  });
  assert.deepEqual(JSON.parse(classifyPullRequest(host, '9', '').reasons!), [
    '`package.json` changes more than versions',
  ]);
});

test('decide falls back to escalating when the reviewer gave no verdict', () => {
  const env = {
    TIER: 'auto',
    REASONS: '[]',
    DEPENDABOT: 'false',
    ROUNDS: '0',
    SHA,
    REVIEW_MODE: 'shadow',
  };
  assert.equal(
    decideFrom({
      ...env,
      VERDICT: JSON.stringify({
        verdict: 'approve',
        summary: 'No Important findings',
        findings: [],
      }),
    }).action,
    'merge',
  );
  const none = decideFrom({ ...env, VERDICT: '' });
  assert.equal(none.action, 'escalate');
  assert.ok(none.body.includes('The reviewer returned no verdict.'));
  assert.equal(decideFrom({ ...env, VERDICT: 'not json' }).action, 'escalate');
});

test("outputs take GitHub's multi-line form", () => {
  assert.equal(
    outputs({ a: '1', b: 'x\ny' }),
    'a<<__EOF__\n1\n__EOF__\nb<<__EOF__\nx\ny\n__EOF__\n',
  );
});
