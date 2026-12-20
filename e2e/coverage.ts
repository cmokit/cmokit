// What the recorded flows cover (ADR-0057), in the browser and in Node. The cards, the account page and
// the stand-in host are built with inline source maps when CMOKIT_COVERAGE is 1, so the coverage Chromium
// reports on their bundles maps back to each source file; each page's coverage is added as its test ends.
// The flows' own Node processes (the stack, the runner and its workers) write theirs to NODE_V8_COVERAGE
// as they exit. Once the run is over, scripts/browser-coverage.ts writes both as lcov and holds them to
// their floor.

import { existsSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CoverageReport, type CoverageReportOptions } from 'monocart-coverage-reports';

/** Whether this run takes coverage: only a build with source maps can be mapped to its sources. */
const covering = () => process.env.CMOKIT_COVERAGE === '1';

/** Where a run's coverage goes, and its lcov. */
const BROWSER_DIR = 'coverage/browser';
export const BROWSER_LCOV = `${BROWSER_DIR}/lcov.info`;
/** Where the flows' Node processes write their coverage (NODE_V8_COVERAGE). */
export const NODE_DIR = 'coverage/node';

/**
 * A source file's path from the repository's root, for a card's or the account page's, or one of the
 * flows' own: from the path a bundle's source map or Node's coverage gives it. Undefined for anything
 * else, such as React or the content server, which `npm test` measures.
 */
export function flowSource(path: string): string | undefined {
  const normal = path.replaceAll('\\', '/');
  if (normal.includes('node_modules/') || !/\.tsx?$/.test(normal)) return undefined;
  const flows = normal.match(/(?:^|\/)(e2e\/.+)$/);
  if (flows) return flows[1];
  const at = normal.lastIndexOf('apps/');
  return at === -1 ? undefined : `packages/content/${normal.slice(at)}`;
}

const SOURCE_MAP = '//# sourceMappingURL=data:application/json';

/** Whether a script's coverage can be one of the flows' sources: a bundle with an inline source map,
 * or a file of the repository's own that Node ran, not one of its dependencies. */
export function flowEntry(entry: { url: string; source?: string }): boolean {
  if (entry.url.startsWith('file:'))
    return !entry.url.includes('/node_modules/') && /\.(tsx?|js)$/.test(entry.url);
  return entry.source?.includes(SOURCE_MAP) === true;
}

const OPTIONS: CoverageReportOptions = {
  name: 'What the browser flows cover',
  outputDir: BROWSER_DIR,
  reports: [['lcovonly', { file: 'lcov.info' }], 'console-summary'],
  entryFilter: flowEntry,
  sourceFilter: (path) => flowSource(path) !== undefined,
  sourcePath: (path) => flowSource(path) ?? path,
};

/** Adds coverage, as Playwright's page.coverage reports it, to the run's. */
async function addCoverage(entries: unknown[]): Promise<void> {
  await new CoverageReport(OPTIONS).add(entries);
}

/** The part of Playwright's page.coverage the fixture uses. */
interface Covered {
  startJSCoverage(options: {
    resetOnNavigation: boolean;
    reportAnonymousScripts: boolean;
  }): Promise<void>;
  stopJSCoverage(): Promise<unknown[]>;
}

/**
 * The flows' automatic fixture (e2e/fixtures.ts): in a covering run, takes the coverage of every script
 * the page runs while the test does, the cards in their frames included, and adds it to the run's.
 */
export async function takeCoverage(
  { page }: { page: { coverage: Covered } },
  use: (value: undefined) => Promise<void>,
): Promise<void> {
  if (!covering()) {
    await use(undefined);
    return;
  }
  await page.coverage.startJSCoverage({ resetOnNavigation: false, reportAnonymousScripts: true });
  await use(undefined);
  await addCoverage(await page.coverage.stopJSCoverage());
}

/** A script's coverage as V8 reports it: its address and the ranges each function ran. */
interface ScriptCoverage {
  url: string;
  functions: unknown[];
}

/**
 * The coverage the flows' Node processes wrote to `dir`, of the repository's own scripts, each with its
 * source as Node ran it. Node runs TypeScript with its types blanked out, which keeps every offset, so
 * the source is the file with its types blanked out the same way. A .tsx, compiled as it loads
 * (scripts/tsx.ts), is left out: the flows run no component in Node that the browser doesn't measure.
 */
function nodeEntries(dir: string): { url: string; source: string; functions: unknown[] }[] {
  const scripts = readdirSync(dir)
    .filter((file) => file.endsWith('.json'))
    .flatMap((file) => {
      const written: { result: ScriptCoverage[] } = JSON.parse(
        readFileSync(join(dir, file), 'utf8'),
      );
      return written.result;
    });
  return scripts
    .filter((script) => flowEntry(script) && !script.url.endsWith('.tsx'))
    .map(({ url, functions }) => {
      const text = readFileSync(fileURLToPath(url), 'utf8');
      const source = url.endsWith('.ts') ? stripTypeScriptTypes(text, { mode: 'strip' }) : text;
      return { url, source, functions };
    });
}

/**
 * Writes a finished run's coverage as lcov: the pages' that each test added, and the Node processes'
 * from `nodeDir` when they wrote any. Then clears what was gathered, so the next run starts clean.
 * False when the run gathered nothing, and the last lcov stands.
 */
export async function writeCoverage(nodeDir = NODE_DIR): Promise<boolean> {
  const report = new CoverageReport(OPTIONS);
  const node = existsSync(nodeDir);
  if (!node && !report.hasCache()) return false;
  if (node) await report.add(nodeEntries(nodeDir));
  await report.generate();
  report.cleanCache();
  rmSync(nodeDir, { recursive: true, force: true });
  return true;
}
