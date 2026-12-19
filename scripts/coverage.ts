// Runs every test with coverage and holds each area of the code to the floor in
// scripts/coverage-floor.json (ADR-0064). Run with `npm test`; CI runs it on every pull request.
//
// It fails when an area's line or branch coverage drops below its floor, when a source file is loaded
// by no test and is not on the floor's list of files that predate the rule, and when coverage has
// risen three points or more past a floor, or a listed file is now tested, so that the floor keeps up.
// A floor sits one point under the whole percent measured, so a run's small swing never fails it. `npm run test:update` raises the floors to today's numbers and drops tested files from the
// list; it never lowers a floor and never adds a file.
//
// `npm test -- <files>` runs just those test files, without coverage.

import { spawnSync } from 'node:child_process';
import { existsSync, globSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { isAbsolute, join, relative, sep } from 'node:path';

/** A part of the code with a floor of its own, and the globs, from the repository root, of its source files. */
export type Area = { name: string; include: string[]; exclude?: string[] };
export type Counts = { found: number; hit: number };
export type FileCoverage = { path: string; lines: Counts; branches: Counts };
export type Percents = { lines: number; branches: number };
/** What a run measured, or the floor it is held to: percents per area, and the source files no test loads. */
export type Measure = { areas: Record<string, Percents>; untested: string[] };

const NOT_SOURCE = ['**/*.d.ts', '**/node_modules/**'];

/** The areas: each package's own code, the cards apart from the rest of content, then the scripts, the
 * hosted Workers and the browser flows' helpers. Card components (.tsx) and the flows themselves
 * (.spec.ts) are covered by the browser flows (ADR-0049, ADR-0057), and the renderer's server, which
 * only runs FFmpeg, by the render test against its own image in CI (ADR-0060), not here. */
export function areas(packages: string[]): Area[] {
  return [
    ...packages.map((name) => ({
      name,
      include: [`packages/${name}/src/**/*.ts`, `packages/${name}/scripts/**/*.ts`],
    })),
    { name: 'cards', include: ['packages/content/apps/**/*.ts'] },
    { name: 'scripts', include: ['scripts/**/*.ts'], exclude: ['scripts/test/**'] },
    { name: 'hosted', include: ['hosted/**/*.ts'] },
    { name: 'e2e', include: ['e2e/**/*.ts'], exclude: ['**/*.spec.ts'] },
  ];
}

/** Whether TypeScript source runs anything once its types are gone. A file of types alone is never
 * loaded, so it needs no test. */
export function hasCode(source: string): boolean {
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
      if (hasCode(readFileSync(join(root, path), 'utf8')))
        found.set(path.split(sep).join('/'), area.name);
    }
  }
  return found;
}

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
      };
      files.push(file);
    } else if (file && key === 'LF') file.lines.found = Number(value);
    else if (file && key === 'LH') file.lines.hit = Number(value);
    else if (file && key === 'BRF') file.branches.found = Number(value);
    else if (file && key === 'BRH') file.branches.hit = Number(value);
  }
  return files;
}

const percent = ({ found, hit }: Counts) => (found === 0 ? 100 : (100 * hit) / found);

/** Each area's coverage over the files the tests loaded, and the source files they did not load. */
export function measure(files: FileCoverage[], source: Map<string, string>): Measure {
  const totals = new Map<string, { lines: Counts; branches: Counts }>();
  for (const area of new Set(source.values()))
    totals.set(area, { lines: { found: 0, hit: 0 }, branches: { found: 0, hit: 0 } });
  const loaded = new Set<string>();
  for (const file of files) {
    const area = source.get(file.path);
    if (!area) continue;
    loaded.add(file.path);
    const total = totals.get(area)!;
    total.lines.found += file.lines.found;
    total.lines.hit += file.lines.hit;
    total.branches.found += file.branches.found;
    total.branches.hit += file.branches.hit;
  }
  const areas: Record<string, Percents> = {};
  for (const [area, total] of [...totals].sort(([a], [b]) => a.localeCompare(b))) {
    areas[area] = { lines: percent(total.lines), branches: percent(total.branches) };
  }
  const untested = [...source.keys()].filter((path) => !loaded.has(path)).sort();
  return { areas, untested };
}

const KINDS = ['lines', 'branches'] as const;

/** The floor a measured percent earns: whole percents, less one point, because the same tests can
 * cover a few branches more or fewer from one run to the next. */
export const floorOf = (now: number) => Math.max(0, Math.floor(now) - 1);

/** Whether a run is far enough past its floor to raise it: three whole points, so that a run within a
 * point of the one that set the floor never asks. */
export const pastFloor = (now: number, least: number) => Math.floor(now) >= least + 3;

/** Every way a run falls short of its floor, or has moved past it, as a sentence that says what to do. */
export function problems(measured: Measure, floor: Measure): string[] {
  const found: string[] = [];
  const update = 'run `npm run test:update` and commit scripts/coverage-floor.json';
  for (const [area, now] of Object.entries(measured.areas)) {
    const least = floor.areas[area];
    if (!least) {
      found.push(`${area} has no floor yet: ${update}.`);
      continue;
    }
    for (const kind of KINDS) {
      const at = now[kind].toFixed(1);
      if (now[kind] < least[kind])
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
    if (!listed.has(path))
      found.push(
        `${path} is loaded by no test. Move its logic into plain functions and test them.`,
      );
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
    const cell = (kind: (typeof KINDS)[number]) =>
      `${now[kind].toFixed(1).padStart(5)}% (floor ${least ? `${least[kind]}%` : 'none'})`;
    return `${area.padEnd(14)} lines ${cell('lines')}   branches ${cell('branches')}`;
  });
  return [
    `coverage by area (${measured.untested.length} source files loaded by no test):`,
    ...rows,
  ].join('\n');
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
  const measured = measure(
    parseLcov(readFileSync(lcov, 'utf8'), root),
    sources(root, areas(packages)),
  );
  const floorPath = join(root, 'scripts/coverage-floor.json');
  let floor: Measure | undefined = existsSync(floorPath)
    ? JSON.parse(readFileSync(floorPath, 'utf8'))
    : undefined;
  if (updating) {
    floor = raised(measured, floor);
    writeFileSync(floorPath, `${JSON.stringify(floor, null, 2)}\n`);
  }
  console.log(`\n${table(measured, floor)}`);
  const found = floor
    ? problems(measured, floor)
    : ['scripts/coverage-floor.json is missing: run `npm run test:update`.'];
  if (found.length > 0) {
    console.error(`\ncoverage (ADR-0064):\n${found.map((line) => `  ${line}`).join('\n')}`);
    process.exit(1);
  }
}
