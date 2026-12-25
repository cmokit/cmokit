// The recorder's run (ADR-0058): one test per clip asked for, each on a brand of its own loaded from
// the copy the stack was started with, named after the beat it is for so the clip reaches it. With
// no clips asked for, every moment in the catalog plays against the demo brand: the pull request gate,
// whose clips go in the `recordings` artifact like every other flow's.

import { readFileSync } from 'node:fs';
import { test as base } from '../fixtures.ts';
import type { BrandCopy } from '../../packages/content/src/index.ts';
import { seed } from '../flow.ts';
import {
  CATALOG,
  CUT,
  EXAMPLES,
  momentProblem,
  type ClipRequest,
  type MomentName,
} from './catalog.ts';
import { DEMO_EXAMPLE } from './example.ts';
import { film } from './frames.ts';
import { DEMO, MOMENTS, type PlayedName } from './moments.ts';

// The page is filmed at the device's scale (frames.ts); the clips reporter reads when the film began.
const test = base.extend({
  page: async ({ page }, use, info) => {
    const camera = film(page, info.outputPath('frames'));
    info.annotations.push({ type: 'video-start', description: camera.started.toISOString() });
    await use(page);
    await info.attach('video', { path: await camera.stop(), contentType: 'video/mp4' });
  },
});

const copy = process.env.RECORD_COPY
  ? (JSON.parse(readFileSync(process.env.RECORD_COPY, 'utf8')) as BrandCopy)
  : undefined;
const asked = process.env.RECORD_MOMENTS
  ? (JSON.parse(process.env.RECORD_MOMENTS) as ClipRequest[])
  : undefined;
if (asked && !copy)
  throw new Error('RECORD_MOMENTS needs RECORD_COPY: clips are recorded from a copy of the brand.');

/** A clip to play, and for the demo, which of its pieces the moment shows. */
type Request = ClipRequest & { demo?: 'drafted' | 'approved' | 'posted' };

// The demo plays each moment once on each of its pieces the moment shows, named after the piece
// after the first. Stock clips are cut by the run script, not played.
const requests: Request[] = (
  asked ??
  (Object.keys(CATALOG) as MomentName[]).flatMap((moment, i) =>
    (DEMO[moment] ?? [undefined]).map((demo, j) => ({
      beat: i + 1,
      moment,
      file: j === 0 ? `demo-${moment}` : `demo-${moment}-${demo}`,
      ...(demo ? { demo } : {}),
    })),
  )
).filter((r) => !CUT.includes(r.moment.split(' ')[0] as MomentName));

for (const request of requests) {
  // The demo's moments name no piece; the demo's own stands in for it.
  const problem = asked ? momentProblem(request.moment) : undefined;
  test(
    request.file,
    { annotation: { type: 'recording', description: `reel-${request.file}` } },
    async ({ page, request: api }) => {
      const [name, record] = request.moment.split(' ') as [PlayedName, string | undefined];
      if (problem) throw new Error(`Beat ${request.beat}: ${problem}.`);
      // A moment that shows an example shows the beat's, or the demo's, on its brand alone.
      const example = EXAMPLES.includes(name) ? (request.example ?? DEMO_EXAMPLE) : undefined;
      const brand = await seed(api, `reel-${request.file}`, {
        copy: !!copy,
        ...(example ? { example: { piece: record ?? null, example } } : {}),
      });
      const demo = request.demo;
      const id = record ?? (demo ? brand.seeded[demo] : '');
      await MOMENTS[name].play({
        page,
        request: api,
        brand,
        id,
        copy,
        chat: request.chat,
        week: request.week,
        example,
        seconds: request.seconds,
      });
    },
  );
}
