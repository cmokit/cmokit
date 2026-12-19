// A Reel's pace (ADR-0060): how a render keeps the picture moving and the voice tight. The renderer
// measures each clip's length and where the voiceover is silent; from that, these plain functions trim
// the voiceover's long pauses, cut each beat at the pause nearest its planned start, split each beat
// into short shots, and speed a long clip up to fit its beat. How the Reel is cut is the brief's to say:
// tight, the default, does all of that; natural keeps the voice's pauses and gives each beat one shot.
// Nothing here runs FFmpeg.

/** A stretch of a file, in seconds from its start. */
export interface Span {
  from: number;
  to: number;
}

/** How a Reel is cut: tight cuts long pauses and changes the shot every few seconds; natural keeps both. */
export const CUTS = ['tight', 'natural'] as const;
export type Cut = (typeof CUTS)[number];
/** How a Reel is cut when its brief does not say. */
export const CUT: Cut = 'tight';

/** The longest pause kept whole in the voiceover; a longer one is cut down to BREATH. */
export const MOST_PAUSE = 0.4;
/** What is left of a pause that is cut: a breath, split either side of the cut. */
export const BREATH = 0.2;
/** What is kept of the silence before the first word and after the last. */
export const EDGE = 0.1;
/** How long the last beat holds after the last word, so the last line is not cut off. */
export const TAIL = 0.6;
/** The shortest a beat is cut to. */
export const MIN_BEAT = 0.5;
/** The longest one shot runs before the picture changes. */
export const MOST_SHOT = 2.5;
/** How far a punch-in shot is zoomed into the one before it. */
export const PUNCH = 1.08;
/** The most a clip is sped up to fit its beat, and slowed down before it loops instead. */
export const FASTEST = 2;
export const SLOWEST = 0.75;

const round = (n: number) => Math.round(n * 1000) / 1000;
const sum = (ns: number[]) => ns.reduce((a, b) => a + b, 0);

/**
 * The silences FFmpeg's silencedetect reported, as spans, in order: a silence still open at the end
 * runs to the file's length. Lines that are not about silence are passed over.
 */
export function silences(said: string, length: number): Span[] {
  const found: Span[] = [];
  let open: number | null = null;
  for (const match of said.matchAll(/silence_(start|end): (-?[\d.]+)/g)) {
    const at = Math.min(Math.max(Number(match[2]), 0), length);
    if (match[1] === 'start') open = at;
    else if (open !== null) {
      if (at > open) found.push({ from: open, to: at });
      open = null;
    }
  }
  if (open !== null && length > open) found.push({ from: open, to: length });
  return found.sort((a, b) => a.from - b.from);
}

/** How long FFmpeg read a file for: the last time= on its progress lines, or null when it gave none. */
export function readLength(said: string): number | null {
  const times = [...said.matchAll(/time=(\d+):(\d+):([\d.]+)/g)];
  const last = times.at(-1);
  if (!last) return null;
  const seconds = Number(last[1]) * 3600 + Number(last[2]) * 60 + Number(last[3]);
  return seconds > 0 ? round(seconds) : null;
}

/**
 * The parts of the voiceover kept, in its own time: from just before the first word to just after the
 * last, with every pause longer than MOST_PAUSE cut down to BREATH, half either side of the cut. A
 * natural cut keeps every pause between the first word and the last.
 */
export function kept(silent: Span[], length: number, cut: Cut = CUT): Span[] {
  if (!(length > 0)) return [];
  const quiet = silent.filter((s) => s.to > s.from).sort((a, b) => a.from - b.from);
  const lead = quiet[0] && quiet[0].from <= 0 ? quiet[0] : null;
  const trail = quiet.at(-1) && quiet.at(-1)!.to >= length ? quiet.at(-1)! : null;
  // Silent from end to end: nothing was said.
  if (lead && lead === trail) return [];
  const start = lead ? Math.max(0, lead.to - EDGE) : 0;
  const end = trail ? Math.min(length, trail.from + EDGE) : length;
  const spans: Span[] = [];
  let from = start;
  for (const pause of quiet) {
    if (pause.from <= start || pause.to >= end) continue;
    if (cut === 'natural' || pause.to - pause.from <= MOST_PAUSE) continue;
    spans.push({ from: round(from), to: round(pause.from + BREATH / 2) });
    from = pause.to - BREATH / 2;
  }
  spans.push({ from: round(from), to: round(end) });
  return spans;
}

