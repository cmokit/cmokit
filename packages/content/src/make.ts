// The steps to make and post an approved piece (CNT-17, ADR-0028), worked out from what the piece
// holds, the same every time: the make card lists them in order and shows one at a time, starting with
// each beat's clip and whether it is ready, and where Claude shows no card
// the skill gives the same steps one message at a time. Nothing here is written by the model at the
// moment of posting: every value to paste was saved on the piece when it was drafted and approved.
// A Reel is put together by CMOKit or by the person in Edits (CNT-39, ADR-0060): CMOKit's way, the
// clips are uploaded and CMOKit renders the video; the person's way, they put it together in Edits.

import { testPieces } from './split.ts';
import { beatsNamed } from './changes.ts';
import type { Piece } from './customer.ts';
import { isUploadLink } from './media.ts';
import type { RenderState } from './render.ts';
import { beatByBeat, heard, newest, type ByBeat, type HeardBeat, type Source } from './voice.ts';

/** Each step a piece can have, in the order they come: the clips first, the optional track under the voice. */
export const MAKE_STEPS = [
  'clips',
  'build',
  'voice',
  'render',
  'music',
  'hooks',
  'post',
  'story',
] as const;
export type MakeStepId = (typeof MAKE_STEPS)[number];

/** Who puts a Reel together: CMOKit, rendering it on the server, or the person, in Edits (CNT-39). */
export const MAKERS = ['cmokit', 'edits'] as const;
export type Maker = (typeof MAKERS)[number];

/** One thing a step shows: text to read, text to copy, or a page to open. */
export interface MakeItem {
  label: string;
  /** Text to read beside the label. */
  text?: string;
  /** Text to paste somewhere, with a button that copies it. */
  copy?: string;
  /** A page to open, by the host's own link, which Claude confirms. */
  open?: string;
}

/**
 * How a beat's clip is got: recorded by CMOKit, uploaded by a user on the upload page, waiting for
 * CMOKit's recorder, screen recorded or filmed on the person's phone, theirs or stock, or a text card
 * made in Edits.
 */
type CaptureHow =
  'recorded' | 'uploaded' | 'waiting' | 'screen' | 'film' | 'own' | 'stock' | 'card';

/** One beat on the clips step: what it shows, how its clip is got, and whether it is ready. */
export interface MakeBeat {
  beat: number;
  /** What it shows: its shot need, or the media chosen for it. */
  need: string;
  how: CaptureHow;
  /** How to get it, in a few words. */
  does: string;
  /** A clip or page to open, by the host's own link, which Claude confirms. */
  open?: string;
  /** Whether its clip is ready: recorded by CMOKit, a text card, or marked Got it by the person. */
  ready: boolean;
  /** When CMOKit makes the Reel: the clip is ready only once it is on CMOKit, so the person uploads it rather than marking it Got it. */
  upload?: true;
  /** Once its clip is on CMOKit, the upload page's card for the beat, where Upload a new one replaces it. */
  change?: string;
}

/**
 * Why a render failed, as the make card tells it: one beat's clip or the voiceover could not be read,
 * the video maker did not answer, it ran too long, or anything else.
 */
export type RenderCause =
  | { of: 'clip'; beat: number }
  | { of: 'voice' }
  | { of: 'maker' }
  | { of: 'time' }
  | { of: 'other' };

/** What the make card says a cause was, and what to do about it. */
export function reasonOf(cause: RenderCause): string {
  switch (cause.of) {
    case 'clip':
      return `Beat ${cause.beat}'s clip couldn't be read. Upload a new one, then make it again.`;
    case 'voice':
      return "Your voiceover couldn't be read. Record it again, then make it again.";
    case 'maker':
      return "CMOKit's video maker didn't respond. Make it again in a few minutes.";
    case 'time':
      return 'It took too long to make. Make it again.';
    default:
      return "CMOKit couldn't put it together. Ask Claude in the chat, who can see what went wrong.";
  }
}

/**
 * Whether a piece has a make card (CNT-17): once its brief is approved, and still once it is posted, so
 * its steps, its video and Make it again stay on the card. The server makes the video on the same rule.
 */
export function onMakeCard(piece: Pick<Piece, 'status'>): boolean {
  return piece.status === 'approved' || piece.status === 'posted';
}

type PiecePost = Piece['posts'][number];

/** The piece's posts on Instagram that it has not replaced: the one up, and any posted beside it. */
export function livePosts(piece: Pick<Piece, 'posts'>): PiecePost[] {
  return piece.posts.filter((p) => p.platform === 'instagram' && !p.replaced_at);
}

/**
 * The piece's newest post on Instagram it has not replaced, with its link: the one the card opens, the
 * Story step shares and a boost runs, once a replace leaves only it.
 */
export function postOf(piece: Pick<Piece, 'posts'>): PiecePost | undefined {
  return livePosts(piece).findLast((p) => !!p.url);
}

/**
 * The posts a new video replaces on Instagram (ADR-0028): every post of the piece still up, when the
 * piece is posted and its video was made after the newest of them went up. None otherwise.
 */
