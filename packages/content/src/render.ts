// Rendering a Reel on the server (ADR-0060). From an approved Reel's beats, CMOKit makes one 1080 by
// 1920 MP4 for each hook: each beat's clip, as uploaded or recorded, fitted to the beat's length and
// split into short shots, filled to the frame, with its on-screen text over it, or a text card where the
// beat is one; the beats joined in order; the voiceover under them, its long pauses cut, or silence; no
// music, which is added when posting. Beat 1 shows the hook's text, so the versions differ only in the
// hook. The renderer first measures the files (each clip's length, the voice's silences), and the beats
// are cut to the voice from that (pace.ts). The arguments are FFmpeg's, worked out here, so a test runs
// them on the FFmpeg it has; a renderer runs them on files sent to it.

import type { Piece } from './customer.ts';
import { chosen, type RenderCause } from './make.ts';
import { keyOfLink } from './media.ts';
import { parts as voiceParts, type Part as VoicePart } from './voice.ts';
import {
  CROSSFADE,
  CUT,
  beatLengths,
  joined,
  kept,
  pauses,
  readLength,
  shotSpans,
  silences,
  speedOf,
  spoken,
  trimmed,
  zoomOf,
  type Cut,
  type Measure,
  type Run,
  type Slice,
  type Span,
} from './pace.ts';

export const WIDTH = 1080;
export const HEIGHT = 1920;
const FPS = 30;
/** How long a beat lasts when the brief gives no seconds for it or the Reel. */
const BEAT_SECONDS = 3;
/** The longest a beat lasts, and the longest Reel rendered. */
const MOST_BEAT = 60;
const MOST_REEL = 180;
/** The font the renderer gives each job, under this name in its folder. */
const FONT = 'font.otf';
/** The video a job makes, in its folder. */
const OUTPUT = 'out.mp4';
/** The letters on a line of on-screen text before it wraps. */
const LINE = 22;

/** A file a renderer is sent: its name in the job's folder, and its bytes, opened only as it is sent. */
export interface RenderFile {
  name: string;
  open(): Promise<ReadableStream<Uint8Array>>;
}

/**
 * What a renderer measured of a job's files: each file's length in seconds, where it could tell, and
 * what FFmpeg's silencedetect said of the voice; and of each take of a voiceover joined from takes,
 * what silencedetect said of it, its speech's loudness in LUFS and its noise floor in dB, where it could tell.
 */
export interface Probe {
  lengths: Record<string, number | null>;
  silence: string;
  voices?: Record<string, { silence: string; loudness: number | null; floor: number | null }>;
}

/**
 * Runs FFmpeg on a job's files, in a folder of their own with the font. probe takes the files and
 * measures them; render, with the same id, runs the arguments on what the job has been sent (and any
 * files sent with it), and answers the MP4 it made.
 */
export interface Renderer {
  probe(job: {
    id: string;
    files: RenderFile[];
    lengths: string[];
    voice: string | null;
    voices?: string[];
  }): Promise<Probe>;
  render(job: {
    id: string;
    files: RenderFile[];
    args: string[];
  }): Promise<ReadableStream<Uint8Array>>;
}

/**
 * One beat as the arguments take it: its clip's file, or none for a text card; how long it lasts; its
 * text's lines, each a file; and how fast its clip plays, 1 when left out.
 */
export interface BeatSpec {
  clip: string | null;
  seconds: number;
  lines: string[];
  speed?: number;
}

/**
 * The voice as the arguments take it: its file, or the takes it is joined from, each cut, matched and
 * crossfaded into the next (pace.ts); and the parts of it kept, or all of it when left out.
 */
export type VoiceSpec = ({ file: string } | { parts: Slice[] }) & { keep?: Span[] };

/** A job worked out from a piece, for one hook: the files to send from the media store, the text files, and the arguments. */
export interface RenderJob {
  hook: number;
  /** The clips and the voiceover, by their name in the job's folder and their key in the media store. */
  inputs: { name: string; key: string }[];
  /** Each line of on-screen text, as a file, so no text is ever written into the arguments. */
  texts: { name: string; text: string }[];
  /** The arguments as planned, before the files are measured. */
  args: string[];
  seconds: number;
  /**
   * The beats, voice and cut the arguments are worked out from, for paced to work them out again once
   * measured: the voice's file and where each beat's line came to the band in it, or, for a voiceover
   * put together from takes, each take's run of beats.
   */
  plan: {
    beats: BeatSpec[];
    voice: string | null;
    cut: Cut;
    starts: number[] | null;
    runs?: Run[];
  };
}

