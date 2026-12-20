// Runs every test with coverage and holds each area of the code to the floor in
// scripts/coverage-floor.json (ADR-0064). Run with `npm test`; CI runs it on every pull request.
//
// It fails when an area's line, branch or function coverage drops below its floor, when a source file
// is loaded by no test and is not on the floor's list of files that predate the rule, and when coverage
// has risen three points or more past a floor, or a listed file is now tested, so that the floor keeps
// up. A floor sits one point under the whole percent measured, so a run's small swing never fails it.
// `npm run test:update` raises the floors to today's numbers and drops tested files from the list; it
// never lowers a floor and never adds a file. With PR_BASE set, as CI sets it on a pull request, it
// also fails when under 90% of the lines the change adds or edits in tested source files run in a test.
//
// `npm test -- <files>` runs just those test files, without coverage.

import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, globSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { isAbsolute, join, relative, sep } from 'node:path';

/** A part of the code with a floor of its own, and the globs, from the repository root, of its source files. */
export type Area = { name: string; include: string[]; exclude?: string[] };
export type Counts = { found: number; hit: number };
/** A file's coverage: its totals, and how many times each line it counts ran. */
export type FileCoverage = {
  path: string;
  lines: Counts;
  branches: Counts;
  functions: Counts;
  hits: Map<number, number>;
};
export type Percents = { lines: number; branches: number; functions: number };
/** What a run measured, or the floor it is held to: percents per area, and the source files no test loads. */
export type Measure = { areas: Record<string, Percents>; untested: string[] };

// A Vite config holds the build's settings, and no logic a test could check: the build is its test.
const NOT_SOURCE = ['**/*.d.ts', '**/node_modules/**', '**/vite.config.ts'];

/** The files only the recorded browser flows run (ADR-0057): the stack, the stand-in host, the flows'
 * helpers, and the account page's server entry, which the stack loads built. The flows measure them
 * (scripts/browser-coverage.ts), so `npm test` leaves them out. */
export const FLOW_RUN = [
  'e2e/demo.ts',
  'e2e/flow.ts',
  'e2e/host/host.ts',
  'e2e/recorder/chat.ts',
  'e2e/recorder/copied.ts',
  'e2e/recorder/example.ts',
  'e2e/recorder/moments.ts',
  'e2e/stack.ts',
  'packages/content/apps/portal/server.ts',
];

/** The areas: each package's own code, the cards apart from the rest of content, then the scripts and
 * the browser flows' helpers. Card components (.tsx) and the flows themselves (.spec.ts) are covered by
 * the browser flows (ADR-0049, ADR-0057); the renderer's server, which only runs FFmpeg, by the render
 * test against its own image in CI (ADR-0060); and the hosted Workers' entry points, and the fonts they
 * bundle, which run only in Cloudflare's runtime, by the Worker tests there (ADR-0075), not here. */
export function areas(packages: string[]): Area[] {
  return [
    ...packages.map((name) => ({
      name,
      include: [`packages/${name}/src/**/*.ts`, `packages/${name}/scripts/**/*.ts`],
    })),
    // The account page's server renderer runs on the server, never in a browser, so it is measured here.
    {
      name: 'cards',
      include: ['packages/content/apps/**/*.ts', 'packages/content/apps/portal/render.tsx'],
      exclude: FLOW_RUN,
    },
    { name: 'scripts', include: ['scripts/**/*.ts'], exclude: ['scripts/test/**'] },
    { name: 'e2e', include: ['e2e/**/*.ts'], exclude: ['**/*.spec.ts', ...FLOW_RUN] },
  ];
}

/** Whether TypeScript source runs anything once its types are gone. A file of types alone is never
 * loaded, so it needs no test. A component (.tsx) always renders something, and Node's type stripping
 * reads no JSX, so it counts as code. */
export function hasCode(source: string, path = ''): boolean {
  if (path.endsWith('.tsx')) return true;
  return (
    stripTypeScriptTypes(source)
      .replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '')
      .trim() !== ''
  );
}

