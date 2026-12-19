// Decides whether a pull request may merge without a person (ADR-0038). A reviewing model can withhold
// approval; it cannot grant eligibility. Eligibility is decided here, deterministically, so nothing a
// pull request says (its title, body, commit messages, or the release notes a reviewer fetches) can
// talk it into one. `.github/workflows/review.yml` runs scripts/review.ts, which calls these, from a
// checkout of main, never from the pull request, so a pull request cannot rewrite the policy that
// judges it.

export const DEPENDABOT = 'dependabot[bot]';

/**
 * Dependabot ecosystems whose updates may merge on approval, and the sizes that may. Everything else
 * goes to a person: `github_actions` rewrites CI itself (and `.github/` is code-owned regardless).
 */
export const AUTO_ECOSYSTEMS: Record<string, string[]> = {
  npm_and_yarn: ['semver-patch', 'semver-minor'],
};

/** The plugin, which a merge releases to every install (ADR-0022). It has no eval gate, so a person reviews it. */
export const PLUGIN = 'plugins/';

/** A fix round is a commit carrying this trailer. Two rounds, then a person. */
export const ROUND_TRAILER = /^Review-Round: (\d+)$/m;
export const MAX_FIX_ROUNDS = 2;

/** The marker a review comment carries, so a head commit is never reviewed twice. */
export const marker = (sha: string) => `<!-- cmokit-review sha=${sha} -->`;
const MARKER_PATTERN = /<!-- cmokit-review sha=([0-9a-f]{40}) -->/g;

export interface Update {
  name: string;
  /** semver-patch, semver-minor or semver-major; undefined when Dependabot gave none. */
  type?: string;
}

export interface Classification {
  tier: 'auto' | 'human';
  reasons: string[];
}

export interface Verdict {
  verdict?: 'approve' | 'changes' | 'escalate';
  summary?: string;
  findings?: { severity?: string; file?: string; line?: number; title?: string; detail?: string }[];
}

export type Action = 'merge' | 'fix' | 'escalate';

/**
 * The path patterns in a CODEOWNERS file. Only the three forms this repository uses are understood:
 * an anchored directory (`/hosted/`), an anchored file (`/REVIEW.md`), and a bare name at any depth
 * (`CLAUDE.md`). Anything else is refused, because a pattern misread here would silently unprotect a path.
 */
