// The recorder's own video (ADR-0058). Playwright records a page at its size in CSS pixels, so a
// phone's 360 by 640 screen drawn three times over comes out 360 by 640 in the corner of a grey
// 1080 by 1920 frame. The recorder instead takes the page's screenshots, which are drawn at the
// device's scale, one after another for as long as the page is open, and joins them into a video
// at 30 frames a second, each held until the next was taken.

import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';

const FPS = 30;

/** What the camera reads of a page: a screenshot of it, and whether it has closed. */
type Filmed = Pick<Page, 'isClosed' | 'screenshot'>;

/** Who waits on each filmed page for a screenshot begun after they asked. */
const waiting = new WeakMap<Filmed, { since: number; done: () => void }[]>();

/**
 * Resolves once the camera holds a screenshot begun after this call. The video shows each screenshot
 * until the next, so a clip that starts after this opens on the page as it is now, not on a frame
 * taken while it was still drawing. Resolves at once on a page that isn't filmed.
 */
export function fresh(page: Filmed): Promise<void> {
  const list = waiting.get(page);
  if (!list) return Promise.resolve();
  const since = Date.now();
  return new Promise((done) => list.push({ since, done }));
}

/** Takes the page's screenshots until stopped; stopping joins them into an MP4 and gives its path. */
export function film(page: Filmed, dir: string): { started: Date; stop(): Promise<string> } {
  mkdirSync(dir, { recursive: true });
  const started = new Date();
  const shots: { file: string; at: number }[] = [];
  let running = true;
  let missed: unknown;
  const waiters: { since: number; done: () => void }[] = [];
  waiting.set(page, waiters);
  const taking = (async () => {
    while (running && !page.isClosed()) {
      const before = Date.now();
      // The caret shows, as a person typing would see it. A screenshot asked for as the page starts
      // to navigate can wait out the navigation, so one that takes long is let go and asked again.
      const image = await page
        .screenshot({ type: 'jpeg', quality: 92, caret: 'initial', timeout: 1_000 })
        .catch((error: unknown) => {
          missed = error;
          return undefined;
        });
      if (!image) {
        await new Promise((resolve) => setTimeout(resolve, 50));
        continue;
      }
      const file = join(dir, `${String(shots.length).padStart(5, '0')}.jpg`);
      writeFileSync(file, image);
      shots.push({ file, at: (before + Date.now()) / 2 - started.getTime() });
      for (const waiter of waiters.filter((w) => w.since <= before)) {
        waiters.splice(waiters.indexOf(waiter), 1);
        waiter.done();
      }
    }
  })();
  return {
    started,
    async stop() {
      running = false;
      await taking;
      waiting.delete(page);
      for (const waiter of waiters.splice(0)) waiter.done();
      if (!shots.length)
        throw new Error(
          `No screenshot of the page was taken: ${missed instanceof Error ? missed.message : String(missed)}`,
        );
      // The first screenshot stands in for the moments before it, so the video's time is the page's.
      const lines = shots.map((shot, i) => {
        const until = shots[i + 1]?.at ?? shot.at + 1000 / FPS;
        const from = i === 0 ? 0 : shot.at;
        return `file '${shot.file}'\nduration ${((until - from) / 1000).toFixed(3)}`;
      });
      // The concat demuxer uses the last file's duration only when the file is listed again.
      const list = join(dir, 'frames.txt');
      writeFileSync(list, `${lines.join('\n')}\nfile '${shots.at(-1)!.file}'\n`);
      const video = join(dir, 'video.mp4');
      const made = spawnSync(
        'ffmpeg',
        [
          '-loglevel',
          'error',
          '-y',
          '-f',
          'concat',
          '-safe',
          '0',
          '-i',
          list,
          '-vf',
          `fps=${FPS},format=yuv420p`,
          '-c:v',
          'libx264',
          '-crf',
          '18',
          '-movflags',
          '+faststart',
          video,
        ],
        { stdio: 'inherit' },
      );
      if (made.status !== 0)
        throw new Error(`ffmpeg could not join the screenshots (exit ${made.status}).`);
      return video;
    },
  };
}

/**
 * Whether the clip fills its frame: the bottom right corner of its last frame is not the flat grey
 * Playwright pads a smaller recording with. The gate for every clip the recorder keeps.
 */
export function fillsFrame(clip: string): boolean {
  const corner = spawnSync('ffmpeg', [
    '-loglevel',
    'error',
    '-sseof',
    '-0.2',
    '-i',
    clip,
    '-frames:v',
    '1',
    '-vf',
    'crop=16:16:iw-16:ih-16,scale=1:1',
    '-f',
    'rawvideo',
    '-pix_fmt',
    'rgb24',
    '-',
  ]);
  const [r, g = 0, b = 0] = corner.stdout ?? [];
  if (corner.status !== 0 || r === undefined) return false;
  return !(Math.abs(r - 128) <= 2 && Math.abs(g - 128) <= 2 && Math.abs(b - 128) <= 2);
}