/** Where a moment of the voiceover falls once only the kept parts play. */
export function trimmed(at: number, spans: Span[]): number {
  let total = 0;
  for (const span of spans) {
    if (at <= span.from) break;
    total += Math.min(at, span.to) - span.from;
  }
  return round(total);
}

/** How long the kept parts play. */
export const spoken = (spans: Span[]) => round(sum(spans.map((s) => s.to - s.from)));

/**
 * Where the voiceover pauses between words, once trimmed: the middle of each pause between the first
 * word and the last, which is where a cut sounds natural.
 */
export function pauses(silent: Span[], spans: Span[]): number[] {
  const first = spans[0]?.from ?? 0;
  const last = spans.at(-1)?.to ?? 0;
  const between = silent.filter((s) => s.from > first && s.to < last);
  return between.map((s) => trimmed((s.from + s.to) / 2, spans));
}

/**
 * Each beat's length, led by the voice. Each cut aims where the person started reading the next beat,
 * where the take says (read, in the trimmed voice's time, one a beat), or else at the beats' planned
 * seconds scaled to how long the trimmed voice runs; and moves to the pause nearest that aim, if one is
 * within half the shorter of the two beats either side. Every beat is at least MIN_BEAT, and the last
 * holds TAIL after the last word. With no voice to follow, the planned seconds stand.
 */
export function beatLengths(
  planned: number[],
  voice: number,
  at: number[],
  read: number[] | null = null,
): number[] {
  const total = sum(planned);
  if (!(voice > 0) || !(total > 0) || voice < planned.length * MIN_BEAT) return planned;
  const scale = voice / total;
  const aims: number[] = [];
  let reached = 0;
  for (let i = 0; i < planned.length - 1; i++) {
    reached += planned[i]!;
    aims.push(read?.length === planned.length ? read[i + 1]! : reached * scale);
  }
  // The beats as aimed, before any cut moves to a pause.
  const aimed = [...aims, voice].map((end, i) => end - (i ? aims[i - 1]! : 0));
  const cuts: number[] = [];
  let start = 0;
  for (let i = 0; i < planned.length - 1; i++) {
    const target = aims[i]!;
    const reach = Math.max(0, Math.min(aimed[i]!, aimed[i + 1]!)) / 2;
    const lowest = start + MIN_BEAT;
    const highest = voice - (planned.length - 1 - i) * MIN_BEAT;
    let cut = Math.min(Math.max(target, lowest), highest);
    let nearest = Infinity;
    for (const pause of at) {
      const off = Math.abs(pause - target);
      if (pause >= lowest && pause <= highest && off <= reach && off < nearest) {
        cut = pause;
        nearest = off;
      }
    }
    cuts.push(cut);
    start = cut;
  }
  const ends = [...cuts, voice + TAIL];
  return ends.map((end, i) => round(end - (i ? ends[i - 1]! : 0)));
}

/**
 * How many shots a beat of these seconds is split into: for a tight cut, enough that none runs past
 * MOST_SHOT; for a natural cut, one.
 */
export const shots = (seconds: number, cut: Cut = CUT) =>
  cut === 'natural' ? 1 : Math.max(1, Math.ceil(round(seconds / MOST_SHOT)));

/** Where each of a beat's shots starts and ends, evenly, the last ending with the beat. */
export function shotSpans(seconds: number, cut: Cut = CUT): Span[] {
  const count = shots(seconds, cut);
  return Array.from({ length: count }, (_, k) => ({
    from: round((k * seconds) / count),
    to: k === count - 1 ? round(seconds) : round(((k + 1) * seconds) / count),
  }));
}

/** How a shot is framed: the beat's first is as filmed, and each after it punches in or back out. */
export const zoomOf = (shot: number) => (shot % 2 ? PUNCH : 1);

/**
 * How fast a clip plays to fill its beat: a long one faster, up to FASTEST, then cut; a short one
 * slower, down to SLOWEST, then looped. A clip of unknown length plays as it is.
 */
export function speedOf(clip: number | null, seconds: number): number {
  if (!clip || !(clip > 0) || !(seconds > 0)) return 1;
  return round(Math.min(FASTEST, Math.max(SLOWEST, clip / seconds)));
}
