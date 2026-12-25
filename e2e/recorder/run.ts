// The recorder (ADR-0058), as the record-clips workflow runs it: it reads a copy of the brand from the
// content server, finds every beat of the piece whose screen option asks for a moment, plays each
// moment against the copy on CI's local stack, cuts the clips and gives each one to the server, which
// keeps it and links it from the option. It writes how each beat went to the run's summary, and
// fails when any beat has no clip. Nothing it reads or records is uploaded anywhere else.
//
//     node e2e/recorder/run.ts <piece> [brand]
//
// OPERATOR_TOKEN lets it onto the operator path; RECORDER names the run that called it.

import { spawnSync } from 'node:child_process';
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { BrandCopy, Piece } from '../../packages/content/src/index.ts';
import { askedMoment, clipFile, clipOf, linkedClip } from '../../packages/content/src/media.ts';
import {
  CHATS,
  CUT,
  EXAMPLES,
  momentProblem,
  type ClipRequest,
  type MomentName,
} from './catalog.ts';
import { fillsFrame } from './frames.ts';

/** How long the stock moment runs, shared among its clips. */
const STOCK_SECONDS = 8;

type Beat = Piece['beats'][number];

/** What the recorder is asked: the piece and brand, the servers, and who runs it with what token. */
export interface Ask {
  piece: string;
  brand: string | undefined;
  token: string;
  by: string;
  server: string;
  app: string;
  /** The only beats to record, when the run names some; every beat that asks for a clip otherwise. */
  beats?: number[];
}

/** What the recorder does outside itself, so a test can stand in for it. */
export interface Outside {
  fetch: typeof fetch;
  /** Runs a command with its output shown, and gives its exit status. */
  run: (command: string, args: string[], env?: NodeJS.ProcessEnv) => number | null;
  /** Whether a clip fills the Reel's 1080 by 1920 frame (frames.ts). */
  fills: (clip: string) => boolean;
  /** Writes a line of the run's summary. */
  say: (line: string) => void;
  /** A folder of the run's own to work in. */
  work: string;
  env: NodeJS.ProcessEnv;
}

/** What is wrong with the arguments the recorder was run with, or undefined when nothing is. */
export function askProblem(
  piece: string | undefined,
  brand: string | undefined,
  token: string | undefined,
): string | undefined {
  if (!piece || !/^[a-z0-9]{1,40}$/.test(piece)) return 'Name the piece, as its id.';
  if (brand !== undefined && brand !== '' && !/^[a-z0-9][a-z0-9-]{0,62}$/.test(brand))
    return `${brand} is not a brand's slug.`;
  if (!token) return 'OPERATOR_TOKEN is needed to read the brand and keep its clips.';
  return undefined;
}

/**
 * The beats a run names, such as "1" or "1, 3": undefined when it names none, so every beat is recorded,
 * or what is wrong with them.
 */
export function beatsFrom(text: string | undefined): number[] | undefined | { problem: string } {
  const parts = (text ?? '').split(/[\s,]+/).filter(Boolean);
  if (parts.length === 0) return undefined;
  const beats = parts.map(Number);
  if (beats.some((b, i) => !/^[0-9]+$/.test(parts[i] ?? '') || b < 1 || b > 999))
    return { problem: `${text?.trim()} is not a list of beat numbers, such as 1 or 1, 3.` };
  return [...new Set(beats)].toSorted((a, b) => a - b);
}

/** What the recorder is asked, from its arguments and environment, or what is wrong with them. */
export function askFrom(argv: string[], env: NodeJS.ProcessEnv): Ask | string {
  const [piece = '', brand] = argv;
  const token = env.OPERATOR_TOKEN ?? '';
  const beats = beatsFrom(env.RECORD_BEATS);
  if (beats && 'problem' in beats) return beats.problem;
  return (
    askProblem(piece, brand, token) ?? {
      piece,
      brand,
      token,
      by: env.RECORDER ?? 'a local run',
      server: env.RECORD_SERVER ?? 'https://mcp.cmokit.ai',
      app: env.RECORD_APP ?? 'https://app.cmokit.ai',
      ...(beats ? { beats } : {}),
    }
  );
}

/**
 * The clips asked for and the problems met, narrowed to the beats a run names, with a line for each named
 * beat that asks for no clip; all of them when it names none. A beat left out keeps its clip as it is.
 */
