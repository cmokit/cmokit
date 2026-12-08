// The recorder (ADR-0058), as the record-clips workflow runs it: it reads a copy of the brand from the
// content server, finds every beat of the piece whose screen option asks for a moment, plays each
// moment against the copy on CI's local stack, cuts the clips and gives each one to the server, which
// keeps it and links it from the option. It writes how each beat went to the run's summary, and
// fails when any beat has no clip. Nothing it reads or records is uploaded anywhere else.
//
//     node e2e/recorder/run.ts <piece> [brand]
//
// CLOUDFLARE_API_TOKEN lets it onto the operator path; RECORDER names the run that called it.

import { spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { BrandCopy, Piece } from '../../packages/content/src/index.ts';
import { askedMoment, clipFile, clipOf, linkedClip } from '../../packages/content/src/media.ts';
import { CHATS, CUT, momentProblem, type ClipRequest, type MomentName } from './catalog.ts';
import { fillsFrame } from './frames.ts';

const SERVER = process.env.RECORD_SERVER ?? 'https://mcp.cmokit.ai';
const APP = process.env.RECORD_APP ?? 'https://app.cmokit.ai';
/** How long the stock moment runs, shared among its clips. */
const STOCK_SECONDS = 8;
const [piece, brand] = process.argv.slice(2);
const token = process.env.CLOUDFLARE_API_TOKEN;
const by = process.env.RECORDER ?? 'a local run';
if (!piece || !/^[a-z0-9]{1,40}$/.test(piece)) throw new Error('Name the piece, as its id.');
if (brand !== undefined && brand !== '' && !/^[a-z0-9][a-z0-9-]{0,62}$/.test(brand)) throw new Error(`${brand} is not a brand's slug.`);
if (!token) throw new Error('CLOUDFLARE_API_TOKEN is needed to read the brand and keep its clips.');

const summary = (line: string) => {
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${line}\n`);
  console.log(line);
};
const headers = { authorization: `Bearer ${token}`, 'x-operator': by };

// The copy: the brand's records with its waitlist made up and its connections named only.
const copied = await fetch(`${SERVER}/operator/snapshot`, {
  method: 'POST', headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify(brand ? { brand } : {}),
});
if (!copied.ok) throw new Error(`The server answered ${copied.status} for the copy: ${await copied.text()}`);
const copy = await copied.json() as BrandCopy;

const row = (copy.tables.pieces ?? []).find((r) => r.id === piece);
if (!row) throw new Error(`The brand has no piece ${piece}.`);
const record = JSON.parse(row.record as string) as Piece;

// Every screen option that asks for a moment, and every one that already holds a clip, which is
// recorded again with the brand as it is now.
const asked: ClipRequest[] = [];
const problems: string[] = [];
for (const beat of record.beats) {
  for (const option of beat.options) {
    if (option.source !== 'screen') continue;
    const moment = askedMoment(option.media) ?? (() => {
      const linked = linkedClip(option.media, APP);
      return linked && linked.piece === piece ? clipOf(linked.file)?.moment : undefined;
    })();
    if (!moment) continue;
    const problem = momentProblem(moment);
    const name = moment.split(' ')[0] as MomentName;
    if (problem) problems.push(`Beat ${beat.beat}: ${problem}.`);
    else if (CHATS.includes(name) && !beat.chat) problems.push(`Beat ${beat.beat}: ${name} replays the beat's chat, and the beat keeps none.`);
    else if (CUT.includes(name) && !stockLinks(beat.options).length) problems.push(`Beat ${beat.beat}: ${name} cuts the beat's stock clips, and it has no stock option that links to a video file.`);
    else asked.push({ beat: beat.beat, moment, file: clipFile(beat.beat, moment).replace(/\.mp4$/, ''), ...(CHATS.includes(name) ? { chat: beat.chat } : {}), ...(name === 'plan' ? { week: record.week } : {}) });
  }
}

summary(`### Clips for ${record.brief?.title ?? `piece ${piece}`}`);
for (const problem of problems) summary(`- ${problem}`);
if (!asked.length) {
  summary(problems.length ? '' : '- No beat has a screen option that asks for a moment.');
  process.exit(problems.length ? 1 : 0);
}

const work = mkdtempSync(join(process.env.RUNNER_TEMP ?? tmpdir(), 'recorder-'));
const copyFile = join(work, 'copy.json');
writeFileSync(copyFile, JSON.stringify(copy));
// The token goes no further than this script: the browser and the local stack never see it.
const { CLOUDFLARE_API_TOKEN: _, ...rest } = process.env;
const played = asked.filter((r) => !isCut(r));
const env = { ...rest, RECORD_COPY: copyFile, RECORD_MOMENTS: JSON.stringify(played) };

