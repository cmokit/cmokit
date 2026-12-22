// Deletes the branches of merged pull requests left over from before the repository's setting that
// deletes a branch on merge was on (ADR-0065), and the branches a maintainer names. A branch goes only
// when a merged pull request's last commit is still its tip, so nothing pushed after the merge is
// lost, and never while a pull request is open on it. Run once by .github/workflows/branch-cleanup.yml,
// with the run's own GITHUB_TOKEN.

export interface Branch {
  name: string;
  sha: string;
  protected: boolean;
}

export interface Pull {
  /** The branch it came from, in this repository. */
  head: string;
  /** Its last commit. */
  sha: string;
  open: boolean;
  merged: boolean;
}

/** The branches to delete, in name order. */
export function stale(
  branches: Branch[],
  pulls: Pull[],
  defaultBranch: string,
  named: string[] = [],
): string[] {
  return branches
    .filter((branch) => {
      if (branch.name === defaultBranch || branch.protected) return false;
      const its = pulls.filter((pull) => pull.head === branch.name);
      if (its.some((pull) => pull.open)) return false;
      return (
        named.includes(branch.name) || its.some((pull) => pull.merged && pull.sha === branch.sha)
      );
    })
    .map((branch) => branch.name)
    .toSorted();
}

type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

/** Every page of a list from GitHub's REST API, a hundred at a time. */
async function every<T>(get: <R>(path: string) => Promise<R>, path: string): Promise<T[]> {
  const all: T[] = [];
  for (let page = 1; ; page++) {
    const rows = await get<T[]>(
      `${path}${path.includes('?') ? '&' : '?'}per_page=100&page=${page}`,
    );
    all.push(...rows);
    if (rows.length < 100) return all;
  }
}

/** Reads the repository's branches and pull requests, deletes the stale branches, and names each. */
export async function cleanUp(
  repository: string,
  token: string,
  named: string[],
  fetcher: Fetch,
  write: (line: string) => void,
): Promise<string[]> {
  const api = `https://api.github.com/repos/${repository}`;
  const headers = {
    authorization: `Bearer ${token}`,
    accept: 'application/vnd.github+json',
    'x-github-api-version': '2022-11-28',
  };
  const get = async <R>(path: string): Promise<R> => {
    const response = await fetcher(`${api}${path}`, { headers });
    if (!response.ok)
      throw new Error(`GitHub answered ${response.status} to ${path || 'the repository'}.`);
    return response.json();
  };
  const { default_branch: defaultBranch } = await get<{ default_branch: string }>('');
  const branches = (
    await every<{ name: string; commit: { sha: string }; protected: boolean }>(get, '/branches')
  ).map((b) => ({ name: b.name, sha: b.commit.sha, protected: b.protected }));
  const pulls = (
    await every<{
      state: string;
      merged_at: string | null;
      head: { ref: string; sha: string; repo: { full_name: string } | null };
    }>(get, '/pulls?state=all')
  )
    .filter((p) => p.head.repo?.full_name === repository)
    .map((p) => ({
      head: p.head.ref,
      sha: p.head.sha,
      open: p.state === 'open',
      merged: p.merged_at !== null,
    }));
  const gone = stale(branches, pulls, defaultBranch, named);
  for (const name of gone) {
    const response = await fetcher(`${api}/git/refs/heads/${encodeURIComponent(name)}`, {
      method: 'DELETE',
      headers,
    });
    if (!response.ok && response.status !== 422)
      throw new Error(`GitHub answered ${response.status} to deleting ${name}.`);
    write(`Deleted ${name}`);
  }
  write(`${gone.length} branches deleted.`);
  return gone;
}

if (import.meta.main) {
  const { GITHUB_REPOSITORY: repository, GITHUB_TOKEN: token, NAMED = '' } = process.env;
  if (!repository || !token) {
    console.error('Run with GITHUB_REPOSITORY and GITHUB_TOKEN set, in a workflow step.');
    process.exit(1);
  }
  await cleanUp(repository, token, NAMED.split(/\s+/).filter(Boolean), fetch, (line) =>
    console.log(line),
  );
}
