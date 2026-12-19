import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  classify,
  decide,
  DEPENDABOT,
  ecosystem,
  fixRounds,
  manifestShape,
  marker,
  parseCodeowners,
  parseDependabotUpdates,
  protectingPattern,
  render,
  reviewedShas,
  type PullRequest,
} from '../review-policy.ts';

const PATTERNS = ['/.github/', '/REVIEW.md', 'CLAUDE.md', '/hosted/'];
const pr = (over: Partial<PullRequest>): PullRequest => ({
  author: 'geoffscott',
  branch: 'a-change',
  changed: ['packages/cli/src/index.ts'],
  protectedPatterns: PATTERNS,
  updates: [],
  reshaped: [],
  ...over,
});
const SHA = 'a'.repeat(40);

test('the three CODEOWNERS forms are read, and any other is refused', () => {
  assert.deepEqual(
    parseCodeowners('# note\n/.github/   @owner\n\n/REVIEW.md @owner # why\nCLAUDE.md @owner\n'),
    ['/.github/', '/REVIEW.md', 'CLAUDE.md'],
  );
  for (const bad of ['*.ts @o', 'docs/x.md @o', '/a/[b]/ @o', '!x @o'])
    assert.throws(() => parseCodeowners(bad), /unsupported CODEOWNERS pattern/, bad);
});

test("this repository's own CODEOWNERS is one the policy can read", () => {
  const patterns = parseCodeowners(
    readFileSync(join(import.meta.dirname, '..', '..', '.github', 'CODEOWNERS'), 'utf8'),
  );
  assert.ok(
    patterns.includes('/.github/') &&
      patterns.includes('/scripts/') &&
      patterns.includes('/REVIEW.md'),
  );
});

test('a pattern owns what it names, and nothing that only shares a prefix', () => {
  assert.equal(protectingPattern('.github/workflows/ci.yml', PATTERNS), '/.github/');
  assert.equal(protectingPattern('REVIEW.md', PATTERNS), '/REVIEW.md');
  assert.equal(protectingPattern('docs/REVIEW.md', PATTERNS), undefined);
  assert.equal(protectingPattern('packages/edge/CLAUDE.md', PATTERNS), 'CLAUDE.md');
  assert.equal(protectingPattern('hosted-notes.md', PATTERNS), undefined);
  assert.equal(protectingPattern('packages/cli/src/index.ts', PATTERNS), undefined);
});

test("Dependabot's update block is read, and an update with no type keeps none", () => {
  const message = [
    'Bump the npm group with 2 updates',
    '',
    '---',
    'updated-dependencies:',
    '- dependency-name: astro',
    '  dependency-version: 7.5.0',
    '  dependency-type: direct:development',
    '  update-type: version-update:semver-minor',
    "- dependency-name: '@types/node'",
    '  dependency-type: direct:development',
    '...',
    '',
    'Signed-off-by: dependabot[bot]',
  ].join('\n');
  assert.deepEqual(parseDependabotUpdates(message), [
    { name: 'astro', type: 'semver-minor' },
    { name: '@types/node' },
  ]);
  assert.deepEqual(parseDependabotUpdates("A person's commit."), []);
});

test('a Dependabot branch names its ecosystem', () => {
  assert.equal(ecosystem('dependabot/npm_and_yarn/npm-1a2b'), 'npm_and_yarn');
  assert.equal(ecosystem('dependabot/github_actions'), undefined);
  assert.equal(ecosystem('a-change'), undefined);
});

test('a manifest whose versions alone change keeps its shape; anything else reshapes it', () => {
  const before = JSON.stringify({
    name: 'x',
    scripts: { test: 'node t' },
    dependencies: { a: '1.0.0', b: '2.0.0' },
  });
  assert.equal(
    manifestShape(before),
    manifestShape(
      JSON.stringify({
        name: 'x',
        scripts: { test: 'node t' },
        dependencies: { b: '2.1.0', a: '1.0.1' },
      }),
    ),
  );
  for (const after of [
    {
      name: 'x',
      scripts: { test: 'node t' },
      dependencies: { a: '1.0.0', b: '2.0.0', c: '1.0.0' },
    },
    { name: 'x', scripts: { test: 'node t --skip' }, dependencies: { a: '1.0.0', b: '2.0.0' } },
  ])
    assert.notEqual(manifestShape(before), manifestShape(JSON.stringify(after)));
});

