// Holds what the recorded browser flows cover (ADR-0057) to a floor that only rises, as
// scripts/coverage.ts holds the unit tests' (ADR-0064): the .tsx of the cards and the account page, as
// the flows ran them in Chromium, and the files only the flows run, as their Node processes ran them
// (e2e/coverage.ts). Run after a covering run of the flows:
//
//   npm run flows:coverage                 runs the flows with coverage, then this
//   node scripts/browser-coverage.ts       checks the last covering run
//   node scripts/browser-coverage.ts --update   raises the floor to it

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { BROWSER_LCOV, writeCoverage } from '../e2e/coverage.ts';
import {
  FLOW_RUN,
  measure,
  parseLcov,
  problems,
  raised,
  ranges,
  sources,
  table,
  type Advice,
  type Area,
  type FileCoverage,
  type Measure,
} from './coverage.ts';

/** The areas the flows measure: every card and account page component, but the account page's server
 * renderer, which never runs in a browser and which `npm test` measures; and the files only the flows run. */
export const BROWSER_AREAS: Area[] = [
  {
    name: 'card components',
    include: ['packages/content/apps/**/*.tsx'],
    exclude: ['packages/content/apps/portal/render.tsx'],
  },
  { name: 'flow helpers', include: FLOW_RUN },
];

export const FLOOR_FILE = 'scripts/browser-coverage-floor.json';

const ADVICE: Advice = {
  update: `run \`npm run flows:coverage -- --update\` and commit ${FLOOR_FILE}`,
  untested: 'Show it in a recorded flow.',
};

/** Each measured file's lines no flow ran, the file missing most first, so a run's report shows where a
 * flow would add the most. */
export function unrun(files: FileCoverage[], source: Map<string, string>): string[] {
  return files
    .filter((file) => source.has(file.path))
    .map((file) => ({
      path: file.path,
      lines: [...file.hits]
        .filter(([, count]) => count === 0)
        .map(([line]) => line)
        .toSorted((a, b) => a - b),
    }))
    .filter((file) => file.lines.length > 0)
    .toSorted((a, b) => b.lines.length - a.lines.length || a.path.localeCompare(b.path))
    .map((file) => `${file.path}: ${ranges(file.lines)}`);
}

/** A covering run's report against its floor, the floor raised when updating, and what falls short. */
export function browserVerdict(run: {
  lcov: string;
  root: string;
  source: Map<string, string>;
  floor: Measure | undefined;
  updating: boolean;
}): { floor: Measure | undefined; report: string; found: string[] } {
  const files = parseLcov(run.lcov, run.root);
  const measured = measure(files, run.source);
  const missed = unrun(files, run.source);
  const floor = run.updating ? raised(measured, run.floor) : run.floor;
  return {
    floor,
    report: `${table(measured, floor)}\n\nLines no flow ran:\n${missed.map((line) => `  ${line}`).join('\n') || '  none'}\n\nThe floor this run sets:\n${JSON.stringify(raised(measured, run.floor), null, 2)}`,
    found: floor
      ? problems(measured, floor, ADVICE)
      : [`${FLOOR_FILE} is missing: ${ADVICE.update}.`],
  };
}

if (import.meta.main) {
  // Run from the repository's root, as npm and CI run it.
  const root = process.cwd();
  // A covering run's pages and processes have all finished, so what they gathered is written now.
  await writeCoverage();
  const lcov = join(root, BROWSER_LCOV);
  if (!existsSync(lcov)) {
    console.error(`No coverage at ${BROWSER_LCOV}: run the flows with \`npm run flows:coverage\`.`);
    process.exit(1);
  }
  const floorPath = join(root, FLOOR_FILE);
  const updating = process.argv.includes('--update');
  const { floor, report, found } = browserVerdict({
    lcov: readFileSync(lcov, 'utf8'),
    root,
    source: sources(root, BROWSER_AREAS),
    floor: existsSync(floorPath) ? JSON.parse(readFileSync(floorPath, 'utf8')) : undefined,
    updating,
  });
  if (updating && floor) writeFileSync(floorPath, `${JSON.stringify(floor, null, 2)}\n`);
  console.log(report);
  if (found.length > 0) {
    console.error(`\nbrowser coverage (ADR-0057):\n${found.map((line) => `  ${line}`).join('\n')}`);
    process.exit(1);
  }
}
