import { defineConfig, devices } from '@playwright/test';

// The recorded flows (ADR-0057; ADR-0049's confirmation): each card in a stand-in host and the
// account page, in a real browser, against the content server on a local stack that `e2e/stack.ts`
// starts with a demo brand per flow and stand-ins for every outside service.
//
// Every run records video. In CI the recordings are published, so the run there is paced for a
// person to follow (E2E_PACE, in milliseconds per screen); locally it is not.
const PHONE = { width: 390, height: 844 };
const LAPTOP = { width: 1280, height: 800 };
const REEL = { width: 360, height: 640 };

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
    // A stand-in microphone, allowed, so a flow records a voiceover as a phone would.
    permissions: ['microphone'],
    launchOptions: {
      args: [
        '--use-fake-device-for-media-stream',
        '--use-fake-ui-for-media-stream',
        // A covering run (e2e/coverage.ts) keeps each card's sandboxed frame in its page's process,
        // where the page's coverage reaches it.
        ...(process.env.CMOKIT_COVERAGE === '1'
          ? ['--disable-features=IsolateSandboxedIframes']
          : []),
      ],
    },
  },
  // Mobile first: the person is a creator on a phone. Pull requests record the phone; main records both.
  // The recorder's moments run only in their own project, `reel` (ADR-0058): a phone's screen drawn at
  // three times its size, filmed at the 1080 by 1920 of a Reel by the recorder itself, since
  // Playwright's own video keeps a page's size in CSS pixels (e2e/recorder/frames.ts).
  projects: [
    {
      name: 'mobile',
      testIgnore: 'recorder/**',
      use: { ...devices['Pixel 7'], viewport: PHONE, video: { mode: 'on', size: PHONE } },
    },
    {
      name: 'desktop',
      testIgnore: 'recorder/**',
      use: { ...devices['Desktop Chrome'], viewport: LAPTOP, video: { mode: 'on', size: LAPTOP } },
    },
    {
      name: 'reel',
      testMatch: 'recorder/*.spec.ts',
      use: {
        ...devices['Pixel 7'],
        viewport: REEL,
        deviceScaleFactor: 3,
        trace: 'off',
        video: 'off',
      },
    },
  ],
  webServer: {
    command: 'node --conditions=cmokit-source --import ./scripts/tsx.ts e2e/stack.ts',
    url: 'http://localhost:4310/health',
    reuseExistingServer: !process.env.CI,
    // A covering run lets the stack exit, so Node writes its coverage (e2e/coverage.ts).
    ...(process.env.CMOKIT_COVERAGE === '1'
      ? { gracefulShutdown: { signal: 'SIGTERM' as const, timeout: 5000 } }
      : {}),
    stdout: 'pipe',
  },
});