test("a person's change to unowned code is auto; every reason to send it to a person is listed", () => {
  assert.deepEqual(classify(pr({})), { tier: 'auto', reasons: [] });
  const result = classify(
    pr({
      changed: [
        '.github/workflows/ci.yml',
        'plugins/cmokit/skills/content/SKILL.md',
        'package.json',
      ],
      reshaped: ['package.json'],
    }),
  );
  assert.equal(result.tier, 'human');
  assert.deepEqual(result.reasons, [
    '`.github/workflows/ci.yml` is code-owned (`/.github/`)',
    '`plugins/` changed: a merge releases the skills to every install',
    '`package.json` changes more than versions',
  ]);
});

test("Dependabot's npm patches and minors may be auto; a major, a missing type, Actions or another bot go to a person", () => {
  const npm = {
    author: DEPENDABOT,
    branch: 'dependabot/npm_and_yarn/npm-1',
    changed: ['package-lock.json'],
  };
  assert.equal(
    classify(
      pr({
        ...npm,
        updates: [
          { name: 'a', type: 'semver-patch' },
          { name: 'b', type: 'semver-minor' },
        ],
      }),
    ).tier,
    'auto',
  );
  assert.deepEqual(
    classify(pr({ ...npm, updates: [{ name: 'a', type: 'semver-major' }, { name: 'b' }] })).reasons,
    [
      '`a` is a semver-major update of `npm_and_yarn`',
      '`b` is a non-semver update of `npm_and_yarn`',
    ],
  );
  assert.deepEqual(classify(pr({ ...npm, updates: [] })).reasons, [
    'Dependabot commit carries no update metadata',
  ]);
  assert.deepEqual(
    classify(
      pr({
        author: DEPENDABOT,
        branch: 'dependabot/github_actions/x',
        changed: ['README.md'],
        updates: [{ name: 'a', type: 'semver-patch' }],
      }),
    ).reasons,
    ['Dependabot `github_actions` updates always go to a person'],
  );
  assert.deepEqual(classify(pr({ author: 'renovate[bot]' })).reasons, [
    'authored by `renovate[bot]`, which is not Dependabot',
  ]);
});

test('fix rounds are counted from the highest trailer', () => {
  assert.equal(
    fixRounds(['A change', 'Fix\n\nReview-Round: 1', 'Fix again\n\nReview-Round: 2\n']),
    2,
  );
  assert.equal(fixRounds(['A change', '']), 0);
});

test('only a clean approval of an auto pull request merges; Important findings get a fix, then a person', () => {
  const important = { findings: [{ severity: 'important', file: 'a.ts', title: 'Wrong' }] };
  assert.equal(
    decide('auto', { verdict: 'approve', findings: [{ severity: 'nit' }] }, false, 0),
    'merge',
  );
  assert.equal(decide('human', { verdict: 'approve' }, false, 0), 'escalate');
  assert.equal(
    decide('auto', { verdict: 'approve', ...important }, false, 0),
    'fix',
    'an approval with an Important finding is none',
  );
  assert.equal(decide('auto', { verdict: 'changes', ...important }, false, 1), 'fix');
  assert.equal(
    decide('auto', { verdict: 'changes', ...important }, false, 2),
    'escalate',
    'two rounds, then a person',
  );
  assert.equal(
    decide('auto', { verdict: 'changes', ...important }, true, 0),
    'escalate',
    "never a fix on Dependabot's",
  );
  assert.equal(decide('auto', { verdict: 'escalate' }, false, 0), 'escalate');
  assert.equal(
    decide('auto', { verdict: 'changes' }, false, 0),
    'escalate',
    'changes with nothing Important to fix',
  );
});

test('the comment carries the marker, the findings, the tier, and in shadow mode what it would have done', () => {
  const body = render(
    SHA,
    { tier: 'human', reasons: ['`x` is code-owned (`/x/`)'] },
    {
      verdict: 'changes',
      summary: '1 Important',
      findings: [{ severity: 'important', file: 'a.ts', line: 3, title: 'A | B', detail: 'Why.' }],
    },
    'fix',
    'shadow',
  );
  assert.ok(body.startsWith(`${marker(SHA)}\n### Review of \`aaaaaaa\`: changes\n`));
  assert.ok(body.includes('| important | `a.ts:3` | A \\| B |'));
  assert.ok(body.includes('**Tier:** human\n- `x` is code-owned (`/x/`)'));
  assert.ok(
    body.includes('Shadow mode, so nothing was done. It would have done this: Important findings'),
  );
  assert.ok(
    render(SHA, { tier: 'auto', reasons: [] }, { verdict: 'approve' }, 'merge', 'enforce').includes(
      '**Outcome:** Approved; auto-merge',
    ),
  );
});

test("a verdict counts only from a bot's comment", () => {
  const shas = reviewedShas([
    { user: { type: 'Bot' }, body: `${marker(SHA)}\nReview` },
    { user: { type: 'User' }, body: marker('b'.repeat(40)) },
  ]);
  assert.deepEqual([...shas], [SHA]);
});