/** Text as lines of at most LINE letters, breaking between words where it can. */
export function wrap(text: string, most = LINE): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split(/\r?\n/)) {
    let line = '';
    for (let word of paragraph.split(/\s+/).filter(Boolean)) {
      while (word.length > most) {
        if (line) {
          lines.push(line);
          line = '';
        }
        lines.push(word.slice(0, most));
        word = word.slice(most);
      }
      if (!word) continue;
      if (line && line.length + 1 + word.length > most) {
        lines.push(line);
        line = word;
      } else line = line ? `${line} ${word}` : word;
    }
    if (line) lines.push(line);
  }
  return lines;
}

const round = (n: number) => Math.round(n * 1000) / 1000;

/** A beat's length in seconds: its own, else the Reel's shared evenly, else BEAT_SECONDS. */
function beatSeconds(beat: Piece['beats'][number], piece: Pick<Piece, 'brief' | 'beats'>): number {
  const own = beat.seconds ? beat.seconds.to - beat.seconds.from : 0;
  const shared =
    piece.brief?.seconds && piece.beats.length ? piece.brief.seconds / piece.beats.length : 0;
  const seconds = own > 0 ? own : shared > 0 ? shared : BEAT_SECONDS;
  return round(Math.min(Math.max(seconds, 0.5), MOST_BEAT));
}

/**
 * A size or place in the picture, made even. The picture's colour is kept at half its width and height
 * (4:2:0), so FFmpeg rounds an odd size down in one filter and keeps it in another, and the parts no longer join.
 */
const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);

/** The top of the frame, where Instagram shows the account's name over a Reel, so no text goes there. */
export const COVERED = Math.round(HEIGHT * 0.14);
/** The background of a text card, and of the band a clip with text sits in under its text. */
const BACKGROUND = '0x111111';

/** Where a beat's text and clip go in the frame. */
export interface Layout {
  /** The text's size, and the top of each of its lines. */
  size: number;
  tops: number[];
  /** The band the clip is fitted into, full width and kept whole; null when it fills the frame. */
  clip: { top: number; height: number } | null;
}

/**
 * Where a beat's lines of text and its clip go. A text card's text is larger and centred. A clip with
 * text is fitted whole into the frame below its text, which sits on a dark band just under the part of
 * the frame Instagram covers, so the text never covers what the clip shows. A clip with no text fills the frame.
 * The band's top and height are even, as every size in the picture must be.
 */
export function layout(lines: number, card: boolean): Layout {
  const size = card ? 76 : 60;
  const height = Math.round(size * 1.6);
  if (card) {
    const top = Math.round((HEIGHT - lines * height) / 2);
    return { size, tops: Array.from({ length: lines }, (_, i) => top + i * height), clip: null };
  }
  if (!lines) return { size, tops: [], clip: null };
  const tops = Array.from({ length: lines }, (_, i) => COVERED + i * height);
  // Even, so the band, which runs to the frame's foot, is an even height too.
  const top = even(COVERED + lines * height + Math.round(size * 0.6));
  return { size, tops, clip: { top, height: HEIGHT - top } };
}

/** Where a clip is fitted before its shots are cut: the whole frame, or its band, and how it is fitted there. */
function region(clip: Layout['clip']): {
  width: number;
  height: number;
  fit: string;
  frame: string;
} {
  if (!clip) {
    return {
      width: WIDTH,
      height: HEIGHT,
      fit: `scale=${WIDTH}:${HEIGHT}:force_original_aspect_ratio=increase,crop=${WIDTH}:${HEIGHT}`,
      frame: '',
    };
  }
  return {
    width: WIDTH,
    height: clip.height,
    fit: `scale=${WIDTH}:${clip.height}:force_original_aspect_ratio=decrease:force_divisible_by=2,pad=${WIDTH}:${clip.height}:(ow-iw)/2:(oh-ih)/2:color=${BACKGROUND}`,
    frame: `,pad=${WIDTH}:${HEIGHT}:0:${clip.top}:color=${BACKGROUND}`,
  };
}