export function chosen(
  requests: { asked: ClipRequest[]; problems: string[] },
  beats: number[] | undefined,
): { asked: ClipRequest[]; problems: string[] } {
  if (!beats) return requests;
  const named = (line: string) => beats.some((b) => line.startsWith(`Beat ${b}:`));
  const asked = requests.asked.filter((r) => beats.includes(r.beat));
  const problems = requests.problems.filter(named);
  for (const beat of beats) {
    if (!asked.some((r) => r.beat === beat) && !problems.some((p) => p.startsWith(`Beat ${beat}:`)))
      problems.push(
        `Beat ${beat}: it has no screen option that asks for a moment or holds a clip of this piece.`,
      );
  }
  return { asked, problems };
}

const nameOf = (moment: string) => moment.split(' ')[0] as MomentName;

/** Whether a moment is cut from the beat's stock clips rather than played in a browser. */
export const isCut = (request: ClipRequest): boolean => CUT.includes(nameOf(request.moment));

/** The video files a beat's stock options link to, in order, leaving out the dropped ones. */
export function stockLinks(options: Beat['options']): string[] {
  return options
    .filter((o) => o.source === 'stock' && o.state !== 'dropped')
    .map((o) => o.media.match(/https:\/\/[^\s]+\.mp4(?:\?[^\s]*)?/)?.[0])
    .filter((link): link is string => Boolean(link));
}

/** What a beat that asks for a moment lacks to play it, or undefined when it has all it needs. */
function lacks(beat: Beat, moment: string): string | undefined {
  const problem = momentProblem(moment);
  const name = nameOf(moment);
  if (problem) return problem;
  if (CHATS.includes(name) && !beat.chat)
    return `${name} replays the beat's chat, and the beat keeps none`;
  if (CUT.includes(name) && stockLinks(beat.options).length === 0)
    return `${name} cuts the beat's stock clips, and it has no stock option that links to a video file`;
  if (EXAMPLES.includes(name) && !beat.example)
    return `${name} shows the beat's example, and the beat keeps none`;
  return undefined;
}

/**
 * Every screen option of the piece that asks for a moment, and every one that already holds a clip of
 * this piece, which is recorded again with the brand as it is now; and what keeps any from playing. A
 * dropped option is the beat's no longer, so it isn't.
 */
export function clipRequests(
  record: Piece,
  piece: string,
  app: string,
): { asked: ClipRequest[]; problems: string[] } {
  const asked: ClipRequest[] = [];
  const problems: string[] = [];
  for (const beat of record.beats) {
    for (const option of beat.options) {
      if (option.source !== 'screen' || option.state === 'dropped') continue;
      const linked = linkedClip(option.media, app);
      const moment =
        askedMoment(option.media) ??
        (linked?.piece === piece ? clipOf(linked.file)?.moment : undefined);
      if (!moment) continue;
      const problem = lacks(beat, moment);
      if (problem) {
        problems.push(`Beat ${beat.beat}: ${problem}.`);
        continue;
      }
      const name = nameOf(moment);
      asked.push({
        beat: beat.beat,
        moment,
        file: clipFile(beat.beat, moment).replace(/\.mp4$/, ''),
        ...(CHATS.includes(name) ? { chat: beat.chat } : {}),
        ...(name === 'plan' ? { week: record.week } : {}),
        ...(EXAMPLES.includes(name) ? { example: beat.example } : {}),
        ...(beat.seconds ? { seconds: beat.seconds.to - beat.seconds.from } : {}),
      });
    }
  }
  return { asked, problems };
}