export function parseCodeowners(text: string): string[] {
  const patterns: string[] = [];
  for (const raw of text.split('\n')) {
    const line = raw.split('#')[0]!.trim();
    if (!line) continue;
    const pattern = line.split(/\s+/)[0]!;
    if (/[*?[!]/.test(pattern) || (!pattern.startsWith('/') && pattern.includes('/'))) {
      throw new Error(`unsupported CODEOWNERS pattern ${JSON.stringify(pattern)}`);
    }
    patterns.push(pattern);
  }
  return patterns;
}

/** The first pattern that owns a path, or undefined when no one does. */
export function protectingPattern(path: string, patterns: string[]): string | undefined {
  return patterns.find((pattern) => {
    if (pattern.endsWith('/')) return `/${path}`.startsWith(pattern);
    if (pattern.startsWith('/')) return `/${path}` === pattern;
    return path.split('/').at(-1) === pattern;
  });
}

/**
 * The `updated-dependencies` block Dependabot writes into its commit message. A fixed, flat YAML
 * shape, read line by line. A missing update type is kept as undefined: an unknown size is not small.
 */
export function parseDependabotUpdates(message: string): Update[] {
  const updates: Update[] = [];
  let current: Update | undefined;
  let inBlock = false;
  for (const line of message.split('\n')) {
    if (line.trim() === 'updated-dependencies:') {
      inBlock = true;
      continue;
    }
    if (!inBlock) continue;
    if (line.startsWith('- dependency-name:')) {
      if (current) updates.push(current);
      current = {
        name: line
          .slice(line.indexOf(':') + 1)
          .trim()
          .replace(/^['"]|['"]$/g, ''),
      };
    } else if (line.trim().startsWith('update-type:') && current) {
      current.type = line
        .slice(line.indexOf(':') + 1)
        .trim()
        .replace(/^version-update:/, '');
    } else if (!line.startsWith(' ') && !line.startsWith('-')) {
      break;
    }
  }
  if (current) updates.push(current);
  return updates;
}

/** Dependabot names its branches `dependabot/<ecosystem>/...`. */
export function ecosystem(branch: string): string | undefined {
  const parts = branch.split('/');
  return parts.length >= 3 && parts[0] === 'dependabot' ? parts[1] : undefined;
}

const DEPENDENCY_FIELDS = [
  'dependencies',
  'devDependencies',
  'peerDependencies',
  'optionalDependencies',
];

/**
 * A package.json with every dependency's version left out. Two manifests with the same shape differ
 * only in versions; a dependency added or removed, a script, or any other field is a different shape.
 */
export function manifestShape(text: string): string {
  const manifest = JSON.parse(text) as Record<string, unknown>;
  for (const field of DEPENDENCY_FIELDS) {
    const deps = manifest[field];
    if (deps && typeof deps === 'object') manifest[field] = Object.keys(deps).sort();
  }
  return JSON.stringify(manifest);
}

export interface PullRequest {
  author: string;
  branch: string;
  changed: string[];
  protectedPatterns: string[];
  updates: Update[];
  /** Manifests whose shape changed, beyond versions. */
  reshaped: string[];
}

/** The tier, with every reason found, not just the first. */
export function classify(pr: PullRequest): Classification {
  const reasons: string[] = [];
  for (const path of pr.changed) {
    const pattern = protectingPattern(path, pr.protectedPatterns);
    if (pattern) reasons.push(`\`${path}\` is code-owned (\`${pattern}\`)`);
  }
  if (pr.changed.some((path) => path.startsWith(PLUGIN))) {
    reasons.push(`\`${PLUGIN}\` changed: a merge releases the skills to every install`);
  }
  for (const path of pr.reshaped) reasons.push(`\`${path}\` changes more than versions`);

  if (pr.author === DEPENDABOT) {
    const eco = ecosystem(pr.branch);
    const allowed = AUTO_ECOSYSTEMS[eco ?? ''];
    if (!allowed) {
      reasons.push(`Dependabot \`${eco}\` updates always go to a person`);
    } else if (pr.updates.length === 0) {
      reasons.push('Dependabot commit carries no update metadata');
    } else {
      for (const update of pr.updates) {
        if (!allowed.includes(update.type ?? ''))
          reasons.push(
            `\`${update.name}\` is a ${update.type ?? 'non-semver'} update of \`${eco}\``,
          );
      }
    }
  } else if (pr.author.endsWith('[bot]')) {
    reasons.push(`authored by \`${pr.author}\`, which is not Dependabot`);
  }
  return { tier: reasons.length ? 'human' : 'auto', reasons };
}

/** How many fix rounds a pull request has been through, from its commits' trailers. */
export function fixRounds(messages: string[]): number {
  return Math.max(0, ...messages.map((m) => Number(m.match(ROUND_TRAILER)?.[1] ?? 0)));
}

/**
 * What to do with a verdict. An approval that carries an Important finding is no approval. A fix is
 * tried only on a pull request a person wrote with an agent, never Dependabot's, and only twice.
 */
export function decide(
  tier: Classification['tier'],
  verdict: Verdict,
  dependabot: boolean,
  rounds: number,
): Action {
  const important = (verdict.findings ?? []).filter((f) => f.severity === 'important');
  if (verdict.verdict === 'approve' && important.length === 0)
    return tier === 'auto' ? 'merge' : 'escalate';
  if (verdict.verdict === 'escalate' || dependabot || rounds >= MAX_FIX_ROUNDS) return 'escalate';
  return important.length ? 'fix' : 'escalate';
}

const OUTCOMES: Record<Action, string> = {
  merge: 'Approved; auto-merge waits for **All gates**.',
  fix: 'Important findings on an agent-written change: a fix round follows.',
  escalate: '@geoffscott, this one needs you.',
};

const cell = (text: unknown) =>
  String(text ?? '')
    .replaceAll('|', '\\|')
    .replaceAll('\n', ' ');

/** The review comment. Its marker makes a head commit's review final. */
export function render(
  sha: string,
  classification: Classification,
  verdict: Verdict,
  action: Action,
  mode: string,
): string {
  const lines = [
    marker(sha),
    `### Review of \`${sha.slice(0, 7)}\`: ${verdict.verdict}`,
    '',
    String(verdict.summary ?? '').trim(),
  ];
  const findings = verdict.findings ?? [];
  if (findings.length) {
    lines.push('', '| Severity | Where | Finding |', '|---|---|---|');
    for (const f of findings)
      lines.push(
        `| ${cell(f.severity)} | \`${cell(f.file)}:${f.line ?? ''}\` | ${cell(f.title)} |`,
      );
    const detailed = findings.filter((f) => f.detail);
    if (detailed.length) {
      lines.push('', '<details><summary>Detail</summary>', '');
      for (const f of detailed) lines.push(`**${f.title ?? ''}**`, '', String(f.detail).trim(), '');
      lines.push('</details>');
    }
  }
  lines.push(
    '',
    `**Tier:** ${classification.tier}`,
    ...classification.reasons.map((r) => `- ${r}`),
  );
  const outcome =
    mode === 'enforce'
      ? OUTCOMES[action]
      : `Shadow mode, so nothing was done. It would have done this: ${OUTCOMES[action]}`;
  lines.push('', `**Outcome:** ${outcome}`);
  return `${lines.join('\n')}\n`;
}

/**
 * Head commits that already carry a verdict. Only a bot's comment counts: anyone can comment on a
 * public repository, and a forged marker must not skip a review (though skipping one only withholds
 * an approval, so it fails safe either way).
 */
export function reviewedShas(comments: { user?: { type?: string }; body?: string }[]): Set<string> {
  const shas = new Set<string>();
  for (const comment of comments) {
    if (comment.user?.type !== 'Bot') continue;
    for (const match of (comment.body ?? '').matchAll(MARKER_PATTERN)) shas.add(match[1]!);
  }
  return shas;
}