/** A shot zoomed into the middle of its region by zoom, and scaled back to the region's size. */
function zoomed(zoom: number, width: number, height: number): string {
  return zoom === 1
    ? ''
    : `,crop=${even(width / zoom)}:${even(height / zoom)},scale=${width}:${height},setsar=1`;
}

/** Each line of text drawn over a beat, at its place in the layout. */
function drawn(lines: string[], { size, tops }: Layout): string {
  return lines
    .map(
      (file, i) =>
        `,drawtext=fontfile=${FONT}:textfile=${file}:expansion=none:fontsize=${size}:fontcolor=white` +
        `:x=(w-text_w)/2:y=${tops[i]}`,
    )
    .join('');
}

/** The parts of the voice kept, as FFmpeg's aselect picks them. */
const picked = (keep: Span[]) =>
  `aselect='${keep.map((s) => `between(t\\,${s.from}\\,${s.to})`).join('+')}',asetpts=N/SR/TB,`;

/**
 * FFmpeg's arguments for a Reel: each beat's clip played at its speed and fitted to its length (looped
 * if it runs short), placed as layout says, split into shots that alternate between
 * the clip as filmed and a punch-in for a tight cut, or one shot for a natural cut, with its text; or a text card. The beats joined in order, over the
 * voice's kept parts, padded or cut to the Reel's length, or silence. Clips' own sound is not kept. The
 * output is OUTPUT, an H.264 and AAC MP4 that starts playing before it has all loaded.
 */
export function ffmpegArgs(
  beats: BeatSpec[],
  voice: string | VoiceSpec | null,
  cut: Cut = CUT,
): string[] {
  if (!beats.length) throw new Error('A Reel needs at least one beat to render.');
  const inputs: string[] = [];
  const filters: string[] = [];
  let index = 0;
  for (const [i, beat] of beats.entries()) {
    const seconds = round(beat.seconds);
    if (beat.clip) {
      // Looped, so a clip shorter than its beat plays again rather than freezing.
      inputs.push('-stream_loop', '-1', '-i', beat.clip);
      const place = layout(beat.lines.length, false);
      const { width, height, fit, frame } = region(place.clip);
      const speed = beat.speed && beat.speed > 0 ? round(beat.speed) : 1;
      const played =
        `[${index}:v]setpts=(PTS-STARTPTS)/${speed},fps=${FPS},${fit},setsar=1,` +
        `tpad=stop_mode=clone:stop_duration=${seconds},trim=duration=${seconds},setpts=PTS-STARTPTS`;
      const finish = `${frame},format=yuv420p${drawn(beat.lines, place)}[v${i}]`;
      const spans = shotSpans(seconds, cut);
      if (spans.length === 1) {
        filters.push(`${played}${finish}`);
      } else {
        filters.push(
          `${played},split=${spans.length}${spans.map((_, k) => `[b${i}s${k}]`).join('')}`,
        );
        for (const [k, span] of spans.entries()) {
          filters.push(
            `[b${i}s${k}]trim=start=${span.from}:end=${span.to},setpts=PTS-STARTPTS${zoomed(zoomOf(k), width, height)}[b${i}p${k}]`,
          );
        }
        filters.push(
          `${spans.map((_, k) => `[b${i}p${k}]`).join('')}concat=n=${spans.length}:v=1:a=0${finish}`,
        );
      }
    } else {
      inputs.push(
        '-f',
        'lavfi',
        '-i',
        `color=c=${BACKGROUND}:s=${WIDTH}x${HEIGHT}:r=${FPS}:d=${seconds}`,
      );
      filters.push(
        `[${index}:v]setsar=1,format=yuv420p${drawn(beat.lines, layout(beat.lines.length, true))}[v${i}]`,
      );
    }
    index += 1;
  }
  const total = round(beats.reduce((sum, b) => sum + round(b.seconds), 0));
  filters.push(`${beats.map((_, i) => `[v${i}]`).join('')}concat=n=${beats.length}:v=1:a=0[v]`);
  const audio = voiceInputs(typeof voice === 'string' ? { file: voice } : voice, index, total);
  inputs.push(...audio.inputs);
  filters.push(...audio.filters);
  return [
    ...inputs,
    '-filter_complex',
    filters.join(';'),
    '-map',
    '[v]',
    '-map',
    '[a]',
    '-c:v',
    'libx264',
    '-preset',
    'veryfast',
    '-crf',
    '20',
    '-pix_fmt',
    'yuv420p',
    '-r',
    String(FPS),
    '-c:a',
    'aac',
    '-b:a',
    '128k',
    '-ar',
    '48000',
    '-movflags',
    '+faststart',
    '-t',
    String(total),
    OUTPUT,
  ];
}

