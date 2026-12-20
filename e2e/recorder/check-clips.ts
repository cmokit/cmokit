// Fails unless every clip given is 1080 by 1920 and fills its frame (frames.ts), the record
// workflow's gate on the moments it plays on each pull request.
//
//     node e2e/recorder/check-clips.ts recording/reel-*-01-*.mp4

import { spawnSync } from 'node:child_process';
import { fillsFrame } from './frames.ts';

/** How a clip is looked at: its size as ffprobe prints it, and whether it fills its frame. */
export interface Probe {
  size(clip: string): string;
  fills(clip: string): boolean;
}

/** Each clip's problem as the workflow prints it, or the one line that says all of them pass. */
export function clipProblems(given: string[], probe: Probe): { lines: string[]; failed: boolean } {
  // A pattern the shell matched to nothing reaches the script as itself.
  const clips = given.filter((clip) => !clip.includes('*'));
  if (clips.length === 0) return { lines: ['::error::No moment was recorded.'], failed: true };
  const lines: string[] = [];
  for (const clip of clips) {
    // Some ffprobe builds end the line with a separator of their own, so only the two numbers count.
    const size = /\d+x\d+/.exec(probe.size(clip))?.[0];
    if (size !== '1080x1920')
      lines.push(`::error::${clip} is ${size ?? 'unreadable'}, not 1080x1920.`);
    else if (!probe.fills(clip))
      lines.push(
        `::error::${clip} does not fill its frame: its corner is Playwright's grey padding.`,
      );
  }
  return lines.length > 0
    ? { lines, failed: true }
    : { lines: [`${clips.length} moments, each filling 1080 by 1920.`], failed: false };
}

/** ffprobe's view of a clip's first video stream, and the frame check of frames.ts. */
export const ffprobe: Probe = {
  size: (clip) =>
    spawnSync(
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
    ).stdout,
  fills: fillsFrame,
};

if (import.meta.main) {
  const { lines, failed } = clipProblems(process.argv.slice(2), ffprobe);
  console.log(lines.join('\n'));
  process.exit(failed ? 1 : 0);
}
