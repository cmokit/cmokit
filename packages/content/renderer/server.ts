// The renderer's server (ADR-0060), run in its container image as `node server.ts`: it takes a job's
// files, one request each, into a folder of the job's own with the font, measures them when asked (each
// file's length, the voice's silences), runs FFmpeg there with the arguments posted, answers the MP4 it
// made, and clears the folder. It is reached only by the content
// server, so it runs the arguments it is given, but it keeps every file inside the job's folder and
// stops FFmpeg after RENDER_MS. Folders left by a job cut short are cleared after an hour.

import { spawn } from 'node:child_process';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, readdir, rm, stat, symlink } from 'node:fs/promises';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';

const JOB = /^[a-z0-9-]{1,80}$/;
const FILE = /^[a-z0-9][a-z0-9._-]{0,60}$/;
/** The longest FFmpeg runs for one job. */
const RENDER_MS = 10 * 60_000;
/** How old a job's folder is before it is cleared as left behind. */
const STALE_MS = 60 * 60_000;

export interface RendererOptions {
  /** Where each job's folder is made. */
  root: string;
  /** The font each job draws its text in. */
  font: string;
  /** The FFmpeg to run. */
  ffmpeg?: string;
  /** The ffprobe to run. */
  ffprobe?: string;
}

/** How quiet, and for how long, the voice is before FFmpeg's silencedetect calls it a silence. */
const SILENCE = 'silencedetect=noise=-35dB:d=0.15';
/**
 * A take's speech's loudness and its noise floor, for joining it to others (ADR-0091): EBU R128
 * loudness, its frames logged only at verbose so its summary is all it says, then astats' noise floor.
 * Its silences are found by SILENCE in a pass of their own, so a recording this pass can't read still
 * has them. framelog takes only info or verbose on the FFmpeg the renderer runs, and FFmpeg reads the
 * filters again for a browser's recording, whose channels it learns only once it decodes it.
 */
const LEVELS =
  'ebur128=framelog=verbose,astats=measure_perchannel=none:measure_overall=Noise_floor';

/** Runs a program in a folder and answers what it wrote, or null when it failed or ran too long. */
function output(
  program: string,
  args: string[],
  cwd: string,
  from: 'stdout' | 'stderr',
): Promise<string | null> {
  return new Promise((resolve) => {
    const child = spawn(program, args, {
      cwd,
      stdio: [
        'ignore',
        from === 'stdout' ? 'pipe' : 'ignore',
        from === 'stderr' ? 'pipe' : 'ignore',
      ],
    });
    let said = '';
    child[from]!.on('data', (chunk: Buffer) => {
      said += chunk.toString();
    });
    const timer = setTimeout(() => child.kill('SIGKILL'), RENDER_MS);
    child.on('error', () => {
      clearTimeout(timer);
      resolve(null);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve(code === 0 ? said : null);
    });
  });
}

/** The last time= FFmpeg reported as it read a file through, in seconds. */
const lastTime = (said: string) => {
  const last = [...said.matchAll(/time=(\d+):(\d+):([\d.]+)/g)].at(-1);
  return last ? Number(last[1]) * 3600 + Number(last[2]) * 60 + Number(last[3]) : null;
};

/** How long a file runs: its container's length, or, where the container does not say (a browser's recording), how long it reads for. */
async function lengthOf(
  options: RendererOptions,
  file: string,
  folder: string,
): Promise<number | null> {
  const said = await output(
    options.ffprobe ?? 'ffprobe',
    ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', file],
    folder,
    'stdout',
  );
  const seconds = Number(said?.trim());
  if (said && Number.isFinite(seconds) && seconds > 0) return seconds;
  const read = await output(
    options.ffmpeg ?? 'ffmpeg',
    ['-hide_banner', '-nostdin', '-i', file, '-f', 'null', '-'],
    folder,
    'stderr',
  );
  const time = read ? lastTime(read) : null;
  return time && time > 0 ? time : null;
}

/**
 * What FFmpeg said of a take as it measured it: silencedetect's lines and the last progress line, the
 * integrated loudness in its summary, and the noise floor; null where it said none.
 */