/** Every source file that runs anything, by its path from the root with forward slashes, and the area it belongs to. */
export function sources(root: string, list: Area[]): Map<string, string> {
  const found = new Map<string, string>();
  for (const area of list) {
    for (const path of globSync(area.include, {
      cwd: root,
      exclude: [...NOT_SOURCE, ...(area.exclude ?? [])],
    })) {
      if (hasCode(readFileSync(join(root, path), 'utf8'), path))
        found.set(path.split(sep).join('/'), area.name);
    }
  }
  return found;
}

/** The lcov keys of each file's totals, and the count each one sets. */
const TOTALS: Partial<Record<string, [Kind, keyof Counts]>> = {
  LF: ['lines', 'found'],
  LH: ['lines', 'hit'],
  BRF: ['branches', 'found'],
  BRH: ['branches', 'hit'],
  FNF: ['functions', 'found'],
  FNH: ['functions', 'hit'],
};

/** The files in an lcov report, with paths from the root. */
export function parseLcov(text: string, root: string): FileCoverage[] {
  const files: FileCoverage[] = [];
  let file: FileCoverage | undefined;
  for (const line of text.split('\n')) {
    const [key, value = ''] = line.trim().split(/:(.*)/s);
    if (key === 'SF') {
      const path = isAbsolute(value) ? relative(root, value) : value;
      file = {
        path: path.split(sep).join('/'),
        lines: { found: 0, hit: 0 },
        branches: { found: 0, hit: 0 },
        functions: { found: 0, hit: 0 },
        hits: new Map(),
      };
      files.push(file);
    } else if (file && key === 'DA') {
      const [at = '', count = ''] = value.split(',');
      file.hits.set(Number(at), Number(count));
    } else if (file && key !== undefined) {
      const total = TOTALS[key];
      if (total) file[total[0]][total[1]] = Number(value);
    }
  }
  return files;
}

const KINDS = ['lines', 'branches', 'functions'] as const;
type Kind = (typeof KINDS)[number];

const percent = ({ found, hit }: Counts) => (found === 0 ? 100 : (100 * hit) / found);

/** Each area's coverage over the files the tests loaded, and the source files they did not load. */
export function measure(files: FileCoverage[], source: Map<string, string>): Measure {
  const totals = new Map<string, Record<Kind, Counts>>();
  for (const area of new Set(source.values()))
    totals.set(area, {
      lines: { found: 0, hit: 0 },
      branches: { found: 0, hit: 0 },
      functions: { found: 0, hit: 0 },
    });
  const loaded = new Set<string>();
  for (const file of files) {
    const area = source.get(file.path);
    if (!area) continue;
    loaded.add(file.path);
    const total = totals.get(area)!;
    for (const kind of KINDS) {
      total[kind].found += file[kind].found;
      total[kind].hit += file[kind].hit;
    }
  }
  const areas: Record<string, Percents> = {};
  for (const [area, total] of [...totals].sort(([a], [b]) => a.localeCompare(b))) {
    areas[area] = {
      lines: percent(total.lines),
      branches: percent(total.branches),
      functions: percent(total.functions),
    };
  }
  const untested = [...source.keys()].filter((path) => !loaded.has(path)).sort();
  return { areas, untested };
}

/** The floor a measured percent earns: whole percents, less one point, because the same tests can
 * cover a few branches more or fewer from one run to the next. */
export const floorOf = (now: number) => Math.max(0, Math.floor(now) - 1);

/** Whether a run is far enough past its floor to raise it: three whole points, so that a run within a
 * point of the one that set the floor never asks. */
export const pastFloor = (now: number, least: number) => Math.floor(now) >= least + 3;

/** What a run's problems tell a contributor to do: how to raise the floor, and what to do for a file no test loads. */
export type Advice = { update: string; untested: string };
const UNIT_ADVICE: Advice = {
  update: 'run `npm run test:update` and commit scripts/coverage-floor.json',
  untested: 'Move its logic into plain functions and test them.',
};