/**
 * The voice's inputs and filters, from input index on: its file, or each take it is joined from cut,
 * matched and resampled, then crossfaded into the next in the pause it was cut in; its kept parts,
 * padded or cut to the Reel's total seconds; or silence.
 */
function voiceInputs(
  said: VoiceSpec | null,
  index: number,
  total: number,
): { inputs: string[]; filters: string[] } {
  const keep = said?.keep?.length ? picked(said.keep) : '';
  if (said && 'file' in said)
    return {
      inputs: ['-i', said.file],
      filters: [
        `[${index}:a]${keep}aresample=48000,aformat=channel_layouts=stereo,apad,atrim=duration=${total}[a]`,
      ],
    };
  if (!said?.parts.length)
    return {
      inputs: ['-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo'],
      filters: [`[${index}:a]atrim=duration=${total}[a]`],
    };
  const inputs = said.parts.flatMap((part) => ['-i', part.file]);
  const filters = said.parts.map((part, k) => {
    const trim = `atrim=start=${part.from}${part.to === null ? '' : `:end=${part.to}`}`;
    const clean = part.clean === null ? '' : `,highpass=f=90,afftdn=nr=20:nf=${part.clean}`;
    return `[${index + k}:a]${trim},asetpts=N/SR/TB,volume=${part.gain}dB${clean},aresample=48000,aformat=channel_layouts=stereo[p${k}]`;
  });
  let last = 'p0';
  for (let k = 1; k < said.parts.length; k++) {
    filters.push(`[${last}][p${k}]acrossfade=d=${CROSSFADE}:c1=qsin:c2=qsin[j${k}]`);
    last = `j${k}`;
  }
  filters.push(`[${last}]${keep}apad,atrim=duration=${total}[a]`);
  return { inputs, filters };
}

/**
 * A job's arguments once its files are measured: the voice's long pauses cut (kept, for a natural cut),
 * each beat cut to the voice where the take says its line was read, or else where the plan puts it (pace.ts), and each clip sped up or slowed to fill its beat. Without a voice the planned
 * seconds stand; a file the renderer could not measure plays as it is.
 */
export function paced(
  job: Pick<RenderJob, 'plan'>,
  probe: Probe,
): { args: string[]; seconds: number } {
  const { beats, voice, cut, starts, runs } = job.plan;
  let keep: Span[] | undefined;
  let lengths = beats.map((b) => b.seconds);
  let spec: VoiceSpec | null = voice ? { file: voice } : null;
  let heard: { length: number | null; silent: Span[]; starts: number[] | null } | null = null;
  if (runs?.length) {
    const join = joined(runs, measuresOf(runs, probe));
    spec = { parts: join.parts };
    heard = {
      length: join.length,
      silent: join.silence,
      starts: join.starts.length === beats.length ? join.starts : null,
    };
  } else if (voice) {
    const length = probe.lengths[voice] ?? readLength(probe.silence);
    heard = { length, silent: length ? silences(probe.silence, length) : [], starts };
  }
  if (heard) {
    const { length, silent } = heard;
    if (length) {
      const spans = kept(silent, length, cut);
      const said = spoken(spans);
      if (said > 0) {
        keep = spans;
        lengths = beatLengths(
          lengths,
          said,
          pauses(silent, spans),
          heard.starts ? heard.starts.map((s) => trimmed(s, spans)) : null,
        );
      }
    }
  }
  const specs = beats.map((b, i) => ({
    ...b,
    seconds: lengths[i]!,
    speed: b.clip ? speedOf(probe.lengths[b.clip] ?? null, lengths[i]!) : 1,
  }));
  return {
    args: ffmpegArgs(specs, spec ? { ...spec, ...(keep ? { keep } : {}) } : null, cut),
    seconds: round(lengths.reduce((a, b) => a + b, 0)),
  };
}

const ending = (key: string) => key.slice(key.lastIndexOf('.') + 1);

