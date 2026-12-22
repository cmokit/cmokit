// Which branches the one-time cleanup deletes (ADR-0065), each expectation derived from the branches and
// pull requests given.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { type Branch, cleanUp, type Pull, stale } from '../branch-cleanup.ts';

const branch = (name: string, sha = `${name}-tip`, protectedBranch = false): Branch => ({
  name,
  sha,
  protected: protectedBranch,
});
const pull = (head: string, sha: string, state: 'open' | 'merged' | 'closed'): Pull => ({
  head,
  sha,
  open: state === 'open',
  merged: state === 'merged',
});

test("a merged pull request's branch goes only while its last commit is still the tip", () => {
  const branches = [branch('done'), branch('pushed-after'), branch('closed'), branch('no-pr')];
  const pulls = [
    pull('done', 'done-tip', 'merged'),
    pull('pushed-after', 'an-older-commit', 'merged'),
    pull('closed', 'closed-tip', 'closed'),
  ];
  assert.deepEqual(stale(branches, pulls, 'main'), ['done']);
});

test('a branch with an open pull request stays, even when an earlier one merged or it is named', () => {
  const branches = [branch('again'), branch('named-open')];
  const pulls = [
    pull('again', 'again-tip', 'merged'),
    pull('again', 'again-tip', 'open'),
    pull('named-open', 'named-open-tip', 'open'),
  ];
  assert.deepEqual(stale(branches, pulls, 'main', ['named-open']), []);
});

test('the default branch and protected branches stay, and a named branch with no open pull request goes', () => {
  const branches = [
    branch('main'),
    branch('release', 'release-tip', true),
    branch('probe'),
    branch('zeta'),
    branch('alpha'),
  ];
  const pulls = [
    pull('main', 'main-tip', 'merged'),
    pull('release', 'release-tip', 'merged'),
    pull('zeta', 'zeta-tip', 'merged'),
    pull('alpha', 'alpha-tip', 'merged'),
  ];
  assert.deepEqual(stale(branches, pulls, 'main', ['probe', 'main', 'release']), [
    'alpha',
    'probe',
    'zeta',
  ]);
});

test('the run reads every page, leaves forks out, deletes each stale branch by its escaped name, and says so', async () => {
  const many = Array.from({ length: 100 }, (_, i) => ({
    name: `b${i}`,
    commit: { sha: `s${i}` },
    protected: false,
  }));
  const pages: Record<string, unknown> = {
    '': { default_branch: 'main' },
    '/branches?per_page=100&page=1': many,
    '/branches?per_page=100&page=2': [
      { name: 'fix/one', commit: { sha: 'f1' }, protected: false },
      { name: 'main', commit: { sha: 'm' }, protected: true },
    ],
    '/pulls?state=all&per_page=100&page=1': [
      {
        state: 'closed',
        merged_at: '2026-12-01',
        head: { ref: 'fix/one', sha: 'f1', repo: { full_name: 'o/r' } },
      },
      {
        state: 'closed',
        merged_at: '2026-12-01',
        head: { ref: 'b7', sha: 's7', repo: { full_name: 'someone/fork' } },
      },
      { state: 'closed', merged_at: '2026-12-01', head: { ref: 'b9', sha: 's9', repo: null } },
    ],
  };
  const deleted: string[] = [];
  const said: string[] = [];
  const fetcher = async (url: string, init?: RequestInit) => {
    assert.equal(new Headers(init?.headers).get('authorization'), 'Bearer t');
    const path = url.replace('https://api.github.com/repos/o/r', '');
    if (init?.method === 'DELETE') {
      deleted.push(path);
      return new Response(null, { status: path.endsWith('b2') ? 422 : 204 });
    }
    return Response.json(pages[path]);
  };
  const gone = await cleanUp('o/r', 't', ['b2'], fetcher, (line) => said.push(line));
  assert.deepEqual(gone, ['b2', 'fix/one']);
  assert.deepEqual(deleted, ['/git/refs/heads/b2', '/git/refs/heads/fix%2Fone']);
  assert.deepEqual(said, ['Deleted b2', 'Deleted fix/one', '2 branches deleted.']);
});

test('the run stops on any answer from GitHub it does not expect', async () => {
  await assert.rejects(
    cleanUp(
      'o/r',
      't',
      [],
      async () => new Response(null, { status: 403 }),
      () => {},
    ),
    /GitHub answered 403 to the repository\./,
  );
  const pages: Record<string, unknown> = {
    '': { default_branch: 'main' },
    '/branches?per_page=100&page=1': [{ name: 'x', commit: { sha: 'x1' }, protected: false }],
    '/pulls?state=all&per_page=100&page=1': [],
  };
  const deny = async (url: string, init?: RequestInit) =>
    init?.method === 'DELETE'
      ? new Response(null, { status: 403 })
      : Response.json(pages[url.replace('https://api.github.com/repos/o/r', '')]);
  await assert.rejects(
    cleanUp('o/r', 't', ['x'], deny, () => {}),
    /GitHub answered 403 to deleting x\./,
  );
});
