// Keeps where each top-level `test.step` of a passing, recorded test began and ended, in
// `test-results/clips/<flow>-<screen>.json`, for `cut-clips.ts` (ADR-0057). A failed run keeps
// nothing, so nothing is cut from it. A test with a `recording` annotation is kept under that name
// instead, as the recorder names each clip after the beat it is for (ADR-0058).

import { mkdirSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import type { Reporter, TestCase, TestResult, TestStep } from '@playwright/test/reporter';
import { clipsOf, type Recording } from './clips.ts';

const OUT = 'test-results/clips';

// The page's video begins when the page fixture opens it, which is up to a second or more after
// the test starts while the browser launches.
function pageOpened(steps: TestStep[]): Date | undefined {
  for (const step of steps) {
    if (step.category === 'fixture' && step.title === 'Fixture "page"') return step.startTime;
    const inner = pageOpened(step.steps);
    if (inner) return inner;
  }
  return undefined;
}

// The recorder films the page itself (recorder/frames.ts) and notes when its film began.
function filmed(test: TestCase, result: TestResult): Date | undefined {
  const at = [...(result.annotations ?? []), ...test.annotations].find(
    (a) => a.type === 'video-start',
  )?.description;
  return at ? new Date(at) : undefined;
}

export default class ClipsReporter implements Reporter {
  onTestEnd(test: TestCase, result: TestResult): void {
    const video = result.attachments.find((a) => a.name === 'video')?.path;
    const steps = result.steps.filter((step) => step.category === 'test.step');
    if (result.status !== 'passed' || !video || steps.length === 0) return;

    const screen = test.parent.project()?.name;
    const flow = basename(test.location.file, '.spec.ts');
    const named = test.annotations.find((a) => a.type === 'recording')?.description;
    const recording: Recording = {
      name: named ?? (screen ? `${flow}-${screen}` : flow),
      video,
      // The recorder's film is timed to the page, so its clips start on the step, with no lead-in.
      clips: (() => {
        const film = filmed(test, result);
        return film
          ? clipsOf(film, steps, 0)
          : clipsOf(pageOpened(result.steps) ?? result.startTime, steps);
      })(),
    };
    mkdirSync(OUT, { recursive: true });
    writeFileSync(join(OUT, `${recording.name}.json`), JSON.stringify(recording, null, 2));
  }
}