/** Records the piece's moments and gives each clip to the server; true when every beat got its clip. */
export async function recordPiece(ask: Ask, outside: Outside): Promise<boolean> {
  const { fetch, say, work } = outside;
  const headers = { authorization: `Bearer ${ask.token}`, 'x-operator': ask.by };

  // The copy: the brand's records with its waitlist made up and its connections named only.
  const copied = await fetch(`${ask.server}/operator/snapshot`, {
    method: 'POST',
    headers: { ...headers, 'content-type': 'application/json' },
    body: JSON.stringify(ask.brand ? { brand: ask.brand } : {}),
  });
  if (!copied.ok)
    throw new Error(`The server answered ${copied.status} for the copy: ${await copied.text()}`);
  const copy = (await copied.json()) as BrandCopy;
  const row = (copy.tables.pieces ?? []).find((r) => r.id === ask.piece);
  if (!row) throw new Error(`The brand has no piece ${ask.piece}.`);
  const record = JSON.parse(row.record as string) as Piece;

  const { asked, problems } = chosen(clipRequests(record, ask.piece, ask.app), ask.beats);
  // The run's summary is public, so it names the piece by its id, never by its title.
  say(`### Clips for piece ${ask.piece}`);
  if (ask.beats)
    say(
      `- Only beat${ask.beats.length > 1 ? 's' : ''} ${ask.beats.join(', ')}; every other beat keeps its clip.`,
    );
  for (const problem of problems) say(`- ${problem}`);
  if (asked.length === 0) {
    say(problems.length > 0 ? '' : '- No beat has a screen option that asks for a moment.');
    return problems.length === 0;
  }

  const copyFile = join(work, 'copy.json');
  writeFileSync(copyFile, JSON.stringify(copy));
  // The clips the piece's beats link to, so its cards play them on the stack as they do in production.
  const mediaFile = join(work, 'media.json');
  const media = await downloaded(record, ask, headers, outside);
  writeFileSync(mediaFile, JSON.stringify(media));
  // The token goes no further than this script: the browser and the local stack never see it.
  const { OPERATOR_TOKEN: _, ...rest } = outside.env;
  const played = asked.filter((r) => !isCut(r));
  const env = {
    ...rest,
    RECORD_COPY: copyFile,
    RECORD_MEDIA: mediaFile,
    RECORD_MOMENTS: JSON.stringify(played),
  };

  let failed = problems.length > 0;
  const clips = join(work, 'clips');
  if (played.length > 0) {
    const status = outside.run(
      'npx',
      ['playwright', 'test', '--project=reel', '--reporter=list,./e2e/clips-reporter.ts'],
      env,
    );
    outside.run('node', ['e2e/cut-clips.ts', clips], env);
    if (status !== 0) failed = true;
  }

  const cutClips = new Map<ClipRequest, string>();
  for (const request of asked.filter(isCut)) {
    const links = record.beats
      .filter((b) => b.beat === request.beat)
      .flatMap((b) => stockLinks(b.options));
    const made = await cutStock(links, join(work, `stock-${request.beat}`), outside);
    if (typeof made === 'string') cutClips.set(request, made);
    else say(`- Beat ${request.beat}, ${request.moment}: not cut: ${made.problem}`);
  }

  for (const request of asked) {
    // A played moment's one step is the recording's first clip.
    const prefix = `reel-${request.file}-01-`;
    const cut = existsSync(clips)
      ? readdirSync(clips).find((f) => f.startsWith(prefix) && f.endsWith('.mp4'))
      : undefined;
    const path = isCut(request) ? cutClips.get(request) : cut ? join(clips, cut) : undefined;
    if (!path) {
      if (!isCut(request))
        say(`- Beat ${request.beat}, ${request.moment}: not recorded; the run's log says why.`);
      failed = true;
      continue;
    }
    // A screen that fills only part of the frame never reaches the Reel.
    if (!outside.fills(path)) {
      say(
        `- Beat ${request.beat}, ${request.moment}: not kept: it does not fill the 1080 by 1920 frame.`,
      );
      failed = true;
      continue;
    }
    const query = new URLSearchParams({
      piece: ask.piece,
      beat: String(request.beat),
      moment: request.moment,
      ...(ask.brand ? { brand: ask.brand } : {}),
    });
    const kept = await fetch(`${ask.server}/operator/clip?${query}`, {
      method: 'POST',
      headers: { ...headers, 'content-type': 'video/mp4' },
      body: readFileSync(path),
    });
    const answer = (await kept.json().catch(() => ({}))) as {
      link?: string;
      bytes?: number;
      error?: string;
    };
    if (kept.ok && answer.link)
      say(
        `- Beat ${request.beat}, ${request.moment}: kept, ${Math.round((answer.bytes ?? 0) / 1024)} KB.`,
      );
    else {
      say(`- Beat ${request.beat}, ${request.moment}: not kept: ${answer.error ?? kept.status}.`);
      failed = true;
    }
  }
  return !failed;
}

/**
 * Downloads each clip, upload and render the piece's beats link to that aren't dropped, into the work
 * folder, and gives each link with its file. One that can't be read is left out, and its card shows it
 * as the stack does any clip it doesn't have.
 */