export function replaces(piece: Piece): PiecePost[] {
  if (piece.status !== 'posted' || piece.render?.status !== 'ready') return [];
  const live = livePosts(piece);
  const latest = live.reduce((at, p) => (p.at > at ? p.at : at), '');
  const finished = piece.render.finished;
  return live.length && finished && finished > latest ? live : [];
}

/**
 * What the card shows of replacing the piece's Reel on Instagram (ADR-0028): the Reels a video as made
 * now replaces, those a post replaced and deleted, and those it replaced that are still up.
 */
function replacing(
  piece: Piece,
  steps: MakeStep[],
): Pick<Making, 'replace' | 'replaced' | 'still_up'> {
  const ready = steps.find((s) => s.render)?.render?.status === 'ready';
  const offered = ready ? replaces(piece) : [];
  const gone = piece.posts.filter((p) => p.replaced_at);
  const deleted = gone.filter((p) => p.removed_at);
  const up = gone.filter((p) => !p.removed_at);
  return {
    ...(offered.length
      ? { replace: { posts: offered.map((p) => ({ at: p.at, link: p.url })), boosted: null } }
      : {}),
    ...(deleted.length ? { replaced: deleted.map((p) => p.at) } : {}),
    ...(up.length ? { still_up: up.map((p) => ({ at: p.at, link: p.url })) } : {}),
  };
}

/** What the render step shows (ADR-0060): where the render stands, and each hook's video once made. */
export interface MakeRender {
  /**
   * none: not asked for; queued or rendering: being made; ready: made from the clips, text and voice
   * as they are; stale: made, but they changed since; failed: why is in error.
   */
  status: 'none' | 'queued' | 'rendering' | 'ready' | 'stale' | 'failed';
  /** Whether it can be made now: every clip is on CMOKit. */
  can: boolean;
  /** Each hook's video, to save, with its hook's text. */
  videos: { hook: number; text: string | null; link: string }[];
  error: string | null;
  /** What the renderer said when it failed, for Claude to look into; the card never shows it. */
  detail: string | null;
  /** When a clip or the voiceover caused the failure, the button that redoes it, to the upload page's card. */
  redo: { label: 'Upload a new one' | 'Record again'; open: string } | null;
  /** The three steps to finish it in Edits instead of posting it as it is. */
  edits: string[];
  /** What to paste when finishing it in Edits: the track to add, if the brief has one, and the caption. */
  items: MakeItem[];
}

/**
 * What the make card's Change shows for a Reel CMOKit makes: each beat's on-screen text and clip, and
 * the voiceover, each with the upload page's card that changes it.
 */
export interface MakeChange {
  beats: { beat: number; text: string | null; clip: string | null; change: string | null }[];
  voice: { link: string | null; change: string | null } | null;
}

export interface MakeStep {
  step: MakeStepId;
  title: string;
  /** What to do, in a sentence or two. */
  does: string;
  items: MakeItem[];
  /** On the clips step, each beat with its clip; the step is done once every one is ready. */
  beats?: MakeBeat[];
  /** On the render step, where the render stands; the step is done once it is ready. */
  render?: MakeRender;
  /** On the voiceover step, the beats whose spoken lines changed since it was recorded, to record again. */
  reread?: number[];
  /**
   * On the voiceover step of a Reel whose voiceover is put together beat by beat (ADR-0091), the beats
   * to record now, the beats another Reel's recording gives and that Reel's title, and whether this
   * Reel has a recording of its own already, so the beats are what changed.
   */
  record?: { beats: number[]; uses: { title: string; beats: number[] } | null; again: boolean };
  /** On the voiceover step once it is recorded, the upload page's card where Record again records it anew. */
  again?: string;
  /** A step the person may skip, which Skip finishes as Done does. */
  optional?: true;
  /** When the person marked it done, or null; on the clips step, when its last beat was ready. */
  done: string | null;
}

/** What the make card shows: the piece, its steps, and the first one not done. */
export interface Making {
  piece: {
    id: string;
    kind: Piece['kind'];
    offer: string;
    experiment: string | null;
    status: Piece['status'];
    posted: string | null;
    /** The post CMOKit found on the brand's Instagram account, with Instagram's address for its cover, or null. */
    post: { link: string; cover: string | null } | null;
    /** The brief's title, or the piece's kind and ID when it has none. */
    title: string;
  };
  /** On a Reel CMOKit makes, what Change shows: each beat's text and clip, and the voiceover. */
  change?: MakeChange;
  /** On a Reel CMOKit makes, the brand's Instagram handle it posts to, once connected (ADR-0028). */
  instagram?: string;
  /** A post to the brand's Instagram asked for on Post now: which hook's video, where it stands, and why it failed. */
  posting?: { status: 'queued' | 'posting' | 'failed'; hook: number; error: string | null };
  /** The piece's upload page on the account page, where its clips and voiceover are uploaded from a phone (ADR-0059). */
  upload?: string;
  /** On a Reel CMOKit can render, who makes this one, which the card switches in one tap (CNT-39). */
  maker?: Maker;
  /**
   * The question a user left on the upload page for Claude, still to answer: the card they were on, what
   * they asked and when, and the page's link back to that card when there is a page.
   */
  left?: { step: number | 'voice'; text: string; at: string; back?: string };
  /**
   * While the brief waits for approval again after a change, how many changes wait: nothing is made or
   * posted until they are approved, and the card says so and opens the brief.
   */
  paused?: { waiting: number };
  /**
   * The paid test the piece is one of, whose pieces are boosted together once all are posted (ADR-0090):
   * its experiment, how many of its pieces are posted, and the title of the next to post, if any.
   */
  test?: { experiment: string; posted: number; of: number; next: string | null };
  /**
   * On a posted Reel CMOKit made whose video is newer than its post (ADR-0028): the Reels on Instagram
   * that posting it replaces, oldest first, by when each went up, and the running boost that stops it,
   * by when the boosted Reel went up, or null.
   */
  replace?: { posts: { at: string; link: string | null }[]; boosted: { at: string } | null };
  /** When the Reels the post replaced went up, oldest first, once they are deleted. */
  replaced?: string[];
  /** The Reels the post replaced that could not be deleted, so are still on Instagram, oldest first. */
  still_up?: { at: string; link: string | null }[];
  steps: MakeStep[];
  next: MakeStepId | null;
}