/** Every way a run falls short of its floor, or has moved past it, as a sentence that says what to do. */
export function problems(measured: Measure, floor: Measure, advice = UNIT_ADVICE): string[] {
  const found: string[] = [];
  const { update } = advice;
  for (const [area, now] of Object.entries(measured.areas)) {
    const least = floor.areas[area];
    if (!least) {
      found.push(`${area} has no floor yet: ${update}.`);
      continue;
    }
    for (const kind of KINDS) {
      const at = now[kind].toFixed(1);
      if (least[kind] === undefined) found.push(`${area} has no ${kind} floor yet: ${update}.`);
      else if (now[kind] < least[kind])
        found.push(
          `${area}: ${kind} are at ${at}%, below the floor of ${least[kind]}%. Add tests.`,
        );
      else if (pastFloor(now[kind], least[kind]))
        found.push(`${area}: ${kind} are at ${at}%, past the floor of ${least[kind]}%: ${update}.`);
    }
  }
  for (const area of Object.keys(floor.areas)) {
    if (!measured.areas[area]) found.push(`${area} has a floor but no code: ${update}.`);
  }
  const listed = new Set(floor.untested);
  for (const path of measured.untested) {
    if (!listed.has(path)) found.push(`${path} is loaded by no test. ${advice.untested}`);
  }
  const untested = new Set(measured.untested);
  for (const path of floor.untested) {
    if (!untested.has(path)) found.push(`${path} is now tested or gone: ${update}.`);
  }
  return found;
}

/** The floor raised to what was measured: no floor goes down, and the list of untested files only shrinks.
 * With no floor yet, it starts from what was measured. */
export function raised(measured: Measure, floor?: Measure): Measure {
  const areas: Record<string, Percents> = {};
  for (const [area, now] of Object.entries(measured.areas)) {
    const least = floor?.areas[area];
    areas[area] = {
      lines: Math.max(least?.lines ?? 0, floorOf(now.lines)),
      branches: Math.max(least?.branches ?? 0, floorOf(now.branches)),
      functions: Math.max(least?.functions ?? 0, floorOf(now.functions)),
    };
  }
  const untested = floor
    ? floor.untested.filter((path) => measured.untested.includes(path))
    : measured.untested;
  return { areas, untested: [...untested].sort() };
}

/** One line per area: where it is and where its floor is. */
export function table(measured: Measure, floor?: Measure): string {
  const rows = Object.entries(measured.areas).map(([area, now]) => {
    const least = floor?.areas[area];
    const cell = (kind: Kind) =>
      `${now[kind].toFixed(1).padStart(5)}% (floor ${least?.[kind] === undefined ? 'none' : `${least[kind]}%`})`;
    return `${area.padEnd(14)} lines ${cell('lines')}   branches ${cell('branches')}   functions ${cell('functions')}`;
  });
  return [
    `coverage by area (${measured.untested.length} source files loaded by no test):`,
    ...rows,
  ].join('\n');
}

/** The share of a change's lines that must run in a test. */
export const CHANGED_FLOOR = 90;

/** Each file a unified diff with no context (`git diff -U0`) adds or edits lines in, with those lines' numbers. */
export function changedLines(diff: string): Map<string, number[]> {
  const changed = new Map<string, number[]>();
  let lines: number[] | undefined;
  for (const line of diff.split('\n')) {
    if (line.startsWith('+++ ')) {
      const path = line.slice(4);
      lines = path.startsWith('b/') ? [] : undefined;
      if (lines) changed.set(path.slice(2), lines);
      continue;
    }
    const hunk = /^@@ -\S+ \+(\d+)(?:,(\d+))? @@/.exec(line);
    if (!lines || !hunk) continue;
    const [, start = '0', count = '1'] = hunk;
    for (let n = 0; n < Number(count); n++) lines.push(Number(start) + n);
  }
  return changed;
}

/** What a change's lines came to: the ones a test could run, the ones that ran, and, by file, the ones that did not. */
export type ChangedCoverage = { counted: number; covered: number; missed: Map<string, number[]> };