function measuredOf(
  silent: string[],
  levels: string[],
): {
  silence: string;
  loudness: number | null;
  floor: number | null;
} {
  const last = (pattern: RegExp) => {
    const found = levels.flatMap((line) => [...line.matchAll(pattern)]).at(-1);
    const value = found ? Number(found[1]) : NaN;
    return Number.isFinite(value) ? value : null;
  };
  return {
    silence: silenceOf(silent),
    loudness: last(/\bI:\s+(-?[\d.]+) LUFS/g),
    floor: last(/Noise floor dB:\s+(-?[\d.]+)/g),
  };
}

/** What silencedetect said of a file, and the last progress line, which says how long it read, for the content server to read. */
const silenceOf = (said: string[]) =>
  [
    ...said.filter((line) => line.includes('silence_')),
    ...said.filter((line) => line.includes('time=')).slice(-1),
  ].join('\n');

/** Runs FFmpeg over a file with an audio filter and answers what it said, line by line; none where it failed. */
async function heardOf(options: RendererOptions, file: string, filter: string, folder: string) {
  return (
    (await output(
      options.ffmpeg ?? 'ffmpeg',
      ['-hide_banner', '-nostdin', '-i', file, '-vn', '-af', filter, '-f', 'null', '-'],
      folder,
      'stderr',
    )) ?? ''
  ).split(/[\r\n]+/);
}

const text = (out: ServerResponse, status: number, body: string) => {
  out.writeHead(status, { 'content-type': 'text/plain; charset=utf-8' }).end(body);
};

/** Runs FFmpeg in a folder, answering its last lines of output when it fails, and whether it ran out of time. */
function run(
  ffmpeg: string,
  args: string[],
  cwd: string,
): Promise<{ problem: string; late: boolean } | null> {
  return new Promise((resolve) => {
    const child = spawn(ffmpeg, ['-hide_banner', '-nostdin', '-y', '-loglevel', 'error', ...args], {
      cwd,
      stdio: ['ignore', 'ignore', 'pipe'],
    });
    let errors = '';
    child.stderr.on('data', (chunk: Buffer) => {
      errors = (errors + chunk.toString()).slice(-4000);
    });
    let late = false;
    const timer = setTimeout(() => {
      late = true;
      child.kill('SIGKILL');
    }, RENDER_MS);
    child.on('error', (error) => {
      clearTimeout(timer);
      resolve({ problem: error.message, late });
    });
    child.on('close', (code, signal) => {
      clearTimeout(timer);
      resolve(
        code === 0
          ? null
          : { problem: errors.trim() || `FFmpeg stopped (${signal ?? code}).`, late },
      );
    });
  });
}