const BUILD: Record<Piece['kind'], { title: string; does: string }> = {
  reel: {
    title: 'Put it together in Edits',
    does: "In Edits, add each beat's clip in order and give it its on-screen text. Copy each text from here.",
  },
  carousel: {
    title: 'Make the slides',
    does: "Make each slide with its text, in order, in your design system's look. Copy each text from here.",
  },
  photo: {
    title: 'Make the image',
    does: "Make the image with its text, in your design system's look. Copy the text from here.",
  },
  story: {
    title: 'Make the frames',
    does: 'Make each frame with its text, in order. Copy each text from here.',
  },
};

/** Whether media is a link, on https or, as a local stack's account page is, on http. */
const isLink = (value: string) => /^https?:\/\/\S+$/.test(value);

type Option = Piece['beats'][number]['options'][number];

/** A clip CMOKit recorded (ADR-0058): a screen recording whose media is the clip's link. */
const recorded = (option: Option) => option.source === 'screen' && isLink(option.media);

/**
 * The media a beat will use: its pick, or, before anything is picked, a clip CMOKit recorded for it,
 * or else its first option not dropped.
 */
export const chosen = (beat: Piece['beats'][number]) =>
  beat.options.find((o) => o.state === 'picked') ??
  beat.options.find((o) => o.state === 'option' && recorded(o)) ??
  beat.options.find((o) => o.state === 'option');

/** How the chosen option's clip is got, and what to do for it. */
function capture(option: Option): Pick<MakeBeat, 'how' | 'does' | 'open'> {
  const open = isLink(option.media) ? { open: option.media } : {};
  if (isUploadLink(option.media))
    return { how: 'uploaded', does: 'Uploaded. Open it to save it to your phone.', ...open };
  switch (option.source) {
    case 'screen':
      if (recorded(option))
        return {
          how: 'recorded',
          does: 'Recorded by CMOKit. Open it and save it to your phone.',
          ...open,
        };
      if (/^moment:/.test(option.media))
        return { how: 'waiting', does: 'CMOKit records this. Or screen record it on your phone.' };
      return { how: 'screen', does: 'Screen record it on your phone.' };
    case 'film':
      return { how: 'film', does: 'Film it on your phone, held upright.' };
    case 'stock':
      return {
        how: 'stock',
        does: open.open
          ? 'Open the stock clip and save it to your phone.'
          : 'Find the stock clip and save it to your phone.',
        ...open,
      };
    case 'card':
      return { how: 'card', does: 'A text card, made in Edits in the next step.' };
    default:
      return {
        how: 'own',
        does: open.open
          ? 'Open it and save it to your phone.'
          : 'Use yours, from your camera roll.',
        ...open,
      };
  }
}

const CLIPS: Record<Piece['kind'], { title: string; does: string }> = {
  reel: {
    title: 'Get your clips',
    does: "Get each beat's clip onto your phone, in any order. Tap Got it on each as you go.",
  },
  story: {
    title: 'Get your clips',
    does: "Get each frame's clip onto your phone, in any order. Tap Got it on each as you go.",
  },
  carousel: {
    title: 'Get your images',
    does: "Get each slide's image onto your phone, in any order. Tap Got it on each as you go.",
  },
  photo: {
    title: 'Get your images',
    does: 'Get each image onto your phone. Tap Got it on each as you go.',
  },
};

/** When CMOKit makes the Reel, how each kind of clip still to get reaches it. */
const TO_UPLOAD: Record<CaptureHow, string> = {
  recorded: 'Recorded by CMOKit.',
  uploaded: 'Uploaded.',
  card: 'A text card. CMOKit makes it.',
  waiting: 'CMOKit records this. Or screen record it and upload it.',
  screen: "Record it with your iPhone's screen recorder first.",
  film: 'Film it on your phone, held upright, then upload it.',
  stock: 'Save the stock clip to your phone, then upload it.',
  own: 'Upload it from your camera roll.',
};

