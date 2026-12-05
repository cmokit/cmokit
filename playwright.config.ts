import { defineConfig, devices } from '@playwright/test';

// The recorded flows (ADR-0057; ADR-0049's confirmation): each card in a stand-in host and the
// account page, in a real browser, against the content server on a local stack that `e2e/stack.ts`
// starts with a demo brand per flow and stand-ins for every outside service.
//
// Every run records video. In CI the recordings are published, so the run there is paced for a
// person to follow (E2E_PACE, in milliseconds per screen); locally it is not.
const PHONE = { width: 390, height: 844 };
const LAPTOP = { width: 1280, height: 800 };

export default defineConfig({
  testDir: 'e2e',
  testMatch: '*.spec.ts',
  outputDir: 'test-results',
  forbidOnly: !!process.env.CI,
  retries: 0,
  timeout: 120_000,
  // The clips reporter keeps each step's span in a passing run's video, for cutting it into clips.
  reporter: process.env.CI
    ? [['list'], ['html', { open: 'never' }], ['./e2e/clips-reporter.ts']]
    : [['list'], ['./e2e/clips-reporter.ts']],
  use: {
    locale: 'en-US',
    timezoneId: 'America/New_York',
    trace: 'retain-on-failure',
  },
  // Mobile first: the person is a creator on a phone. Pull requests record the phone; main records both.
  projects: [
    { name: 'mobile', use: { ...devices['Pixel 7'], viewport: PHONE, video: { mode: 'on', size: PHONE } } },
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: LAPTOP, video: { mode: 'on', size: LAPTOP } } },
  ],
  webServer: {
    command: 'node --conditions=cmokit-source --import ./scripts/tsx.ts e2e/stack.ts',
    url: 'http://localhost:4310/health',
    reuseExistingServer: !process.env.CI,
    stdout: 'pipe',
  },
});
