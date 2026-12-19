// Cuts every passing recorded run into its clips, with ffmpeg (ADR-0057): for each run the whole
// video as `<name>.mp4` and `<name>.gif`, and for each step `<name>-NN-<step>.mp4`, a still of how
// the step leaves the screen as `.png`, and `.vtt`.
//
//     node e2e/cut-clips.ts recording    # reads test-results/clips/, writes into recording/

import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { captions, clipName, type Recording } from './clips.ts';

const SOURCE = 'test-results/clips';
const target = resolve(process.argv[2] ?? 'recording');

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

function ffmpeg(args: string[]): void {
  const run = spawnSync('ffmpeg', ['-loglevel', 'error', '-y', ...args], { stdio: 'inherit' });
  if (run.status !== 0) throw new Error(`ffmpeg ${args.join(' ')} exited ${run.status}`);
}

mkdirSync(target, { recursive: true });
const files = existsSync(SOURCE) ? readdirSync(SOURCE).filter((f) => f.endsWith('.json')) : [];
for (const file of files) {
  const recording = JSON.parse(readFileSync(join(SOURCE, file), 'utf8')) as Recording;
  ffmpeg(['-i', recording.video, ...MP4, join(target, `${recording.name}.mp4`)]);
  ffmpeg(['-i', recording.video, ...GIF, join(target, `${recording.name}.gif`)]);
  for (const clip of recording.clips) {
    const name = join(target, clipName(recording.name, clip));
    ffmpeg([
      '-ss',
      clip.start.toFixed(3),
      '-to',
      clip.end.toFixed(3),
      '-i',
      recording.video,
      ...MP4,
      `${name}.mp4`,
    ]);
    // A moment before the step ends, so a step that ends on a tap shows what was tapped, not the
    // next screen arriving.
    const still = Math.max(clip.start, clip.end - STILL_BEFORE_END).toFixed(3);
    ffmpeg(['-ss', still, '-i', recording.video, ...STILL, `${name}.png`]);
    writeFileSync(`${name}.vtt`, captions(clip));
  }
  console.log(`${recording.name}: the whole run and ${recording.clips.length} clips`);
}
if (!files.length) console.log('No passing recorded runs to cut.');
