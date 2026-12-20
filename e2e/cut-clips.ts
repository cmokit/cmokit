// Cuts every passing recorded run into its clips, with ffmpeg (ADR-0057): for each run the whole
// video as `<name>.mp4` and `<name>.gif`, and for each step `<name>-NN-<step>.mp4`, a still of how
// the step leaves the screen as `.png`, and `.vtt`.
//
//     node e2e/cut-clips.ts recording    # reads test-results/clips/, writes into recording/

import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { captions, clipName, type Recording } from './clips.ts';
import { recordingsIn } from './summary.ts';

// An MP4 any browser plays, a GIF small enough for a pull request to show the whole run inline, and
// a still for a page to show each step without anything moving. A phone-sized run keeps its width.
const WIDTH = "scale='min(800,iw)':-2:flags=lanczos";
const MP4 = [
  '-c:v',
  'libx264',
  '-pix_fmt',
  'yuv420p',
  '-movflags',
  '+faststart',
  '-vf',
  'scale=trunc(iw/2)*2:trunc(ih/2)*2',
];
const STILL = ['-frames:v', '1', '-vf', WIDTH];
const GIF = ['-vf', `fps=8,${WIDTH},split[a][b];[a]palettegen[p];[b][p]paletteuse`];

const STILL_BEFORE_END = 0.3;

/** What cutting one run takes: each ffmpeg run's arguments, and each caption file with its text. */
export function cuts(
  recording: Recording,
  target: string,
): { ffmpeg: string[][]; captions: [string, string][] } {
  const { video, name: run } = recording;
  const runs = [
    ['-i', video, ...MP4, join(target, `${run}.mp4`)],
    ['-i', video, ...GIF, join(target, `${run}.gif`)],
  ];
  const tracks: [string, string][] = [];
  for (const clip of recording.clips) {
    const name = join(target, clipName(run, clip));
    const [start, end] = [clip.start.toFixed(3), clip.end.toFixed(3)];
    runs.push(['-ss', start, '-to', end, '-i', video, ...MP4, `${name}.mp4`]);
    // A moment before the step ends, so a step that ends on a tap shows what was tapped, not the
    // next screen arriving.
    const still = Math.max(clip.start, clip.end - STILL_BEFORE_END).toFixed(3);
    runs.push(['-ss', still, '-i', video, ...STILL, `${name}.png`]);
    tracks.push([`${name}.vtt`, captions(clip)]);
  }
  return { ffmpeg: runs, captions: tracks };
}

function ffmpeg(args: string[]): void {
  const run = spawnSync('ffmpeg', ['-loglevel', 'error', '-y', ...args], { stdio: 'inherit' });
  if (run.status !== 0) throw new Error(`ffmpeg ${args.join(' ')} exited ${run.status}`);
}

if (import.meta.main) {
  const target = resolve(process.argv[2] ?? 'recording');
  mkdirSync(target, { recursive: true });
  const recordings = recordingsIn('test-results/clips');
  for (const recording of recordings) {
    const cut = cuts(recording, target);
    cut.ffmpeg.forEach(ffmpeg);
    for (const [file, text] of cut.captions) writeFileSync(file, text);
    console.log(`${recording.name}: the whole run and ${recording.clips.length} clips`);
  }
  if (recordings.length === 0) console.log('No passing recorded runs to cut.');
}
