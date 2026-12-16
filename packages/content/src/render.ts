// Rendering a Reel on the server (ADR-0060). From an approved Reel's beats, CMOKit makes one 1080 by
// 1920 MP4 for each hook: each beat's clip, as uploaded or recorded, cut to the beat's length and
// filled to the frame, with its on-screen text over it, or a text card where the beat is one; the
// beats joined in order; the voiceover under them, or silence; no music, which is added when posting.
// Beat 1 shows the hook's text, so the versions differ only in the hook. The arguments are FFmpeg's,
// worked out here, so a test runs them on the FFmpeg it has; a renderer runs them on files sent to it.

import type { Piece } from './customer.ts';
import { chosen } from './make.ts';
import { keyOfLink } from './media.ts';

export const WIDTH = 1080;
export const HEIGHT = 1920;
export const FPS = 30;
/** How long a beat lasts when the brief gives no seconds for it or the Reel. */
export const BEAT_SECONDS = 3;
/** The longest a beat lasts, and the longest Reel rendered. */
const MOST_BEAT = 60;
const MOST_REEL = 180;
/** The font the renderer gives each job, under this name in its folder. */
export const FONT = 'font.otf';
/** The video a job makes, in its folder. */
export const OUTPUT = 'out.mp4';
/** The letters on a line of on-screen text before it wraps. */
const LINE = 22;

/** A file a renderer is sent: its name in the job's folder, and its bytes, opened only as it is sent. */
export interface RenderFile {
  name: string;
  open(): Promise<ReadableStream<Uint8Array>>;
}

/** Runs FFmpeg with the arguments on the files sent, in a folder of their own with the font, and answers the MP4 it made. */
export interface Renderer {
  render(job: { id: string; files: RenderFile[]; args: string[] }): Promise<ReadableStream<Uint8Array>>;
}

/** One beat as the arguments take it: its clip's file, or none for a text card; how long it lasts; and its text's lines, each a file. */
export interface BeatSpec {
  clip: string | null;
  seconds: number;
  lines: string[];
}

/** A job worked out from a piece, for one hook: the files to send from the media store, the text files, and the arguments. */
export interface RenderJob {
  hook: number;
  /** The clips and the voiceover, by their name in the job's folder, their key in the media store, and the beat each is, or null for the voiceover. */
  inputs: { name: string; key: string; beat: number | null }[];
  /** Each line of on-screen text, as a file, so no text is ever written into the arguments. */
  texts: { name: string; text: string }[];
  args: string[];
  seconds: number;
}

/** Text as lines of at most LINE letters, breaking between words where it can. */
export function wrap(text: string, most = LINE): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split(/\r?\n/)) {
    let line = '';
    for (let word of paragraph.split(/\s+/).filter(Boolean)) {
      while (word.length > most) {
        if (line) { lines.push(line); line = ''; }
        lines.push(word.slice(0, most));
        word = word.slice(most);
      }
      if (!word) continue;
      if (line && line.length + 1 + word.length > most) { lines.push(line); line = word; }
      else line = line ? `${line} ${word}` : word;
    }
    if (line) lines.push(line);
  }
  return lines;
}

const round = (n: number) => Math.round(n * 1000) / 1000;

/** A beat's length in seconds: its own, else the Reel's shared evenly, else BEAT_SECONDS. */
export function beatSeconds(beat: Piece['beats'][number], piece: Pick<Piece, 'brief' | 'beats'>): number {
  const own = beat.seconds ? beat.seconds.to - beat.seconds.from : 0;
  const shared = piece.brief?.seconds && piece.beats.length ? piece.brief.seconds / piece.beats.length : 0;
  const seconds = own > 0 ? own : shared > 0 ? shared : BEAT_SECONDS;
  return round(Math.min(Math.max(seconds, 0.5), MOST_BEAT));
}

/** Each line of text drawn over a beat: in a box near the top over a clip, or larger and centred on a card. */
function drawn(lines: string[], card: boolean): string {
  const size = card ? 76 : 60;
  const height = Math.round(size * 1.6);
  const top = card ? Math.round((HEIGHT - lines.length * height) / 2) : Math.round(HEIGHT * 0.16);
  return lines.map((file, i) => `,drawtext=fontfile=${FONT}:textfile=${file}:expansion=none:fontsize=${size}:fontcolor=white`
    + (card ? '' : `:box=1:boxcolor=black@0.6:boxborderw=${Math.round(size * 0.3)}`)
    + `:x=(w-text_w)/2:y=${top + i * height}`).join('');
}

/**
 * FFmpeg's arguments for a Reel: each beat filled to the frame and cut to its length, with its text,
 * joined in order, over the voiceover cut or padded to the Reel's length, or silence. Clips' own sound
 * is not kept. The output is OUTPUT, an H.264 and AAC MP4 that starts playing before it has all loaded.
 */