/**
 * Each beat with media chosen for it, how its clip is got, and whether it is ready. When CMOKit makes
 * the Reel, a clip is ready only once it is on CMOKit: recorded or uploaded, or a text card.
 */
function clipBeats(piece: Piece, maker: Maker = 'edits'): MakeBeat[] {
  const beats: MakeBeat[] = [];
  for (const b of piece.beats) {
    const pick = chosen(b);
    if (!pick) continue;
    const how = capture(pick);
    const kept = how.how === 'recorded' || how.how === 'uploaded' || how.how === 'card';
    if (maker === 'cmokit') {
      beats.push({
        beat: b.beat,
        need: b.need ?? pick.media,
        ...how,
        does: TO_UPLOAD[how.how],
        ready: kept,
        ...(kept ? {} : { upload: true as const }),
      });
    } else {
      beats.push({
        beat: b.beat,
        need: b.need ?? pick.media,
        ...how,
        ready: kept || !!piece.captured[String(b.beat)],
      });
    }
  }
  return beats;
}

/** The three steps to finish a video CMOKit made in Edits (CNT-39). */
const FINISH_IN_EDITS = [
  'Save the video to your phone, open it in Edits and fine-tune it: music, effects, timing.',
  'Post it from Edits, and paste the caption below as it is.',
  'Tap Done on the post step once it is up. CMOKit finds the post by its caption.',
];

/** Why a render failed, what the renderer said, and the button that redoes the cause; none while it hasn't failed. */
function failure(
  render: RenderState | null,
  change: MakeChange | null,
): Pick<MakeRender, 'error' | 'detail' | 'redo'> {
  if (render?.status !== 'failed') return { error: null, detail: null, redo: null };
  return {
    error: render.error,
    detail: render.detail ?? null,
    redo: redoOf(render.cause ?? null, change),
  };
}

/** The button that redoes what caused a render to fail, where it was a clip or the voiceover and the upload page has its card. */
function redoOf(cause: RenderCause | null, change: MakeChange | null): MakeRender['redo'] {
  if (cause?.of === 'clip') {
    const open = change?.beats.find((b) => b.beat === cause.beat)?.change;
    return open ? { label: 'Upload a new one', open } : null;
  }
  if (cause?.of === 'voice' && change?.voice?.change)
    return { label: 'Record again', open: change.voice.change };
  return null;
}

/** The render step's view, from the render kept on the piece and what it would be made from now. */
function renderView(
  piece: Piece,
  can: boolean,
  print: string | null,
  change: MakeChange | null,
): MakeRender {
  const render: RenderState | null = piece.render;
  const hooks = piece.handoff?.hooks ?? [];
  const videos =
    render?.status === 'ready'
      ? render.videos.map((v) => ({
          hook: v.hook,
          text: hooks[v.hook - 1]?.text ?? null,
          link: v.link,
        }))
      : [];
  const stale = render?.status === 'ready' && render.print !== print;
  const music = piece.handoff?.music;
  const caption = piece.handoff?.caption;
  return {
    status: stale ? 'stale' : (render?.status ?? 'none'),
    can,
    videos,
    ...failure(render, change),
    edits: FINISH_IN_EDITS,
    items: [
      ...(music
        ? [
            music.title
              ? { label: 'Track', copy: music.title }
              : { label: 'Search for', copy: music.search },
          ]
        : []),
      ...(caption ? [{ label: 'Caption', copy: caption }] : []),
    ],
  };
}

/** What the render step says to do, by where the render stands. */
function renderDoes(view: MakeRender, versions: number): string {
  const each = versions > 1 ? `, one video for each of the ${versions} hooks` : '';
  switch (view.status) {
    case 'queued':
    case 'rendering':
      return `Approved. CMOKit is making your ${versions > 1 ? 'videos' : 'video'} now.`;
    case 'ready':
      return `${view.videos.length > 1 ? 'Watch each video here, then save the one to post' : 'Watch it here, then save it to post'}. Finish it in Edits if you like.`;
    case 'stale':
      return 'Your clips, text or voice changed since it was made. Make it again.';
    case 'failed':
      return `It did not render. ${view.error ?? reasonOf({ of: 'other' })}`;
    default:
      return view.can
        ? `CMOKit puts your clips, on-screen text and voice together${each}.`
        : `Once every clip is uploaded and the voiceover recorded, CMOKit puts them together with the on-screen text${each}.`;
  }
}

/**
 * The piece's steps, each with what it shows and whether it is done. A step with nothing to do is left
 * out. With the piece's upload page, the clips step links it. A Reel CMOKit makes (CNT-39) has the
 * clips uploaded and a render step in place of putting it together and making each hook's version;
 * print is what the render would be made from now, to tell a render made before a change.
 */