let failed = problems.length > 0;
const clips = join(work, 'clips');
if (played.length) {
  const run = spawnSync('npx', ['playwright', 'test', '--project=reel', '--reporter=list,./e2e/clips-reporter.ts'], { stdio: 'inherit', env });
  spawnSync('node', ['e2e/cut-clips.ts', clips], { stdio: 'inherit', env });
  if (run.status !== 0) failed = true;
}

const cutClips = new Map<ClipRequest, string>();
for (const request of asked.filter(isCut)) {
  const beat = record.beats.find((b) => b.beat === request.beat)!;
  const made = await cutStock(stockLinks(beat.options), join(work, `stock-${request.beat}`));
  if (typeof made === 'string') cutClips.set(request, made);
  else summary(`- Beat ${request.beat}, ${request.moment}: not cut: ${made.problem}`);
}

for (const request of asked) {
  // A played moment's one step is the recording's first clip.
  const prefix = `reel-${request.file}-01-`;
  const cut = existsSync(clips) ? readdirSync(clips).find((f) => f.startsWith(prefix) && f.endsWith('.mp4')) : undefined;
  const path = isCut(request) ? cutClips.get(request) : cut ? join(clips, cut) : undefined;
  if (!path) {
    if (!isCut(request)) summary(`- Beat ${request.beat}, ${request.moment}: not recorded; the run's log says why.`);
    failed = true;
    continue;
  }
  // A screen that fills only part of the frame never reaches the Reel.
  if (!fillsFrame(path)) {
    summary(`- Beat ${request.beat}, ${request.moment}: not kept: it does not fill the 1080 by 1920 frame.`);
    failed = true;
    continue;
  }
  const query = new URLSearchParams({ piece, beat: String(request.beat), moment: request.moment, ...(brand ? { brand } : {}) });
  const kept = await fetch(`${SERVER}/operator/clip?${query}`, { method: 'POST', headers: { ...headers, 'content-type': 'video/mp4' }, body: readFileSync(path) });
  const answer = await kept.json().catch(() => ({})) as { link?: string; bytes?: number; error?: string };
  if (kept.ok && answer.link) summary(`- Beat ${request.beat}, ${request.moment}: kept, ${Math.round((answer.bytes ?? 0) / 1024)} KB.`);
  else {
    summary(`- Beat ${request.beat}, ${request.moment}: not kept: ${answer.error ?? kept.status}.`);
    failed = true;
  }
}
process.exit(failed ? 1 : 0);

function isCut(request: ClipRequest): boolean {
  return CUT.includes(request.moment.split(' ')[0] as MomentName);
}

/** The video files a beat's stock options link to, in order, leaving out the dropped ones. */
function stockLinks(options: Piece['beats'][number]['options']): string[] {
  return options
    .filter((o) => o.source === 'stock' && o.state !== 'dropped')
    .map((o) => o.media.match(/https:\/\/[^\s]+\.mp4(?:\?[^\s]*)?/)?.[0])
    .filter((link): link is string => Boolean(link));
}

/**
 * The stock moment: the first seconds of each linked video, filled to the Reel's 1080 by 1920 frame
 * and joined in order, as one clip. Gives the clip's path, or what stopped it.
 */
async function cutStock(links: string[], dir: string): Promise<string | { problem: string }> {
  mkdirSync(dir, { recursive: true });
  const each = Math.max(1.5, Math.min(4, STOCK_SECONDS / links.length));
  const parts: string[] = [];
  for (const [i, link] of links.entries()) {
    const host = new URL(link).host;
    const got = await fetch(link, { headers: { 'user-agent': 'Mozilla/5.0 (CMOKit recorder)' } }).catch((error: Error) => error);
    if (got instanceof Error) return { problem: `${host} could not be reached: ${got.message}.` };
    if (!got.ok) return { problem: `${host} refused the download (${got.status}).` };
    const source = join(dir, `source-${i}.mp4`);
    writeFileSync(source, Buffer.from(await got.arrayBuffer()));
    const part = join(dir, `part-${i}.mp4`);
    const trimmed = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', source, '-t', String(each), '-an',
      '-vf', 'scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,fps=30,setsar=1',
      '-c:v', 'libx264', '-crf', '18', '-pix_fmt', 'yuv420p', part], { stdio: 'inherit' });
    if (trimmed.status !== 0) return { problem: `ffmpeg could not read the video from ${host}.` };
    parts.push(part);
  }
  const list = join(dir, 'parts.txt');
  writeFileSync(list, parts.map((p) => `file '${p}'`).join('\n'));
  const clip = join(dir, 'stock.mp4');
  const joined = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', '-movflags', '+faststart', clip], { stdio: 'inherit' });
  return joined.status === 0 ? clip : { problem: 'ffmpeg could not join the parts.' };
}