async function handle(
  options: RendererOptions,
  request: IncomingMessage,
  out: ServerResponse,
): Promise<void> {
  const parts = (request.url ?? '/')
    .split('?')[0]!
    .split('/')
    .filter(Boolean)
    .map(decodeURIComponent);
  if (request.method === 'GET') return text(out, 200, 'ok');
  const [jobs, id, what, name] = parts;
  if (jobs !== 'jobs' || !id || !JOB.test(id)) return text(out, 404, 'Not found');
  const folder = join(options.root, id);

  if (
    request.method === 'PUT' &&
    what === 'files' &&
    name &&
    FILE.test(name) &&
    name !== 'font.otf'
  ) {
    await mkdir(folder, { recursive: true });
    await pipeline(request, createWriteStream(join(folder, name)));
    return text(out, 200, 'kept');
  }

  if (request.method === 'POST' && what === 'probe' && !name) {
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(chunk as Buffer);
    const { lengths, voice, voices } = JSON.parse(Buffer.concat(chunks).toString() || '{}') as {
      lengths?: unknown;
      voice?: unknown;
      voices?: unknown;
    };
    if (!Array.isArray(lengths) || !lengths.every((n) => typeof n === 'string' && FILE.test(n)))
      return text(out, 400, 'Give the files to measure.');
    if (voice !== null && voice !== undefined && (typeof voice !== 'string' || !FILE.test(voice)))
      return text(out, 400, 'Give the voice as a file.');
    if (
      voices !== undefined &&
      (!Array.isArray(voices) || !voices.every((n) => typeof n === 'string' && FILE.test(n)))
    )
      return text(out, 400, 'Give the takes as files.');
    const takes: string[] = Array.isArray(voices)
      ? voices.filter((n) => typeof n === 'string')
      : [];
    await mkdir(folder, { recursive: true });
    const measured: Record<string, number | null> = {};
    for (const file of new Set([...(lengths as string[]), ...(voice ? [voice] : []), ...takes]))
      measured[file] = await lengthOf(options, file, folder);
    // What silencedetect says of the voice, and the last progress line, which says how long it read, for the content server to read.
    const silence = voice ? silenceOf(await heardOf(options, voice, SILENCE, folder)) : '';
    // Each take a voiceover is joined from: its silences, loudness and noise floor, for the content server to match them.
    const heard: Record<
      string,
      { silence: string; loudness: number | null; floor: number | null }
    > = {};
    for (const take of new Set(takes))
      heard[take] = measuredOf(
        await heardOf(options, take, SILENCE, folder),
        await heardOf(options, take, LEVELS, folder),
      );
    out
      .writeHead(200, { 'content-type': 'application/json' })
      .end(
        JSON.stringify({ lengths: measured, silence, ...(takes.length ? { voices: heard } : {}) }),
      );
    return;
  }

  if (request.method === 'POST' && what === 'render' && !name) {
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(chunk as Buffer);
    const { args } = JSON.parse(Buffer.concat(chunks).toString() || '{}') as { args?: unknown };
    if (!Array.isArray(args) || !args.every((a) => typeof a === 'string'))
      return text(out, 400, 'Give the arguments.');
    await mkdir(folder, { recursive: true });
    try {
      await symlink(options.font, join(folder, 'font.otf')).catch(() => undefined);
      const problem = await run(options.ffmpeg ?? 'ffmpeg', args, folder);
      // Told apart from the renderer itself failing (FFMPEG_FAILED and FFMPEG_TIMED_OUT in src/render.ts).
      if (problem) return text(out, problem.late ? 504 : 422, problem.problem);
      const made = join(folder, 'out.mp4');
      const { size } = await stat(made);
      out.writeHead(200, { 'content-type': 'video/mp4', 'content-length': String(size) });
      await pipeline(createReadStream(made), out);
    } finally {
      await rm(folder, { recursive: true, force: true });
    }
    return;
  }
  return text(out, 404, 'Not found');
}

/** Clears the folders of jobs cut short. */
async function sweep(root: string): Promise<void> {
  for (const entry of await readdir(root).catch(() => [] as string[])) {
    const at = join(root, entry);
    const { mtimeMs } = await stat(at).catch(() => ({ mtimeMs: Date.now() }));
    if (Date.now() - mtimeMs > STALE_MS) await rm(at, { recursive: true, force: true });
  }
}

/** Starts the renderer's server on a port, 0 for any free one. */
export async function startRenderer(port: number, options: RendererOptions): Promise<Server> {
  await mkdir(options.root, { recursive: true });
  const server = createServer((request, out) => {
    handle(options, request, out).catch((error: unknown) => {
      if (!out.headersSent) text(out, 500, error instanceof Error ? error.message : String(error));
      else out.destroy();
    });
  });
  const sweeper = setInterval(() => void sweep(options.root), 10 * 60_000);
  sweeper.unref();
  server.on('close', () => clearInterval(sweeper));
  await new Promise<void>((resolve) => server.listen(port, resolve));
  return server;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const port = Number(process.env.PORT ?? 8080);
  await startRenderer(port, {
    root: process.env.RENDER_JOBS ?? '/tmp/jobs',
    font: process.env.RENDER_FONT ?? '/usr/local/share/renderer/font.otf',
  });
  console.log(`The renderer is listening on ${port}.`);
}