export function makeSteps(
  piece: Piece,
  upload?: string,
  maker: Maker = 'edits',
  print: string | null = null,
  sources: Source[] = [],
): MakeStep[] {
  const handoff = piece.handoff;
  const reel = piece.kind === 'reel';
  const cmokit = reel && maker === 'cmokit';
  const steps: Omit<MakeStep, 'done'>[] = [];
  const music = handoff?.music;

  // Every beat with media chosen for it, so the person sees which are ready and which are still to get.
  // A piece whose beats are all text cards has nothing to get.
  // On CMOKit's way, the upload page's card for each kept clip and the voiceover, which redo them.
  const change = cmokit ? changeOf(piece, upload) : null;
  const clips = clipBeats(piece, cmokit ? 'cmokit' : 'edits').map((b) => {
    const onCard = change?.beats.find((c) => c.beat === b.beat);
    return onCard?.clip && onCard.change ? { ...b, change: onCard.change } : b;
  });
  if (clips.some((b) => b.how !== 'card')) {
    const items: MakeItem[] = upload
      ? [{ label: 'Upload page', text: 'Upload clips from your phone, any size', open: upload }]
      : [];
    steps.push(
      cmokit
        ? {
            step: 'clips',
            title: 'Upload your clips',
            does: "Upload each beat's clip on the upload page, from your phone, in any order. CMOKit puts them together.",
            items,
            beats: clips,
          }
        : { step: 'clips', ...CLIPS[piece.kind], items, beats: clips },
    );
  }

  const screens = piece.beats.filter((b) => b.text || chosen(b));
  if (!cmokit && (screens.length || handoff?.cover)) {
    const items: MakeItem[] = [];
    for (const b of screens) {
      const pick = chosen(b);
      if (pick)
        items.push({
          label: `Beat ${b.beat}, use`,
          ...(isLink(pick.media)
            ? { text: shownAs(pick), open: pick.media }
            : { text: pick.media }),
        });
      if (b.text) items.push({ label: `Beat ${b.beat}, text`, copy: b.text });
    }
    if (handoff?.cover) items.push({ label: 'Cover text', copy: handoff.cover });
    steps.push({ step: 'build', ...BUILD[piece.kind], items });
  }

  if (cmokit && handoff?.script) {
    const plan = byBeat(piece, sources);
    const record = plan?.record.length ? plan.record : [];
    const uses = plan?.uses ?? null;
    const again = plan ? [] : reread(piece);
    const last = !again.length && !record.length ? newest(piece.voice) : null;
    const own = !!piece.voice?.takes.some((t) => !t.from);
    steps.push({
      step: 'voice',
      title: record.length ? `Record ${beatsLower(record)}` : 'Record the voiceover',
      does: record.length
        ? recordNow(record, uses, own)
        : again.length
          ? `${beatsNamed(again)} ${again.length === 1 ? 'says' : 'say'} something new, so record the voiceover again with the teleprompter.`
          : last
            ? 'Your recording is in. CMOKit puts it under the clips.'
            : `Record it${upload ? ' on the upload page' : ''} while you read the script. Or tap Done to make it without a voiceover.`,
      ...(again.length ? { reread: again } : {}),
      ...(record.length ? { record: { beats: record, uses, again: own } } : {}),
      ...(last && change?.voice?.change ? { again: change.voice.change } : {}),
      items: [
        { label: 'Script', copy: handoff.script },
        ...(last
          ? [
              {
                label: 'Your recording',
                text: 'Recorded on the upload page',
                open: last.link,
              },
            ]
          : upload
            ? [
                {
                  label: 'Upload page',
                  text: record.length
                    ? `Record ${beatsLower(record)} while you read it`
                    : 'Record it while you read the script',
                  open: cardLink(upload, 'voice'),
                },
              ]
            : []),
      ],
    });
  } else if (reel && handoff?.script) {
    const last = newest(piece.voice);
    steps.push({
      step: 'voice',
      title: 'Record the voiceover',
      does: last
        ? 'Open your recording and save it to your phone, then in Edits add it under the clips as the voiceover.'
        : `In Edits, open the teleprompter, paste the script and record the voiceover over the clips.${upload ? ' Or record it on the upload page.' : ''}`,
      items: [
        { label: 'Script', copy: handoff.script },
        ...(last
          ? [
              {
                label: 'Your recording',
                text: 'Recorded on the upload page',
                open: last.link,
              },
            ]
          : upload
            ? [
                {
                  label: 'Upload page',
                  text: 'Record it while you read the script',
                  open: cardLink(upload, 'voice'),
                },
              ]
            : []),
      ],
    });
  }

  const versions = Math.max(handoff?.hooks.length ?? 0, 1);
  if (cmokit) {
    // Made once every clip is in and the voiceover is recorded, or done without one.
    const voiced = !handoff?.script || !!stepDone(piece, 'voice', true, sources);
    const view = renderView(piece, clips.every((b) => b.ready) && voiced, print, change);
    steps.push({
      step: 'render',
      title: versions > 1 ? 'Make the videos' : 'Make the video',
      does: renderDoes(view, versions),
      items: [],
      render: view,
    });
  }

  // The track is optional: a quiet bed under the voice, or none when the voice carries the Reel. A Reel
  // CMOKit makes posts as it was made, so its track is added only when it is finished in Edits.
  if (!cmokit && reel && music) {
    const named = music.title
      ? `"${music.title}"${music.artist ? ` by ${music.artist}` : ''}`
      : null;
    steps.push({
      step: 'music',
      title: 'Add a track (optional)',
      does: named
        ? `Optional. A quiet track sets the pace under your voice. Search Instagram's audio for ${named}, save it and add it in Edits at about 10 to 20 percent. Skip it if your voice carries the Reel.`
        : "Optional. A quiet track sets the pace under your voice. Search Instagram's audio for these words, save one and add it in Edits at about 10 to 20 percent. Skip it if your voice carries the Reel.",
      items: [
        named
          ? { label: 'Track', copy: music.title! }
          : { label: 'Search for', copy: music.search },
      ],
      optional: true,
    });
  }

  if (!cmokit && reel && handoff && handoff.hooks.length > 1) {
    steps.push({
      step: 'hooks',
      title: 'Make a version for each hook',
      does: "Duplicate the project once for each other hook. In each copy, change the first screen's text and record its first 3 seconds again.",
      items: handoff.hooks.map((h, i) => ({
        label: `Hook ${i + 1}`,
        copy: h.text,
        ...(h.line ? { text: `Say: ${h.line}` } : {}),
      })),
    });
  }

  const link = piece.links.instagram ?? Object.values(piece.links)[0];
  const sticker: MakeItem[] = handoff?.story
    ? [
        ...(link ? [{ label: 'Link sticker', copy: link }] : []),
        { label: 'Sticker text', copy: handoff.story },
      ]
    : [];
  const posting: MakeItem[] = [
    ...(handoff?.caption ? [{ label: 'Caption', copy: handoff.caption }] : []),
    ...(handoff?.alt_text ?? []).map((alt, i, all) => ({
      label: all.length > 1 ? `Alt text, ${i + 1}` : 'Alt text',
      copy: alt,
    })),
    ...(handoff?.comment_word ? [{ label: 'Comment word', copy: handoff.comment_word }] : []),
  ];
  if (piece.kind === 'story') {
    steps.push({
      step: 'post',
      title: 'Post your Story',
      does: "Post it to your Story with a link sticker: paste the link, then the sticker's text.",
      items: [...sticker, ...posting],
    });
  } else {
    steps.push({
      step: 'post',
      title: 'Post it',
      does: cmokit
        ? 'Post the video as a Reel on Instagram, or from Edits if you finished it there, and paste the caption as it is here, since CMOKit finds the post by it. Tap Done once it is up.'
        : reel
          ? "Share it to Instagram from Edits, and paste the caption on Instagram's share screen as it is here, since CMOKit finds the post by it. Tap Done once it is up."
          : 'Post it on Instagram, and paste the caption and alt text on the share screen, the caption as it is here, since CMOKit finds the post by it. Tap Done once it is up.',
      items: posting,
    });
    if (sticker.length) {
      // Instagram's API can't reshare a post to a Story or add a link sticker (ADR-0028), so a posted
      // Reel opens in Instagram, where Share and the sticker are.
      const post = piece.kind === 'reel' ? postOf(piece)?.url : undefined;
      steps.push(
        post
          ? {
              step: 'story',
              title: 'Share it to your Story',
              does: "Open your Reel in Instagram, tap Share, then Add to story. Add a link sticker: paste the link, then the sticker's text.",
              items: [{ label: 'Open your Reel in Instagram', open: post }, ...sticker],
            }
          : {
              step: 'story',
              title: 'Share it to your Story',
              does: "Share the post to your Story and add a link sticker: paste the link, then the sticker's text.",
              items: sticker,
            },
      );
    }
  }

  return steps.map((s) => ({
    ...s,
    done: s.beats
      ? clipsDone(piece, s.beats)
      : s.render
        ? renderDone(piece, s.render)
        : stepDone(piece, s.step, cmokit, sources),
  }));
}

