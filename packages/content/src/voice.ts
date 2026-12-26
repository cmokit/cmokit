// A Reel's voiceover, put together beat by beat from takes (ADR-0091): each take gives some of the
// Reel's beats, read on the teleprompter; the newest take that gives a beat is the one heard. A beat
// is to be recorded when no take gives it, or its spoken line differs from the line it was read with.
// A beat whose line, word for word, another Reel of the same experiment recorded can take that
// recording, so the Reels of a test say their shared lines the same way. Nothing here touches a file.

/**
 * One recording a Reel's voiceover takes beats from: who saved it and when; the beats it gives, by
 * number, in order, none for a take of the whole script read as it scrolled; when each of those beats'
 * lines came to the teleprompter's band, and when the line after it did, in seconds from the take's
 * start, null for a beat the take ends with; each of those beats' spoken lines as read, or the whole
 * script as read for a take kept before lines were; and the Reel it was recorded for, when that is
 * another Reel.
 */
export interface Take {
  link: string;
  by: string;
  at: string;
  beats: number[];
  starts?: number[];
  ends?: (number | null)[];
  lines?: string[];
  script?: string;
  from?: string;
}

/** A Reel's voiceover: its takes, oldest first. */
export interface Voice {
  takes: Take[];
}

/** A beat as a voiceover reads it: its number and spoken line. */
export interface Spoken {
  beat: number;
  line: string | null;
}

const same = (a: string, b: string) => a.trim() === b.trim();

/**
 * The newest take that gives a beat, with where the beat is among its beats; null when none does, or
 * when a take of the whole script is newer, as it gives every beat unmarked.
 */
export function giverOf(voice: Voice | null, beat: number): { take: Take; at: number } | null {
  for (const take of (voice?.takes ?? []).toReversed()) {
    if (!take.beats.length) return null;
    const at = take.beats.indexOf(beat);
    if (at >= 0) return { take, at };
  }
  return null;
}

/** The newest take of the whole script, read as it scrolled; null when there is none. */
export function wholeOf(voice: Voice | null): Take | null {
  return (voice?.takes ?? []).toReversed().find((t) => !t.beats.length) ?? null;
}

/**
 * Whether a take read a beat's line as it now stands: by the line kept for it, or else by its script;
 * null when it kept neither, so what it read is not known.
 */
export function readAs(take: Take, at: number | null, line: string): boolean | null {
  const read = at === null ? undefined : take.lines?.[at];
  if (read !== undefined) return same(read, line);
  if (take.script === undefined) return null;
  return take.script.includes(line.trim());
}

/**
 * Whether a beat's line is in the voiceover as it was recorded: the newest take of it, or the whole
 * script. A recording that kept no script counts as saying it.
 */
export function heard(voice: Voice | null, beat: Spoken): boolean {
  if (!beat.line?.trim()) return true;
  const giver = giverOf(voice, beat.beat);
  if (giver) return readAs(giver.take, giver.at, beat.line) !== false;
  const whole = wholeOf(voice);
  return !!whole && readAs(whole, null, beat.line) !== false;
}

/** Another Reel of the same experiment, as offering its takes: its id, its title, its beats and its voiceover. */
export interface Source {
  id: string;
  title: string;
  beats: Spoken[];
  voice: Voice | null;
}

/** A beat another Reel's take can give: the beat, the Reel and its title, the take, and where in it the beat's line was read. */
export interface Share {
  beat: number;
  from: string;
  title: string;
  take: Take;
  start: number;
  end: number | null;
}

/** When each of a take's beats' lines came to the band, and the next one did; null where the take ends. */
function marks(take: Take): { start: number; end: number | null }[] | null {
  const { starts, ends } = take;
  if (starts?.length !== take.beats.length) return null;
  return starts.map((start, i) => {
    const end = ends?.[i];
    return { start, end: end === undefined ? (starts[i + 1] ?? null) : end };
  });
}

/**
 * The beats another Reel of the experiment can give from its recording: each of these beats whose
 * spoken line that Reel's newest take of a beat read word for word, where the take kept when the line
 * was read. A beat already heard as it reads gives nothing. Of several Reels, the one giving the most
 * beats gives them all, the newest take first where two give as many, so the shared beats come from one recording.
 */
