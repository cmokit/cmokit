// Lints the code with oxlint, type-aware (ADR-0073), and holds each area to a budget per rule in
// scripts/lint-budget.json that only falls: a new finding fails, and so does a budget left above
// what the code now has, so every fix is locked in. `npm run lint` checks; `npm run lint:update`
// lowers each budget to what was found, and never raises one.

import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** Findings per area, then per rule. */
export type Counts = Record<string, Record<string, number>>;

/** The area a file belongs to, as the coverage floors name them: a package, the cards, or the top folder. */
export function areaOf(path: string): string {
  const [top = '', name = '', inside = ''] = path.split('/');
  if (top === 'packages' && name === 'content' && inside === 'apps') return 'cards';
  if (top === 'packages' && inside) return name;
  return name ? top : 'root';
}

/** oxlint's findings counted per area and rule. A finding with no rule is a file oxlint could not read. */
export function count(
  diagnostics: { code?: string | null; filename: string; message: string }[],
): Counts {
  const counts: Counts = {};
  for (const d of diagnostics) {
    const rule = d.code ?? `unreadable: ${d.message}`;
    const area = (counts[areaOf(d.filename)] ??= {});
    area[rule] = (area[rule] ?? 0) + 1;
  }
  return counts;
}

/** What breaks the budget: more findings than it allows, or fewer than it still allows. */
export function problems(found: Counts, budget: Counts): string[] {
  const out: string[] = [];
  const areas = new Set([...Object.keys(found), ...Object.keys(budget)]);
  for (const area of [...areas].toSorted()) {
    const rules = new Set([...Object.keys(found[area] ?? {}), ...Object.keys(budget[area] ?? {})]);
    for (const rule of [...rules].toSorted()) {
      const now = found[area]?.[rule] ?? 0;
      const allowed = budget[area]?.[rule] ?? 0;
      if (now > allowed)
        out.push(
          `${area}: ${rule} has ${now} findings, over its budget of ${allowed}. Fix the new ones.`,
        );
      if (now < allowed)
        out.push(
          `${area}: ${rule} is down to ${now} from ${allowed}: run \`npm run lint:update\` and commit scripts/lint-budget.json.`,
        );
    }
  }
  return out;
}

/** The budget lowered to what was found: none goes up, and a rule with none left leaves the budget. */
export function lowered(found: Counts, budget: Counts): Counts {
  const out: Counts = {};
  for (const [area, rules] of Object.entries(budget)) {
    for (const [rule, allowed] of Object.entries(rules)) {
      const now = Math.min(allowed, found[area]?.[rule] ?? 0);
      if (now > 0) (out[area] ??= {})[rule] = now;
    }
  }
  return out;
}

/** Sorted by area and rule, so the file's diff shows only what moved. */
export const sorted = (counts: Counts): Counts =>
  Object.fromEntries(
    Object.entries(counts)
      .toSorted(([a], [b]) => a.localeCompare(b))
      .map(([area, rules]) => [
        area,
        Object.fromEntries(Object.entries(rules).toSorted(([a], [b]) => a.localeCompare(b))),
      ]),
  );

/** What a run of oxlint comes to against the budget: the budget to keep, what breaks it, and a total. */
export function judge(
  output: string,
  budget: Counts,
  update: boolean,
): { budget: Counts; problems: string[]; total: number } {
  const found = count(JSON.parse(output).diagnostics);
  const kept = update ? sorted(lowered(found, budget)) : budget;
  const total = Object.values(found).reduce(
    (n, rules) => n + Object.values(rules).reduce((a, b) => a + b, 0),
    0,
  );
  return { budget: kept, problems: problems(found, kept), total };
}

if (import.meta.main) {
  const root = join(import.meta.dirname, '..');
  const update = process.argv.includes('--update');
  const run = spawnSync(
    join(root, 'node_modules', '.bin', 'oxlint'),
    ['--type-aware', '--format', 'json', '.'],
    {
      cwd: root,
      encoding: 'utf8',
      maxBuffer: 256 * 1024 * 1024,
    },
  );
  if (run.status === null || !run.stdout) {
    console.error(`oxlint did not run: ${run.error?.message ?? run.stderr}`);
    process.exit(1);
  }
  const path = join(root, 'scripts', 'lint-budget.json');
  const result = judge(run.stdout, JSON.parse(readFileSync(path, 'utf8')), update);
  if (update) writeFileSync(path, `${JSON.stringify(result.budget, null, 2)}\n`);
  if (result.problems.length) {
    console.error(
      `${result.problems.join('\n')}\n\nRun \`npx oxlint --type-aware\` to see each finding.`,
    );
    process.exit(1);
  }
  console.log(`Lint holds: ${result.total} findings, all within the budget.`);
}