/**
 * When a step was marked done; CMOKit's way, the voiceover is done once it is recorded for the spoken
 * lines as they stand.
 */
function stepDone(
  piece: Piece,
  step: MakeStepId,
  cmokit: boolean,
  sources: Source[],
): string | null {
  if (cmokit && step === 'voice') {
    const left = byBeat(piece, sources)?.record ?? reread(piece);
    return piece.made.voice ?? (left.length ? null : (newest(piece.voice)?.at ?? null));
  }
  return piece.made[step] ?? null;
}

/**
 * The beats whose spoken line is not in the voiceover as it was recorded, so it is to be recorded again;
 * none before it is recorded, or for a recording that kept no script.
 */
export function reread(piece: Pick<Piece, 'voice' | 'beats'>): number[] {
  if (!piece.voice?.takes.length) return [];
  return piece.beats
    .filter((b) => !heard(piece.voice, { beat: b.beat, line: b.line }))
    .map((b) => b.beat);
}

/** The voice step's line for beats to record: the first beats of a Reel that takes the rest from another's recording, or what changed. */
function recordNow(
  beats: number[],
  uses: { title: string; beats: number[] } | null,
  own: boolean,
): string {
  if (uses && !own)
    return `Record ${beatsLower(beats)} with the teleprompter. ${beatsNamed(uses.beats)} ${uses.beats.length === 1 ? 'uses' : 'use'} your recording for ${uses.title}.`;
  return `${beatsNamed(beats)} ${beats.length === 1 ? 'says' : 'say'} something new. Record just ${beatsLower(beats)} with the teleprompter.`;
}