export function shares(voice: Voice | null, beats: Spoken[], sources: Source[]): Share[] {
  const wanted = beats.flatMap((b) =>
    b.line?.trim() && !(voice && heard(voice, b)) ? [{ beat: b.beat, line: b.line }] : [],
  );
  let best: Share[] = [];
  let latest = '';
  for (const source of sources) {
    const found: Share[] = [];
    for (const b of wanted) {
      for (const theirs of source.beats) {
        if (!theirs.line || !same(theirs.line, b.line)) continue;
        const giver = giverOf(source.voice, theirs.beat);
        if (!giver || readAs(giver.take, giver.at, theirs.line) !== true) continue;
        const at = marks(giver.take)?.[giver.at];
        if (!at) continue;
        found.push({ beat: b.beat, from: source.id, title: source.title, take: giver.take, ...at });
        break;
      }
    }
    const at = found.reduce((most, f) => (f.take.at > most ? f.take.at : most), '');
    if (found.length > best.length || (found.length === best.length && at > latest)) {
      best = found;
      latest = at;
    }
  }
  return best;
}

/**
 * Takes for the beats another Reel gives, one for each of its recordings: its file, who recorded it and
 * when, these beats, where each beat's line was read in it and the next one was, and the lines as read.
 */
export function shared(given: Share[], lineOf: (beat: number) => string): Take[] {
  const byLink = new Map<string, Share[]>();
  for (const s of given) byLink.set(s.take.link, [...(byLink.get(s.take.link) ?? []), s]);
  return [...byLink.values()].flatMap((group) => {
    const ordered = group.toSorted((a, b) => a.start - b.start);
    const [first] = ordered;
    if (!first) return [];
    const { take, from } = first;
    return [
      {
        link: take.link,
        by: take.by,
        at: take.at,
        beats: ordered.map((s) => s.beat),
        starts: ordered.map((s) => s.start),
        ends: ordered.map((s) => s.end),
        lines: ordered.map((s) => lineOf(s.beat)),
        from,
      },
    ];
  });
}

/** The takes still giving a beat, or the whole script where no take of beats is newer: a voiceover's takes kept. */
export function kept(voice: Voice, beats: number[]): Take[] {
  const used = new Set<Take>();
  for (const beat of beats) {
    const giver = giverOf(voice, beat);
    if (giver) used.add(giver.take);
  }
  const whole = wholeOf(voice);
  // A whole take stays while it is the newest of all, or any beat has no take of its own.
  const last = voice.takes.at(-1);
  if (whole && (whole === last || beats.some((b) => !giverOf(voice, b)))) used.add(whole);
  return voice.takes.filter((t) => used.has(t));
}

/** A run of a Reel's beats that one take gives, in the Reel's order: the take, and those beats by number. */
export interface Part {
  take: Take;
  beats: number[];
}

/**
 * The voiceover as a render plays it: its beats in order, each run of beats one take gives as one part.
 * A beat no take gives joins the part before it, or the first part. One part for a whole take.
 */
export function parts(voice: Voice | null, beats: number[]): Part[] {
  if (!voice?.takes.length) return [];
  const found: Part[] = [];
  const orphans: number[] = [];
  const ordered = beats.toSorted((a, b) => a - b);
  for (const beat of ordered) {
    const take = giverOf(voice, beat)?.take;
    const last = found.at(-1);
    if (!take) {
      if (last) last.beats.push(beat);
      else orphans.push(beat);
      continue;
    }
    if (last && last.take === take) last.beats.push(beat);
    else found.push({ take, beats: [beat] });
  }
  const [first] = found;
  if (!first) {
    const whole = wholeOf(voice);
    return whole ? [{ take: whole, beats: ordered }] : [];
  }
  first.beats.unshift(...orphans);
  return found;
}

/** The newest take: what the page offers to download, and when the voiceover was last saved. */
export const newest = (voice: Voice | null): Take | null => voice?.takes.at(-1) ?? null;

/**
 * The beats a Reel took from another Reel's recording that Reel has since recorded again, reading the
 * same words: each beat with the newer take, for the person to use in its place.
 */