export function ffmpegArgs(beats: BeatSpec[], voice: string | null): string[] {
  if (!beats.length) throw new Error('A Reel needs at least one beat to render.');
  const inputs: string[] = [];
  const filters: string[] = [];
  let index = 0;
  for (const [i, beat] of beats.entries()) {
    const seconds = round(beat.seconds);
    if (beat.clip) {
      inputs.push('-i', beat.clip);
      filters.push(`[${index}:v]scale=${WIDTH}:${HEIGHT}:force_original_aspect_ratio=increase,crop=${WIDTH}:${HEIGHT},setsar=1,fps=${FPS},`
        + `tpad=stop_mode=clone:stop_duration=${seconds},trim=duration=${seconds},setpts=PTS-STARTPTS,format=yuv420p${drawn(beat.lines, false)}[v${i}]`);
    } else {
      inputs.push('-f', 'lavfi', '-i', `color=c=0x111111:s=${WIDTH}x${HEIGHT}:r=${FPS}:d=${seconds}`);
      filters.push(`[${index}:v]setsar=1,format=yuv420p${drawn(beat.lines, true)}[v${i}]`);
    }
    index += 1;
  }
  const total = round(beats.reduce((sum, b) => sum + round(b.seconds), 0));
  filters.push(`${beats.map((_, i) => `[v${i}]`).join('')}concat=n=${beats.length}:v=1:a=0[v]`);
  if (voice) {
    inputs.push('-i', voice);
    filters.push(`[${index}:a]aresample=48000,aformat=channel_layouts=stereo,apad,atrim=duration=${total}[a]`);
  } else {
    inputs.push('-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo');
    filters.push(`[${index}:a]atrim=duration=${total}[a]`);
  }
  return [
    ...inputs,
    '-filter_complex', filters.join(';'),
    '-map', '[v]', '-map', '[a]',
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p', '-r', String(FPS),
    '-c:a', 'aac', '-b:a', '128k', '-ar', '48000',
    '-movflags', '+faststart', '-t', String(total), OUTPUT,
  ];
}

const ending = (key: string) => key.slice(key.lastIndexOf('.') + 1);

/**
 * The jobs to render a Reel, one for each hook, or why it cannot be rendered yet: every beat needs
 * media chosen, and every beat but a text card a clip kept by CMOKit, uploaded or recorded.
 */
export function renderJobs(piece: Piece): RenderJob[] | { problem: string } {
  if (piece.kind !== 'reel') return { problem: `Piece ${piece.id} is a ${piece.kind}; CMOKit renders Reels.` };
  const beats = [...piece.beats].sort((a, b) => a.beat - b.beat);
  if (!beats.length) return { problem: `Piece ${piece.id} has no beats to render.` };
  const inputs: RenderJob['inputs'] = [];
  const specs: (Omit<BeatSpec, 'lines'> & { beat: number; text: string | null })[] = [];
  const missing: number[] = [];
  for (const beat of beats) {
    const pick = chosen(beat);
    if (!pick) { missing.push(beat.beat); continue; }
    let clip: string | null = null;
    if (pick.source !== 'card') {
      const key = keyOfLink(pick.media);
      if (!key) { missing.push(beat.beat); continue; }
      clip = `b${beat.beat}.${ending(key)}`;
      inputs.push({ name: clip, key, beat: beat.beat });
    }
    // A text card with no on-screen text of its own shows what its media says.
    specs.push({ beat: beat.beat, clip, seconds: beatSeconds(beat, piece), text: beat.text ?? (clip ? null : pick.media) });
  }
  if (missing.length) {
    return { problem: `${missing.length === 1 ? `Beat ${missing[0]} has` : `Beats ${missing.join(', ')} have`} no clip on CMOKit yet. Upload ${missing.length === 1 ? 'it' : 'them'} on the upload page first.` };
  }
  const seconds = round(specs.reduce((sum, s) => sum + s.seconds, 0));
  if (seconds > MOST_REEL) return { problem: `Piece ${piece.id} runs ${seconds} seconds; CMOKit renders Reels of up to ${MOST_REEL}.` };
  const voiceKey = piece.voice ? keyOfLink(piece.voice.link) : undefined;
  const voice = voiceKey ? `voice.${ending(voiceKey)}` : null;
  if (voiceKey) inputs.push({ name: voice!, key: voiceKey, beat: null });
  const hooks = piece.handoff?.hooks.length ? piece.handoff.hooks.map((h) => h.text) : [null];
  return hooks.map((hook, h) => {
    const texts: RenderJob['texts'] = [];
    const beatSpecs: BeatSpec[] = specs.map((s, i) => {
      const text = i === 0 && hook ? hook : s.text;
      const lines = text ? wrap(text) : [];
      return {
        clip: s.clip, seconds: s.seconds,
        lines: lines.map((line, l) => {
          const name = `t${s.beat}-${l + 1}.txt`;
          texts.push({ name, text: line });
          return name;
        }),
      };
    });
    return { hook: h + 1, inputs, texts, args: ffmpegArgs(beatSpecs, voice), seconds };
  });
}

/**
 * Which of count renderers a job goes to: always the same one for the same job, since its files and its
 * render have to reach the one folder they were put in, and jobs spread across them.
 */
export function rendererOf(job: string, count: number): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < job.length; i++) {
    hash ^= job.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash % Math.max(1, Math.floor(count));
}

