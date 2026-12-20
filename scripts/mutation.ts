// Mutation testing (ADR-0076): Stryker changes the product's logic one small step at a time (a `<`
// becomes `<=`, a condition `true`, a string empty) and runs the tests that cover it. A test that
// still passes on the changed code lets the mutant survive: it runs the line but checks nothing that
// line decides.
//
// With PR_BASE set, as CI sets it on a pull request, it mutates only the lines the change adds or
// edits in the packages' logic files, runs each package's own tests, and fails when the tests kill
// under 80% of those mutants, naming each survivor. `--all <package>` mutates every logic file in one
// package and only reports, as the weekly run does.
//
//   PR_BASE=origin/main node scripts/mutation.ts    the change's lines, held to 80%
//   node scripts/mutation.ts --all content          one whole package, reported

import { execFileSync } from 'node:child_process';
import { globSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { changedLines } from './coverage.ts';

/** The share of a change's mutants its tests must kill. */
export const MUTATION_FLOOR = 80;

/** A mutant as Stryker reports it once tested. */
export type Mutant = {
  fileName: string;
  mutatorName: string;
  replacement?: string;
  location: { start: { line: number } };
  status?: string;
};

/** Runs Stryker on the given mutate patterns with the given test files, and returns every mutant. */
export type Run = (mutate: string[], tests: string[]) => Promise<Mutant[]>;

/** A package's logic file: TypeScript under its `src/`, not a declaration, and not generated. */
export function isLogic(path: string, source: string): boolean {
  return (
    /^packages\/[^/]+\/src\/.+\.ts$/.test(path) &&
    !path.endsWith('.d.ts') &&
    !source.startsWith('// Generated')
  );
}

/** Stryker's mutate patterns for a change: each run of consecutive changed lines in a logic file, as `path:from-to`. */
export function targets(changed: Map<string, number[]>, read: (path: string) => string): string[] {
  const found: string[] = [];
  for (const [path, lines] of changed) {
    if (!isLogic(path, read(path))) continue;
    const runs: [number, number][] = [];
    for (const line of lines.toSorted((a, b) => a - b)) {
      const last = runs.at(-1);
      if (last && last[1] === line - 1) last[1] = line;
      else runs.push([line, line]);
    }
    found.push(...runs.map(([from, to]) => `${path}:${from}-${to}`));
  }
  return found;
}

/** The test files of the packages the patterns mutate. */
export function testsFor(patterns: string[]): string[] {
  const packages = new Set(patterns.map((pattern) => pattern.split('/')[1] ?? ''));
  return [...packages]
    .toSorted((a, b) => a.localeCompare(b))
    .map((name) => `packages/${name}/test/**/*.test.ts`);
}

/** How many mutants the tests killed, of those they could: a timeout counts as killed, and a mutant
 * that doesn't compile or that no test runs counts only if no test runs it. */
export function score(mutants: Mutant[]): { killed: number; counted: number; survivors: Mutant[] } {
  const counted = mutants.filter((m) =>
    ['Killed', 'Timeout', 'Survived', 'NoCoverage'].includes(m.status ?? ''),
  );
  const survivors = counted.filter((m) => m.status === 'Survived' || m.status === 'NoCoverage');
  return { killed: counted.length - survivors.length, counted: counted.length, survivors };
}

/** What a change's mutants come to: a line for the score, one for each survivor, and whether it passes. */
export function verdict(mutants: Mutant[], root: string): { report: string[]; passed: boolean } {
  const { killed, counted, survivors } = score(mutants);
  if (counted === 0) return { report: ['No mutant in the changed lines.'], passed: true };
  const share = (100 * killed) / counted;
  const passed = share >= MUTATION_FLOOR;
  return {
    passed,
    report: [
      `The tests killed ${share.toFixed(1)}% of the mutants (${killed} of ${counted}); a change's floor is ${MUTATION_FLOOR}%.`,
      ...(passed ? [] : ['Make a test fail on each of these:']),
      ...survivors.map(
        (m) =>
          `  ${relative(root, m.fileName)}:${m.location.start.line}: ${m.mutatorName}${m.replacement ? ` to ${m.replacement}` : ''}${m.status === 'NoCoverage' ? ' (no test runs it)' : ''}`,
      ),
    ],
  };
}

/** Stryker itself, run on Node's own test runner through TAP, each test file run as the tests run. */
export const stryker: Run = async (mutate, tests) => {
  const { Stryker } = await import('@stryker-mutator/core');
  return new Stryker({
    mutate,
    testRunner: 'tap',
    tap: {
      testFiles: tests,
      nodeArgs: [
        '--conditions=cmokit-source',
        '--import',
        join(import.meta.dirname, 'tsx.ts'),
        '--test-reporter=tap',
        '-r',
        '{{hookFile}}',
        '{{testFile}}',
      ],
    },
    plugins: ['@stryker-mutator/tap-runner'],
    coverageAnalysis: 'perTest',
    // Node runs the code with its types blanked out, and nothing type-checks a mutant, so Stryker
    // neither silences type checks nor rewrites a tsconfig for the sandbox, which TypeScript 7's
    // compiler has no API to read: the run names no tsconfig.
    disableTypeChecks: false,
    tsconfigFile: '',
    reporters: ['clear-text'],
    timeoutMS: 30_000,
  }).runMutationTest();
};

/** The whole run: what to mutate, from the diff or from one package, then Stryker, then the verdict. */
export async function mutation(options: {
  root: string;
  diff: string | null;
  whole: string | null;
  run: Run;
}): Promise<{ report: string[]; passed: boolean }> {
  const read = (path: string) => readFileSync(`${options.root}/${path}`, 'utf8');
  const mutate = options.whole
    ? globSync(`packages/${options.whole}/src/**/*.ts`, { cwd: options.root })
        .toSorted((a, b) => a.localeCompare(b))
        .filter((path) => isLogic(path, read(path)))
    : targets(changedLines(options.diff ?? ''), read);
  if (mutate.length === 0) return { report: ['No changed logic lines to mutate.'], passed: true };
  const mutants = await options.run(mutate, testsFor(mutate));
  const result = verdict(mutants, options.root);
  // A whole package only reports: the floor holds a change's own lines.
  return options.whole ? { report: result.report, passed: true } : result;
}

if (import.meta.main) {
  const root = process.cwd();
  const at = process.argv.indexOf('--all');
  const whole = at === -1 ? null : (process.argv[at + 1] ?? null);
  const base = process.env.PR_BASE;
  const diff = base
    ? execFileSync('git', ['diff', '-U0', '--no-color', base, '--', 'packages/*/src/*.ts'], {
        cwd: root,
      }).toString()
    : null;
  if (!whole && diff === null) {
    console.error('Set PR_BASE to the base to compare with, or run --all <package>.');
    process.exit(1);
  }
  const { report, passed } = await mutation({ root, diff, whole, run: stryker });
  console.log(`\nmutation (ADR-0076):\n${report.join('\n')}`);
  if (!passed) process.exit(1);
}