/** A beat's clip by its name in a job's folder, as it ends in the media store. */
const clipFile = (beat: number, key: string) => `b${beat}.${ending(key)}`;
/** The voiceover by its name in a job's folder, or one of the takes it is joined from, by its place. */
const voiceFile = (key: string, take?: number) =>
  `voice${take === undefined ? '' : `-${take}`}.${ending(key)}`;

/** What a file in a job's folder is: a beat's clip, by its number, or the voiceover or one of its takes; null for any other file. */
export function fileOf(name: string): { beat: number } | 'voice' | null {
  const beat = /^b(\d+)\.[a-z0-9]+$/i.exec(name);
  if (beat) return { beat: Number(beat[1]) };
  return /^voice(-\d+)?\.[a-z0-9]+$/i.test(name) ? 'voice' : null;
}

/** Each take's measures, from what the renderer said of it; a take it said nothing of has none. */
function measuresOf(runs: Run[], probe: Probe): Record<string, Measure> {
  const found: Record<string, Measure> = {};
  for (const { file } of runs) {
    const said = probe.voices?.[file];
    const length = probe.lengths[file] ?? (said ? readLength(said.silence) : null);
    if (!said || !length) continue;
    found[file] = {
      length,
      silence: silences(said.silence, length),
      loudness: said.loudness,
      floor: said.floor,
    };
  }
  return found;
}

/**
 * The jobs to render a Reel, one for each hook, or why it cannot be rendered yet: every beat needs
 * media chosen, and every beat but a text card a clip kept by CMOKit, uploaded or recorded.
 */
export function renderJobs(piece: Piece): RenderJob[] | { problem: string } {
  if (piece.kind !== 'reel')
    return { problem: `Piece ${piece.id} is a ${piece.kind}; CMOKit renders Reels.` };
  const beats = [...piece.beats].sort((a, b) => a.beat - b.beat);
  if (!beats.length) return { problem: `Piece ${piece.id} has no beats to render.` };
  const inputs: RenderJob['inputs'] = [];
  const specs: (Omit<BeatSpec, 'lines'> & { beat: number; text: string | null })[] = [];
  const missing: number[] = [];
  for (const beat of beats) {
    const pick = chosen(beat);
    if (!pick) {
      missing.push(beat.beat);
      continue;
    }
    let clip: string | null = null;
    if (pick.source !== 'card') {
      const key = keyOfLink(pick.media);
      if (!key) {
        missing.push(beat.beat);
        continue;
      }
      clip = clipFile(beat.beat, key);
      inputs.push({ name: clip, key });
    }
    // A text card with no on-screen text of its own shows what its media says.
    specs.push({
      beat: beat.beat,
      clip,
      seconds: beatSeconds(beat, piece),
      text: beat.text ?? (clip ? null : pick.media),
    });
  }
  if (missing.length) {
    return {
      problem: `${missing.length === 1 ? `Beat ${missing[0]} has` : `Beats ${missing.join(', ')} have`} no clip on CMOKit yet. Upload ${missing.length === 1 ? 'it' : 'them'} on the upload page first.`,
    };
  }
  const seconds = round(specs.reduce((sum, s) => sum + s.seconds, 0));
  if (seconds > MOST_REEL)
    return {
      problem: `Piece ${piece.id} runs ${seconds} seconds; CMOKit renders Reels of up to ${MOST_REEL}.`,
    };
  const heard = voiceOf(
    piece,
    specs.map((s) => s.beat),
  );
  if ('problem' in heard) return heard;
  const { voice, starts, runs } = heard;
  inputs.push(...heard.inputs);
  const hooks = piece.handoff?.hooks.length ? piece.handoff.hooks.map((h) => h.text) : [null];
  const cut = piece.brief?.cut ?? CUT;
  return hooks.map((hook, h) => {
    const texts: RenderJob['texts'] = [];
    const beatSpecs: BeatSpec[] = specs.map((s, i) => {
      const text = i === 0 && hook ? hook : s.text;
      const lines = text ? wrap(text) : [];
      return {
        clip: s.clip,
        seconds: s.seconds,
        lines: lines.map((line, l) => {
          const name = `t${s.beat}-${l + 1}.txt`;
          texts.push({ name, text: line });
          return name;
        }),
      };
    });
    return {
      hook: h + 1,
      inputs,
      texts,
      args: ffmpegArgs(beatSpecs, runs ? { parts: planned(runs) } : voice, cut),
      seconds,
      plan: { beats: beatSpecs, voice, cut, starts, ...(runs ? { runs } : {}) },
    };
  });
}

