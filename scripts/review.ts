// The reviewer's steps in `.github/workflows/review.yml` (ADR-0038), run from a checkout of main, never
// from the pull request. The decisions are the plain functions in scripts/review-policy.ts; these read
// GitHub and git through a Host and give back the step's outputs.
//
//   node scripts/review.ts select [--pr N]          which pull requests this run reviews
//   node scripts/review.ts classify --pr N --head-dir D --codeowners F
//   node scripts/review.ts decide --body FILE       what to do with the verdict, and the comment

import { execFileSync } from 'node:child_process';
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import {
  classify,
  decide,
  DEPENDABOT,
  fixRounds,
  manifestShape,
  parseCodeowners,
  parseDependabotUpdates,
  render,
  reviewedShas,
  type Action,
  type Classification,
  type Update,
  type Verdict,
} from './review-policy.ts';

/** GitHub's CLI, answering JSON, and git in the pull request's checkout. Each throws when its command fails. */
export interface Host {
  gh(...args: string[]): any;
  git(...args: string[]): string;
}

type Comment = { user?: { type?: string }; body?: string };
const comments = (host: Host, repo: string, pr: number | string): Comment[] =>
  (
    host.gh('api', '--paginate', '--slurp', `repos/${repo}/issues/${pr}/comments`) as Comment[][]
  ).flat();

/** The pull requests this run reviews: the one named, or every open Dependabot one; never a fork's, a closed one, or one with a verdict at its head. */
export function select(host: Host, repo: string, pr: string): { prs: number[]; skipped: string[] } {
  const candidates = pr
    ? [Number(pr)]
    : (
        host.gh(
          'pr',
          'list',
          '--state',
          'open',
          '--author',
          'app/dependabot',
          '--json',
          'number',
        ) as { number: number }[]
      ).map((p) => p.number);
  const prs: number[] = [];
  const skipped: string[] = [];
  for (const number of candidates) {
    const view = host.gh(
      'pr',
      'view',
      String(number),
      '--json',
      'headRefOid,isCrossRepository,state',
    );
    if (view.isCrossRepository || view.state !== 'OPEN') {
      skipped.push(`#${number}: ${view.isCrossRepository ? 'from a fork' : 'not open'}`);
    } else if (reviewedShas(comments(host, repo, number)).has(view.headRefOid)) {
      skipped.push(`#${number}: a verdict exists at ${String(view.headRefOid).slice(0, 7)}`);
    } else {
      prs.push(number);
    }
  }
  return { prs, skipped };
}

const MANIFEST = /^(packages\/[^/]+\/)?package\.json$/;

/** The policy's tier for a pull request, with what the review and its decision need. */
export function classifyPullRequest(
  host: Host,
  pr: string,
  codeowners: string,
): Record<string, string> {
  const view = host.gh('pr', 'view', pr, '--json', 'author,headRefName,baseRefOid,headRefOid');
  // gh names an app `app/<slug>`; the REST API, and this policy, `<slug>[bot]`.
  const login: string = view.author.login;
  const author = login.startsWith('app/') ? `${login.slice(4)}[bot]` : login;
  const head: string = view.headRefOid;
  const base = host.git('merge-base', view.baseRefOid, head).trim();
  const changed = host
    .git('diff', '--name-only', '--no-renames', `${base}...${head}`)
    .split('\n')
    .filter(Boolean);
  const at = (ref: string, path: string) => {
    try {
      return host.git('show', `${ref}:${path}`);
    } catch {
      return undefined;
    }
  };
  const reshaped = changed
    .filter((path) => MANIFEST.test(path))
    .filter((path) => {
      const before = at(base, path);
      const after = at(head, path);
      return !before || !after || manifestShape(before) !== manifestShape(after);
    });
  const updates: Update[] =
    author === DEPENDABOT ? parseDependabotUpdates(host.git('log', '-1', '--format=%B', head)) : [];
  const result = classify({
    author,
    branch: view.headRefName,
    changed,
    protectedPatterns: parseCodeowners(codeowners),
    updates,
    reshaped,
  });
  return {
    tier: result.tier,
    reasons: JSON.stringify(result.reasons),
    dependabot: String(author === DEPENDABOT),
    rounds: String(fixRounds(host.git('log', '--format=%B%x00', `${base}..${head}`).split('\0'))),
    sha: head,
    branch: view.headRefName,
  };
}

/** What to do with the model's verdict, from the step's environment, and the comment that records it. */
export function decideFrom(env: Record<string, string | undefined>): {
  action: Action;
  body: string;
} {
  let verdict: Verdict = {};
  try {
    verdict = JSON.parse(env.VERDICT || '{}');
  } catch {
    /* no verdict */
  }
  if (!verdict.verdict)
    verdict = { verdict: 'escalate', summary: 'The reviewer returned no verdict.' };
  const classification: Classification = {
    tier: env.TIER === 'auto' ? 'auto' : 'human',
    reasons: JSON.parse(env.REASONS || '[]'),
  };
  const action = decide(
    classification.tier,
    verdict,
    env.DEPENDABOT === 'true',
    Number(env.ROUNDS ?? 0),
  );
  return {
    action,
    body: render(env.SHA ?? '', classification, verdict, action, env.REVIEW_MODE ?? 'shadow'),
  };
}

/** The step's outputs, in the form GITHUB_OUTPUT takes. */
export const outputs = (values: Record<string, string>) =>
  Object.entries(values)
    .map(([k, v]) => `${k}<<__EOF__\n${v}\n__EOF__\n`)
    .join('');

if (import.meta.main) {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      pr: { type: 'string', default: '' },
      'head-dir': { type: 'string' },
      codeowners: { type: 'string' },
      body: { type: 'string' },
    },
  });
  const run = (command: string, args: string[], cwd?: string) =>
    execFileSync(command, args, {
      cwd,
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  const host: Host = {
    gh: (...args) => JSON.parse(run('gh', args)),
    git: (...args) => run('git', args, values['head-dir']),
  };
  const write = (values: Record<string, string>) => {
    if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, outputs(values));
    else process.stdout.write(outputs(values));
  };
  if (positionals[0] === 'select') {
    const { prs, skipped } = select(host, process.env.GITHUB_REPOSITORY ?? '', values.pr);
    for (const line of skipped) console.log(`${line}; skipped`);
    write({ prs: JSON.stringify(prs), any: String(prs.length > 0) });
  } else if (positionals[0] === 'classify') {
    write(classifyPullRequest(host, values.pr, readFileSync(values.codeowners!, 'utf8')));
  } else if (positionals[0] === 'decide') {
    const { action, body } = decideFrom(process.env);
    writeFileSync(values.body!, body);
    write({ action });
  } else {
    console.error('Usage: node scripts/review.ts select|classify|decide');
    process.exit(1);
  }
}