async function downloaded(
  record: Piece,
  ask: Ask,
  headers: Record<string, string>,
  outside: Outside,
): Promise<Record<string, string>> {
  const dir = join(outside.work, 'media');
  mkdirSync(dir, { recursive: true });
  const files: Record<string, string> = {};
  const links = new Set(
    record.beats
      .flatMap((b) => b.options.filter((o) => o.state !== 'dropped').map((o) => o.media))
      .filter((m) => m.startsWith(`${ask.app}/media/`)),
  );
  for (const [i, link] of [...links].entries()) {
    const [, , owner = '', ...path] = new URL(link).pathname.split('/');
    const query = new URLSearchParams({ path: path.join('/'), brand: owner });
    const got = await outside.fetch(`${ask.server}/operator/media?${query}`, {
      method: 'POST',
      headers,
    });
    if (!got.ok) {
      console.log(`Not downloaded, ${got.status}: ${path.join('/')}`);
      continue;
    }
    const file = join(dir, `${i}-${path.at(-1)}`);
    writeFileSync(file, Buffer.from(await got.arrayBuffer()));
    files[link] = file;
  }
  return files;
}

/**
 * The stock moment: the first seconds of each linked video, filled to the Reel's 1080 by 1920 frame
 * and joined in order, as one clip. Gives the clip's path, or what stopped it.
 */
async function cutStock(
  links: string[],
  dir: string,
  outside: Outside,
): Promise<string | { problem: string }> {
  mkdirSync(dir, { recursive: true });
  const each = Math.max(1.5, Math.min(4, STOCK_SECONDS / links.length));
  const parts: string[] = [];
  for (const [i, link] of links.entries()) {
    const host = new URL(link).host;
    const got = await outside
      .fetch(link, { headers: { 'user-agent': 'Mozilla/5.0 (CMOKit recorder)' } })
      .catch((error: unknown) => (error instanceof Error ? error : new Error(String(error))));
    if (got instanceof Error) return { problem: `${host} could not be reached: ${got.message}.` };
    if (!got.ok) return { problem: `${host} refused the download (${got.status}).` };
    const source = join(dir, `source-${i}.mp4`);
    writeFileSync(source, Buffer.from(await got.arrayBuffer()));
    const part = join(dir, `part-${i}.mp4`);
    const trimmed = outside.run('ffmpeg', [
      '-y',
      '-loglevel',
      'error',
      '-i',
      source,
      '-t',
      String(each),
      '-an',
      '-vf',
      'scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,fps=30,setsar=1',
      '-c:v',
      'libx264',
      '-crf',
      '18',
      '-pix_fmt',
      'yuv420p',
      part,
    ]);
    if (trimmed !== 0) return { problem: `ffmpeg could not read the video from ${host}.` };
    parts.push(part);
  }
  const list = join(dir, 'parts.txt');
  writeFileSync(list, parts.map((p) => `file '${p}'`).join('\n'));
  const clip = join(dir, 'stock.mp4');
  const joined = outside.run('ffmpeg', [
    '-y',
    '-loglevel',
    'error',
    '-f',
    'concat',
    '-safe',
    '0',
    '-i',
    list,
    '-c',
    'copy',
    '-movflags',
    '+faststart',
    clip,
  ]);
  return joined === 0 ? clip : { problem: 'ffmpeg could not join the parts.' };
}

/** This machine: the network, commands with their output shown, the frame check, and the step summary. */
export function here(env: NodeJS.ProcessEnv): Outside {
  return {
    fetch: (input, init) => fetch(input, init),
    run: (command, args, withEnv) =>
      spawnSync(command, args, { stdio: 'inherit', ...(withEnv ? { env: withEnv } : {}) }).status,
    fills: fillsFrame,
    say: (line) => {
      if (env.GITHUB_STEP_SUMMARY) appendFileSync(env.GITHUB_STEP_SUMMARY, `${line}\n`);
      console.log(line);
    },
    work: mkdtempSync(join(env.RUNNER_TEMP ?? tmpdir(), 'recorder-')),
    env,
  };
}

if (import.meta.main) {
  const ask = askFrom(process.argv.slice(2), process.env);
  if (typeof ask === 'string') throw new Error(ask);
  process.exit(Number(!(await recordPiece(ask, here(process.env)))));
}