/**
 * A Reel's voiceover as a render takes it (ADR-0091): none; one take of all its beats, as its file and
 * where each beat's line came to the band in it, kept only while it has one a beat; or the takes it is
 * put together from, each a run of beats. A beat with a spoken line that no take gives can't be rendered.
 */
function voiceOf(
  piece: Piece,
  beats: number[],
):
  | {
      voice: string | null;
      starts: number[] | null;
      runs: Run[] | null;
      inputs: RenderJob['inputs'];
    }
  | { problem: string } {
  const parts = voiceParts(piece.voice, beats);
  const none = { voice: null, starts: null, runs: null, inputs: [] };
  const [only, ...more] = parts;
  if (!only) return none;
  const one = !more.length && !only.take.from ? only.take : null;
  if (one) {
    const key = keyOfLink(one.link);
    if (!key) return none;
    const voice = voiceFile(key);
    const starts = one.starts?.length === beats.length ? one.starts : null;
    return { voice, starts, runs: null, inputs: [{ name: voice, key }] };
  }
  const takes = piece.voice?.takes ?? [];
  const silent = beats.filter(
    (b) =>
      piece.beats.find((x) => x.beat === b)?.line?.trim() &&
      !takes.some((t) => t.beats.includes(b)),
  );
  if (silent.length)
    return {
      problem: `${silent.length === 1 ? `Beat ${silent[0]} has` : `Beats ${silent.join(', ')} have`} no voiceover yet. Record ${silent.length === 1 ? 'it' : 'them'} on the upload page first.`,
    };
  const inputs: RenderJob['inputs'] = [];
  const runs: Run[] = [];
  for (const [k, part] of parts.entries()) {
    const key = keyOfLink(part.take.link);
    if (!key) return none;
    const file = voiceFile(key, k + 1);
    inputs.push({ name: file, key });
    runs.push(runOf(part, file));
  }
  return { voice: null, starts: null, runs, inputs };
}

/**
 * A part of a voiceover as a render joins it: its file, where each of its beats' lines came to the
 * band in its take, where the beat after its last did, and whether its take begins with it.
 */
function runOf(part: VoicePart, file: string): Run {
  const at = part.beats.map((b) => part.take.beats.indexOf(b)).filter((i) => i >= 0);
  const marks = part.take.starts ?? [];
  const last = at.at(-1) ?? 0;
  return {
    file,
    starts: at.flatMap((i) => (marks[i] === undefined ? [] : [marks[i]])),
    end: part.take.ends?.[last] ?? marks[last + 1] ?? null,
    first: !part.take.from && at[0] === 0,
  };
}

/** A joined voiceover's parts before its takes are measured: each played whole, as it is. */
const planned = (runs: Run[]): Slice[] =>
  runs.map((r) => ({ file: r.file, from: 0, to: null, gain: 0, clean: null }));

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
const FFMPEG_FAILED = 422;
const FFMPEG_TIMED_OUT = 504;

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
 * Whether name stands alone somewhere in text: not part of a longer name before or after it, though a
 * sentence's full stop may follow it.
 */
function standsIn(name: string, text: string): boolean {
  for (let at = text.indexOf(name); at !== -1; at = text.indexOf(name, at + 1)) {
    const before = text.slice(Math.max(0, at - 1), at);
    const after = text.slice(at + name.length, at + name.length + 2);
    if (!/[a-z0-9._-]/.test(before) && !/^([a-z0-9_-]|\.[a-z0-9])/.test(after)) return true;
  }
  return false;
}

/**
 * The cause of a failed render, from what went wrong and the files the job sent: when FFmpeg names one
 * of the job's clips or its voiceover as what it could not read, that one. A file's name counts only
 * where it stands alone, not inside another name, though a full stop may end a sentence after it.
 */
export function causeOf(error: unknown, inputs: RenderJob['inputs']): RenderCause {
  if (!(error instanceof RenderFailure)) return { of: 'other' };
  if (error.kind === 'unreachable') return { of: 'maker' };
  if (error.kind === 'timeout') return { of: 'time' };
  const said = error.detail.toLowerCase();
  const input = inputs.find((i) => standsIn(i.name.toLowerCase(), said));
  const file = input ? fileOf(input.name) : null;
  if (file === 'voice') return { of: 'voice' };
  if (file) return { of: 'clip', beat: file.beat };
  return { of: 'other' };
}