/** How the renderer's server answers when FFmpeg could not make the video, and when FFmpeg ran too long. */
export const FFMPEG_FAILED = 422;
export const FFMPEG_TIMED_OUT = 504;

/**
 * A render the renderer could not make: unreachable, when the renderer did not answer as itself (not
 * started, or gone); ffmpeg, when FFmpeg could not make the video from the files; timeout, when FFmpeg
 * ran out of time. detail is what the renderer said, for Claude, never shown on the card as it is.
 */
export class RenderFailure extends Error {
  readonly kind: 'unreachable' | 'ffmpeg' | 'timeout';
  readonly detail: string;
  constructor(kind: RenderFailure['kind'], detail: string) {
    super(`${kind}: ${detail}`);
    this.name = 'RenderFailure';
    this.kind = kind;
    this.detail = detail;
  }
}

/**
 * A renderer reached over HTTP, as the container's server answers: each file put to the job's folder,
 * then the arguments posted, which answers the MP4. send is given the job each request is for, so all of
 * a job's requests reach the one renderer. The server clears the job's folder once it has answered.
 */
export function httpRenderer(send: (job: string, path: string, init: RequestInit) => Promise<Response>): Renderer {
  const answered = async (job: string, path: string, init: RequestInit) => {
    try {
      return await send(job, path, init);
    } catch (error) {
      throw new RenderFailure('unreachable', error instanceof Error ? error.message : String(error));
    }
  };
  const failed = async (what: string, response: Response) => {
    const said = `${what}: ${response.status} ${(await response.text().catch(() => '')).slice(0, 500)}`;
    return new RenderFailure(response.status === FFMPEG_FAILED ? 'ffmpeg' : response.status === FFMPEG_TIMED_OUT ? 'timeout' : 'unreachable', said);
  };
  return {
    async render({ id, files, args }) {
      if (!/^[a-z0-9-]{1,80}$/.test(id)) throw new Error(`${id} is not a job's id.`);
      for (const file of files) {
        // A stream body is sent as it is read; Node's fetch asks to be told so.
        const response = await answered(id, `/jobs/${id}/files/${encodeURIComponent(file.name)}`, { method: 'PUT', body: await file.open(), duplex: 'half' } as RequestInit);
        if (!response.ok) throw await failed(`The renderer did not take ${file.name}`, response);
      }
      const response = await answered(id, `/jobs/${id}/render`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ args }) });
      if (!response.ok || !response.body) throw await failed('The renderer did not render it', response);
      return response.body;
    },
  };
}

/**
 * Why a render failed, in plain words for the make card, with what to do next: the clip or voiceover
 * FFmpeg could not read, by its beat, when the renderer names one of the job's inputs; that it ran too
 * long; that the renderer did not answer; or, for anything else, to ask Claude, who reads the detail.
 */
export function failureReason(failure: RenderFailure, inputs: RenderJob['inputs']): string {
  if (failure.kind === 'unreachable') return 'CMOKit\'s video maker didn\'t respond. Make it again in a few minutes.';
  if (failure.kind === 'timeout') return 'It took too long to make. Make it again, or ask Claude to shorten it.';
  // A name stands alone: nothing of a file's name around it, though a sentence's full stop may end it.
  const named = (name: string) => new RegExp(`(?<![a-z0-9._-])${name.replace(/[.]/g, '\\.')}(?![a-z0-9_-]|\\.[a-z0-9])`, 'i').test(failure.detail);
  const input = inputs.find((i) => named(i.name));
  if (input?.beat === null) return 'Your voiceover couldn\'t be read. Record it again on the upload page.';
  if (input) return `Beat ${input.beat}'s clip couldn't be read. Upload it again on the upload page.`;
  return 'CMOKit couldn\'t put it together. Tell Claude, who can see what went wrong.';
}

/** A small text file to send a renderer. */
export function textFile(name: string, text: string): RenderFile {
  const bytes = new TextEncoder().encode(text);
  return { name, open: async () => new Response(bytes).body! };
}

/** A Reel's render, kept on its piece: where it stands, who asked, what it was made from, and its videos. */
export interface RenderState {
  status: 'queued' | 'rendering' | 'ready' | 'failed';
  /** Who asked for it. */
  by: string;
  /** When it was asked for. */
  at: string;
  started: string | null;
  finished: string | null;
  /** What it is made from (renderPrint), so a change to the clips, text or voice shows it is out of date. */
  print: string;
  /** One for each hook, by its number, with the link to download it and its size. */
  videos: { hook: number; link: string; bytes: number }[];
  /** Why it failed, in plain words for the make card. */
  error: string | null;
  /** What the renderer said when it failed, for Claude. */
  detail?: string | null;
  /** The brand and the account's address its videos are kept under. */
  where: { brand: string; origin: string };
}

/** A short fingerprint of what a Reel would be rendered from now, or null when it cannot be rendered yet. */
export function renderPrint(piece: Piece): string | null {
  const jobs = renderJobs(piece);
  if (!Array.isArray(jobs)) return null;
  const text = JSON.stringify(jobs.map((j) => [j.inputs, j.texts, j.args]));
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}