/** Beats as named in the middle of a sentence, as "beat 1". */
const beatsLower = (numbers: number[]) => beatsNamed(numbers).replace(/^B/, 'b');

/**
 * A Reel's voiceover beat by beat (ADR-0091), where every beat has a spoken line and seconds: as
 * voice.ts works it out from the Reel's paced beats; null where they aren't all paced.
 */
export function byBeat(piece: Pick<Piece, 'voice' | 'beats'>, sources: Source[]): ByBeat | null {
  const spoken = spokenBeats(piece);
  return spoken ? beatByBeat(piece.voice, spoken, sources) : null;
}

/** The render step is done once its videos are made from the clips, text and voice as they are. */
function renderDone(piece: Piece, view: MakeRender): string | null {
  return view.status === 'ready' ? (piece.render?.finished ?? null) : null;
}

/** The clips step is done once every beat is ready: when the last was marked Got it, or when the piece was approved. */
function clipsDone(piece: Piece, beats: MakeBeat[]): string | null {
  if (!beats.every((b) => b.ready)) return null;
  const marked = beats
    .map((b) => piece.captured[String(b.beat)])
    .filter((at): at is string => !!at)
    .sort();
  return marked.at(-1) ?? piece.approved?.at ?? piece.updated_at;
}

/** A linked clip as the build step names it. */
function shownAs(option: Option): string {
  if (recorded(option)) return 'The clip CMOKit recorded';
  return isUploadLink(option.media) ? 'The clip you uploaded' : option.media;
}

/** What the upload page shows for a piece (ADR-0059): each beat that takes a clip, and a Reel's voiceover. */
export interface Uploads {
  piece: { id: string; kind: Piece['kind']; title: string; status: Piece['status'] };
  /**
   * Each beat but a text card's, with what it shows, its on-screen text, the one instruction for getting
   * its clip, whether that is a screen recording, and the clip it has, if any. A screen recording's
   * instruction is only what to do while it records, null when the piece gives none, as the upload page
   * starts and stops the recording around it.
   */
  beats: {
    beat: number;
    need: string;
    text: string | null;
    does: string | null;
    screen: boolean;
    how: CaptureHow | null;
    open: string | null;
  }[];
  /**
   * A Reel's voiceover: its script, the newest recording kept, if any, and, where every beat has a
   * spoken line and seconds, each beat's number, line and seconds, for the teleprompter to keep to;
   * null for any other kind. Where it is put together beat by beat (ADR-0091), each beat as it stands,
   * the beats to record now, and the beats another Reel has since recorded again, with its title.
   */
  voice: {
    script: string | null;
    link: string | null;
    at: string | null;
    beats: PacedBeat[] | null;
    byBeat?: {
      heard: HeardBeat[];
      record: number[];
      newer: { title: string; beats: number[] } | null;
    };
  } | null;
  /** The question left for Claude from this page, still to answer: the card and what was asked. */
  left: { step: number | 'voice'; text: string; at: string } | null;
}

const KIND_NAMES: Record<Piece['kind'], string> = {
  reel: 'Reel',
  carousel: 'Carousel',
  photo: 'Photo post',
  story: 'Story',
};

/** A piece's name on its cards: its brief's title, or its kind and ID. */
const titleOf = (piece: Piece) => piece.brief?.title ?? `${KIND_NAMES[piece.kind]} ${piece.id}`;

/**
 * The paid test a piece is one of, as its make card shows it (ADR-0090), from the brand's pieces and the
 * piece's experiment's vehicle: none unless the experiment is a paid test of two pieces or more.
 */
export function testOf(
  piece: Piece,
  pieces: readonly Piece[],
  vehicle: string | undefined,
): Making['test'] {
  if (!piece.experiment || vehicle !== 'paid') return undefined;
  const mine = pieces.filter((p) => p.experiment === piece.experiment);
  const { pieces: planned, posted } = testPieces(mine);
  if (planned.length < 2 || !planned.includes(piece.id)) return undefined;
  const next = mine.find((p) => planned.includes(p.id) && !posted.includes(p.id));
  return {
    experiment: piece.experiment,
    posted: posted.length,
    of: planned.length,
    next: next ? titleOf(next) : null,
  };
}

/**
 * What Change shows for a Reel CMOKit makes: each beat with its on-screen text and the clip kept for it,
 * and the voiceover recorded, each with the upload page's card that changes it. A text card's text is
 * changed there too, on its beat.
 */
function changeOf(piece: Piece, upload?: string): MakeChange {
  const clips = new Map(clipBeats(piece, 'cmokit').map((b) => [b.beat, b]));
  // The upload page has a card for each beat that takes a clip, not for a text card.
  const onPage = new Set(uploads(piece).beats.map((b) => b.beat));
  const beats = piece.beats
    .filter((b) => b.text || clips.has(b.beat))
    .map((b) => {
      const clip = clips.get(b.beat);
      const kept =
        clip && (clip.how === 'uploaded' || clip.how === 'recorded') ? (clip.open ?? null) : null;
      return {
        beat: b.beat,
        text: b.text ?? null,
        clip: kept,
        change: upload && onPage.has(b.beat) ? cardLink(upload, b.beat) : null,
      };
    });
  return {
    beats,
    voice: piece.handoff?.script
      ? {
          link: newest(piece.voice)?.link ?? null,
          change: upload ? cardLink(upload, 'voice') : null,
        }
      : null,
  };
}

