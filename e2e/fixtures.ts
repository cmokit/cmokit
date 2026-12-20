// The flows' own `test` (ADR-0057): Playwright's, with the card components' coverage taken from every
// page in a covering run (e2e/coverage.ts).

import { test as base } from '@playwright/test';
import { takeCoverage } from './coverage.ts';

export { expect } from '@playwright/test';

export const test = base.extend<{ cardCoverage: undefined }>({
  cardCoverage: [takeCoverage, { auto: true }],
});