/** How much of a change ran in a test: of its lines in source files the tests loaded, those coverage counts. */
export function changedCoverage(
  files: FileCoverage[],
  changed: Map<string, number[]>,
  source: Map<string, string>,
): ChangedCoverage {
  const result: ChangedCoverage = { counted: 0, covered: 0, missed: new Map() };
  for (const file of files) {
    const lines = changed.get(file.path);
    if (!lines || !source.has(file.path)) continue;
    for (const line of lines) {
      const ran = file.hits.get(line);
      if (ran === undefined) continue;
      result.counted++;
      if (ran > 0) result.covered++;
      else result.missed.set(file.path, [...(result.missed.get(file.path) ?? []), line]);
    }
  }
  return result;
}

/** Line numbers as ranges, such as 3-5, 9. */
export const ranges = (lines: number[]) =>
  lines
    .reduce<[number, number][]>((runs, line) => {
      const last = runs.at(-1);
      if (last && last[1] === line - 1) last[1] = line;
      else runs.push([line, line]);
      return runs;
    }, [])
    .map(([from, to]) => (from === to ? `${from}` : `${from}-${to}`))
    .join(', ');

/** The problem with a change's coverage, if under the floor: what share ran, and the lines that did not. */
export function changedProblems(change: ChangedCoverage): string[] {
  if (change.counted === 0) return [];
  const share = (100 * change.covered) / change.counted;
  if (share >= CHANGED_FLOOR) return [];
  return [
    `this change's lines are ${share.toFixed(1)}% covered (${change.covered} of ${change.counted}), under ${CHANGED_FLOOR}%. Add tests that run:`,
    ...[...change.missed].map(([path, lines]) => `  ${path}: ${ranges(lines)}`),
  ];
}

/** What a run comes to: the floor to keep (raised when updating), the table, and every problem,
 * the change's own lines included when a diff is given. */
export function verdict(run: {
  covered: FileCoverage[];
  source: Map<string, string>;
  floor: Measure | undefined;
  diff: string;
  updating: boolean;
}): { floor: Measure | undefined; report: string; found: string[] } {
  const measured = measure(run.covered, run.source);
  const floor = run.updating ? raised(measured, run.floor) : run.floor;
  return {
    floor,
    report: table(measured, floor),
    found: [
      ...(floor
        ? problems(measured, floor)
        : ['scripts/coverage-floor.json is missing: run `npm run test:update`.']),
      ...changedProblems(changedCoverage(run.covered, changedLines(run.diff), run.source)),
    ],
  };
}

if (import.meta.main) {
  const root = join(import.meta.dirname, '..');
  const args = process.argv.slice(2);
  const updating = args.includes('--update');
  const files = args.filter((arg) => arg !== '--update');
  const node = ['--conditions=cmokit-source', '--import', './scripts/tsx.ts', '--test'];
  const run = (extra: string[]) =>
    spawnSync(process.execPath, [...node, ...extra], { cwd: root, stdio: 'inherit' }).status ?? 1;

  if (files.length > 0) process.exit(run(files));

  mkdirSync(join(root, 'coverage'), { recursive: true });
  const lcov = join(root, 'coverage/lcov.info');
  const status = run([
    '--experimental-test-coverage',
    '--test-reporter=spec',
    '--test-reporter-destination=stdout',
    '--test-reporter=lcov',
    `--test-reporter-destination=${lcov}`,
    'packages/*/test/*.test.ts',
    'scripts/test/*.test.ts',
  ]);
  if (status !== 0) process.exit(status);

  const packages = readdirSync(join(root, 'packages'), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);
  const floorPath = join(root, 'scripts/coverage-floor.json');
  const base = process.env.PR_BASE;
  const { floor, report, found } = verdict({
    covered: parseLcov(readFileSync(lcov, 'utf8'), root),
    source: sources(root, areas(packages)),
    floor: existsSync(floorPath) ? JSON.parse(readFileSync(floorPath, 'utf8')) : undefined,
    diff: base
      ? execFileSync('git', ['diff', '-U0', '--no-color', base, '--', '*.ts'], {
          cwd: root,
        }).toString()
      : '',
    updating,
  });
  if (updating && floor) writeFileSync(floorPath, `${JSON.stringify(floor, null, 2)}\n`);
  console.log(`\n${report}`);
  if (found.length > 0) {
    console.error(`\ncoverage (ADR-0064):\n${found.map((line) => `  ${line}`).join('\n')}`);
    process.exit(1);
  }
}