/** The upload page's voiceover card: what it reads, the newest recording, and, where CMOKit joins takes, each beat as it stands. */
function voiceView(piece: Piece, sources: Source[] | null): NonNullable<Uploads['voice']> {
  const last = newest(piece.voice);
  const plan = sources ? byBeat(piece, sources) : null;
  return {
    script: piece.handoff?.script ?? null,
    link: last?.link ?? null,
    at: last?.at ?? null,
    beats: spokenBeats(piece),
    ...(plan ? { byBeat: { heard: plan.heard, record: plan.record, newer: plan.newer } } : {}),
  };
}

/** The upload page's link opening on one card: a beat's, by its number, or the voiceover's. */
const cardLink = (upload: string, step: number | 'voice') =>
  `${upload}&${step === 'voice' ? 'step=voice' : `beat=${step}`}`;

/** A beat as the teleprompter keeps to it: its number, its spoken line and its seconds. */
export interface PacedBeat {
  beat: number;
  line: string;
  from: number;
  to: number;
}

/** Each beat's spoken line and seconds, in order, or null unless every beat has both. */
export function spokenBeats(piece: Pick<Piece, 'beats'>): PacedBeat[] | null {
  const beats = [...piece.beats].sort((a, b) => a.beat - b.beat);
  if (!beats.length) return null;
  const paced: PacedBeat[] = [];
  for (const b of beats) {
    const line = b.line?.trim();
    if (!line || !b.seconds || !(b.seconds.to > b.seconds.from)) return null;
    paced.push({ beat: b.beat, line, from: b.seconds.from, to: b.seconds.to });
  }
  return paced;
}

/**
 * A beat's instruction on the upload page when the piece gives none: how its clip is got, or none for a
 * screen recording, which the page starts and stops around what the beat shows.
 */
const fallback = (how: CaptureHow | undefined, screen: boolean): string | null =>
  screen ? null : TO_UPLOAD[how ?? 'own'];

/**
 * The upload page's view of a piece. sources are the other Reels of its experiment whose recordings its
 * voiceover can take, given where CMOKit puts its voiceover together beat by beat; none where it doesn't.
 */
export function uploads(piece: Piece, sources: Source[] | null = null): Uploads {
  return {
    piece: { id: piece.id, kind: piece.kind, title: titleOf(piece), status: piece.status },
    beats: uploadBeats(piece),
    voice: piece.kind === 'reel' ? voiceView(piece, sources) : null,
    left: piece.left ? { step: piece.left.step, text: piece.left.text, at: piece.left.at } : null,
  };
}

/** The upload page's beats: each but a text card's, with what it shows and the clip it has. */
function uploadBeats(piece: Piece): Uploads['beats'] {
  const beats: Uploads['beats'] = [];
  for (const b of piece.beats) {
    const pick = chosen(b);
    const how = pick ? capture(pick) : undefined;
    if (how?.how === 'card') continue;
    const has = how && (how.how === 'recorded' || how.how === 'uploaded') ? how : undefined;
    const screen = pick?.source === 'screen';
    beats.push({
      beat: b.beat,
      need: b.need ?? b.text ?? (pick && !isLink(pick.media) ? pick.media : `Beat ${b.beat}`),
      text: b.text,
      does: b.shot ?? fallback(how?.how, screen),
      screen,
      how: has?.how ?? null,
      open: has?.open ?? null,
    });
  }
  return beats;
}

/**
 * The make card's view of a piece, with the piece's upload page when there is one. maker is who makes
 * a Reel CMOKit can render, which the card can switch; none for any other piece. print is what its
 * render would be made from now; sources, the other Reels of its experiment whose recordings its
 * voiceover can take (ADR-0091).
 */
export function making(
  piece: Piece,
  upload?: string,
  maker?: Maker,
  print: string | null = null,
  sources: Source[] = [],
): Making {
  const steps = makeSteps(piece, upload, maker, print, sources);
  const found = postOf(piece);
  return {
    piece: {
      id: piece.id,
      kind: piece.kind,
      offer: piece.offer,
      experiment: piece.experiment,
      status: piece.status,
      posted: piece.posts.at(-1)?.at ?? null,
      post: found ? { link: found.url!, cover: found.cover ?? null } : null,
      title: titleOf(piece),
    },
    ...(maker === 'cmokit' && piece.kind === 'reel' ? { change: changeOf(piece, upload) } : {}),
    ...replacing(piece, steps),
    steps,
    next: steps.find((s) => !s.done)?.step ?? null,
    ...(upload ? { upload } : {}),
    ...(maker ? { maker } : {}),
    ...(piece.left
      ? {
          left: {
            step: piece.left.step,
            text: piece.left.text,
            at: piece.left.at,
            ...(upload ? { back: cardLink(upload, piece.left.step) } : {}),
          },
        }
      : {}),
  };
}
