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
import { appendFileSync, existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { BrandCopy, Piece } from '../../packages/content/src/index.ts';
import { askedMoment, clipFile, clipOf, linkedClip } from '../../packages/content/src/media.ts';
import { momentProblem, type ClipRequest } from './catalog.ts';

const SERVER = process.env.RECORD_SERVER ?? 'https://mcp.cmokit.ai';
const APP = process.env.RECORD_APP ?? 'https://app.cmokit.ai';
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
    if (problem) problems.push(`Beat ${beat.beat}: ${problem}.`);
    else asked.push({ beat: beat.beat, moment, file: clipFile(beat.beat, moment).replace(/\.mp4$/, '') });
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
const env = { ...rest, RECORD_COPY: copyFile, RECORD_MOMENTS: JSON.stringify(asked) };

const played = spawnSync('npx', ['playwright', 'test', '--project=reel', '--reporter=list,./e2e/clips-reporter.ts'], { stdio: 'inherit', env });
const clips = join(work, 'clips');
spawnSync('node', ['e2e/cut-clips.ts', clips], { stdio: 'inherit', env });

let failed = problems.length > 0 || played.status !== 0;
for (const request of asked) {
  // The moment's one step is the recording's first clip.
  const prefix = `reel-${request.file}-01-`;
  const cut = existsSync(clips) ? readdirSync(clips).find((f) => f.startsWith(prefix) && f.endsWith('.mp4')) : undefined;
  const path = cut ? join(clips, cut) : undefined;
  if (!path) {
    summary(`- Beat ${request.beat}, ${request.moment}: not recorded; the run's log says why.`);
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