/**
 * A renderer reached over HTTP, as the container's server answers: each file put to the job's folder,
 * then the files measured, then the arguments posted, which answers the MP4. send is given the job each
 * request is for, so all of a job's requests reach the one renderer. The server keeps the job's folder
 * between the measuring and the render, and clears it once the render has answered.
 */
export function httpRenderer(
  send: (job: string, path: string, init: RequestInit) => Promise<Response>,
): Renderer {
  const answered = async (job: string, path: string, init: RequestInit) => {
    try {
      return await send(job, path, init);
    } catch (error) {
      throw new RenderFailure(
        'unreachable',
        error instanceof Error ? error.message : String(error),
      );
    }
  };
  const failed = async (what: string, response: Response) => {
    const said = `${what}: ${response.status} ${(await response.text().catch(() => '')).slice(0, 500)}`;
    return new RenderFailure(
      response.status === FFMPEG_FAILED
        ? 'ffmpeg'
        : response.status === FFMPEG_TIMED_OUT
          ? 'timeout'
          : 'unreachable',
      said,
    );
  };
  const put = async (id: string, files: RenderFile[]) => {
    if (!/^[a-z0-9-]{1,80}$/.test(id)) throw new Error(`${id} is not a job's id.`);
    for (const file of files) {
      // A stream body is sent as it is read; Node's fetch asks to be told so.
      const response = await answered(id, `/jobs/${id}/files/${encodeURIComponent(file.name)}`, {
        method: 'PUT',
        body: await file.open(),
        duplex: 'half',
      } as RequestInit);
      if (!response.ok) throw await failed(`The renderer did not take ${file.name}`, response);
    }
  };
  return {
    async probe({ id, files, lengths, voice, voices }) {
      await put(id, files);
      const response = await answered(id, `/jobs/${id}/probe`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ lengths, voice, ...(voices ? { voices } : {}) }),
      });
      if (!response.ok) throw await failed('The renderer did not measure it', response);
      return (await response.json()) as Probe;
    },
    async render({ id, files, args }) {
      await put(id, files);
      const response = await answered(id, `/jobs/${id}/render`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ args }),
      });
      if (!response.ok || !response.body)
        throw await failed('The renderer did not render it', response);
      return response.body;
    },
  };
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
  /** What caused it to fail, where CMOKit could tell, so the card offers the step that fixes it. */
  cause?: RenderCause | null;
  /** What the renderer said when it failed, for Claude. */
  detail?: string | null;
  /** The brand and the account's address its videos are kept under. */
  where: { brand: string; origin: string };
  /** Videos a later render replaced, each kept until every link given out to it has lapsed. */
  replaced?: Replaced[];
}

/** A video a later render replaced: where it is kept, and when it was replaced. */
export interface Replaced {
  key: string;
  at: string;
}

/**
 * The videos a render replaced, and those to delete now. A link to a video plays for `seconds` after
 * the card gives it out, and none is given out once the video is replaced, so a replaced video is kept
 * that long after it was replaced and then goes: until then every link to it still plays.
 */
export function sweepReplaced(
  replaced: readonly Replaced[],
  adding: readonly string[],
  now: number,
  seconds: number,
): { kept: Replaced[]; gone: string[] } {
  const at = new Date(now).toISOString();
  const stay: Replaced[] = [];
  const gone: string[] = [];
  for (const video of [...replaced, ...adding.map((key) => ({ key, at }))]) {
    if (now - Date.parse(video.at) >= seconds * 1000) gone.push(video.key);
    else stay.push(video);
  }
  return { kept: stay, gone };
}

/**
 * Why a brand can't render these jobs: a clip or voiceover they name is kept under another brand,
 * which a brand's render never reads. Undefined when every file is the brand's own.
 */
export function othersFile(jobs: RenderJob[], brand: string): string | undefined {
  const theirs = jobs.flatMap((j) => j.inputs).find((i) => !i.key.startsWith(`${brand}/`));
  return theirs
    ? `${theirs.name} is a file of another brand's, which CMOKit won't use here. Upload your own.`
    : undefined;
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
