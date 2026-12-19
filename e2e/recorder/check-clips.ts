// Fails unless every clip given is 1080 by 1920 and fills its frame (frames.ts), the record
// workflow's gate on the moments it plays on each pull request.
//
//     node e2e/recorder/check-clips.ts recording/reel-*-01-*.mp4

import { spawnSync } from 'node:child_process';
import { fillsFrame } from './frames.ts';

const clips = process.argv.slice(2).filter((clip) => !clip.includes('*'));
if (!clips.length) {
  console.log('::error::No moment was recorded.');
  process.exit(1);
}
let failed = false;
for (const clip of clips) {
  // Some ffprobe builds end the line with a separator of their own, so only the two numbers count.
  const probed = spawnSync(
    'ffprobe',
    [
      '-v',
      'error',
      '-select_streams',
      'v:0',
      '-show_entries',
      'stream=width,height',
      '-of',
      'csv=p=0:s=x',
      clip,
    ],
    { encoding: 'utf8' },
  ).stdout;
  const size = /\d+x\d+/.exec(probed)?.[0];
  if (size !== '1080x1920') {
    console.log(`::error::${clip} is ${size || 'unreadable'}, not 1080x1920.`);
    failed = true;
  } else if (!fillsFrame(clip)) {
    console.log(
      `::error::${clip} does not fill its frame: its corner is Playwright's grey padding.`,
    );
    failed = true;
  }
}
if (!failed) console.log(`${clips.length} moments, each filling 1080 by 1920.`);
process.exit(failed ? 1 : 0);
