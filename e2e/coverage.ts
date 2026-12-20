// The card components' coverage, taken in the browser as the recorded flows run (ADR-0057). The cards
// and the account page are built with inline source maps when CMOKIT_COVERAGE is 1, so the coverage
// Chromium reports on their bundles maps back to each component's .tsx. Each page's coverage is added
// as its test ends; the global teardown writes it as lcov for scripts/browser-coverage.ts to hold to a
// floor.

import { CoverageReport, type CoverageReportOptions } from 'monocart-coverage-reports';

/** Whether this run takes coverage: only a build with source maps can be mapped to its components. */
export const covering = () => process.env.CMOKIT_COVERAGE === '1';

/** Where a run's coverage goes, and its lcov. */
export const BROWSER_DIR = 'coverage/browser';
export const BROWSER_LCOV = `${BROWSER_DIR}/lcov.info`;

/**
 * A card or account page source file's path from the repository's root, from the path its bundle's
 * source map gives it, or undefined for anything else the bundle holds, such as React.
 */
export function cardSource(path: string): string | undefined {
  const normal = path.replaceAll('\\', '/');
  if (normal.includes('node_modules/')) return undefined;
  const at = normal.lastIndexOf('apps/');
  if (at === -1 || !/\.tsx?$/.test(normal)) return undefined;
  return `packages/content/${normal.slice(at)}`;
}

const SOURCE_MAP = '//# sourceMappingURL=data:application/json';

export const OPTIONS: CoverageReportOptions = {
  name: 'Card components in the browser flows',
  outputDir: BROWSER_DIR,
  reports: [['lcovonly', { file: 'lcov.info' }], 'console-summary'],
  // Only a bundle with an inline source map can be a card's; the host page and others are left out.
  entryFilter: (entry) => entry.source?.includes(SOURCE_MAP) === true,
  sourceFilter: (path) => cardSource(path) !== undefined,
  sourcePath: (path) => cardSource(path) ?? path,
};

/** Adds coverage, as Playwright's page.coverage reports it, to the run's. */
export async function addCoverage(entries: unknown[]): Promise<void> {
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

/** Playwright's global teardown: writes the run's coverage, then clears what was gathered. */
export default async function writeCoverage(): Promise<void> {
  if (!covering()) return;
  const report = new CoverageReport(OPTIONS);
  await report.generate();
  report.cleanCache();
}