export function fresher(voice: Voice | null, beats: Spoken[], sources: Source[]): Share[] {
  const found: Share[] = [];
  for (const { beat, line } of beats) {
    if (!line?.trim()) continue;
    const giver = giverOf(voice, beat);
    const source = sources.find((s) => s.id === giver?.take.from);
    if (!giver || !source) continue;
    const theirs = source.beats.find((t) => t.line && same(t.line, line));
    const now = theirs && giverOf(source.voice, theirs.beat);
    if (!now || now.take.link === giver.take.link) continue;
    if (readAs(now.take, now.at, line) !== true) continue;
    const at = marks(now.take)?.[now.at];
    if (at) found.push({ beat, from: source.id, title: source.title, take: now.take, ...at });
  }
  return found;
}

/**
 * How a beat stands in a voiceover put together beat by beat: recorded for this Reel as it reads;
 * given by another Reel's recording, taken already or offered; changed since it was recorded; or new.
 */
type HeardState = 'recorded' | 'shared' | 'offered' | 'changed' | 'new';

/** A beat of a voiceover put together beat by beat: how it stands, its recording to play, and the Reel the recording is for when another's. */
export interface HeardBeat {
  beat: number;
  state: HeardState;
  play: string | null;
  from: string | null;
  /** When its recording was saved; null for a beat with none yet. */
  at: string | null;
}

/** A take's recording of one of its beats, as a link that plays just that stretch. */
function playOf(take: Take, at: number): string | null {
  const start = take.starts?.[at];
  if (start === undefined) return null;
  const end = take.ends?.[at] ?? take.starts?.[at + 1] ?? null;
  return `${take.link}#t=${start}${end === null ? '' : `,${end}`}`;
}

/** A share's stretch of its take, as a link that plays it. */
const playShare = (s: Share) => `${s.take.link}#t=${s.start}${s.end === null ? '' : `,${s.end}`}`;

/** What a Reel's voiceover beat by beat comes to. */
export interface ByBeat {
  heard: HeardBeat[];
  record: number[];
  uses: { title: string; beats: number[] } | null;
  newer: { title: string; beats: number[] } | null;
}

/**
 * A Reel's voiceover beat by beat, from its beats' spoken lines, where its voiceover is, or can be,
 * put together from takes of some beats: each beat as it stands, the beats to
 * record now, the beats another Reel's recording gives with that Reel's title, and the beats another
 * Reel has since recorded again. Null for a voiceover recorded whole, or before anything is recorded
 * when no other Reel's recording offers any of its beats.
 */
export function beatByBeat(
  voice: Voice | null,
  spoken: Spoken[],
  sources: Source[],
): ByBeat | null {
  if (voice && wholeOf(voice) && wholeOf(voice) === newest(voice)) return null;
  const offered = shares(voice, spoken, sources);
  if (!offered.length && !spoken.some((b) => giverOf(voice, b.beat))) return null;
  const titleOf = (id: string | undefined) => sources.find((s) => s.id === id)?.title ?? null;
  const heardBeats: HeardBeat[] = spoken.map((b) => {
    const giver = giverOf(voice, b.beat);
    if (giver) {
      const as = heard(voice, b);
      return {
        beat: b.beat,
        state: !as ? 'changed' : giver.take.from ? 'shared' : 'recorded',
        play: as ? playOf(giver.take, giver.at) : null,
        from: as ? titleOf(giver.take.from) : null,
        at: giver.take.at,
      };
    }
    const share = offered.find((o) => o.beat === b.beat);
    return share
      ? {
          beat: b.beat,
          state: 'offered',
          play: playShare(share),
          from: share.title,
          at: share.take.at,
        }
      : { beat: b.beat, state: 'new', play: null, from: null, at: null };
  });
  const given = heardBeats.filter((h) => h.from && (h.state === 'shared' || h.state === 'offered'));
  const later = fresher(voice, spoken, sources);
  const title = given[0]?.from;
  return {
    heard: heardBeats,
    record: heardBeats.filter((h) => h.state === 'changed' || h.state === 'new').map((h) => h.beat),
    uses: title ? { title, beats: given.map((h) => h.beat) } : null,
    newer: later[0] ? { title: later[0].title, beats: later.map((l) => l.beat) } : null,
  };
}
