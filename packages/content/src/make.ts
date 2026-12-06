// The steps to make and post an approved piece (CNT-17, ADR-0028), worked out from what the piece
// holds, the same every time: the make card lists them in order and shows one at a time, starting with
// each beat's clip and whether it is ready, and where Claude shows no card
// the skill gives the same steps one message at a time. Nothing here is written by the model at the
// moment of posting: every value to paste was saved on the piece when it was drafted and approved.

import type { Piece } from './customer.ts';

/** Each step a piece can have, in the order they come: the clips first, the optional track under the voice. */
export const MAKE_STEPS = ['clips', 'build', 'voice', 'music', 'hooks', 'post', 'story'] as const;
export type MakeStepId = (typeof MAKE_STEPS)[number];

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
 * How a beat's clip is got: recorded by CMOKit, waiting for CMOKit's recorder, screen recorded or
 * filmed on the person's phone, theirs or stock, or a text card made in Edits.
 */
export type CaptureHow = 'recorded' | 'waiting' | 'screen' | 'film' | 'own' | 'stock' | 'card';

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
}

export interface MakeStep {
  step: MakeStepId;
  title: string;
  /** What to do, in a sentence or two. */
  does: string;
  items: MakeItem[];
  /** On the clips step, each beat with its clip; the step is done once every one is ready. */
  beats?: MakeBeat[];
  /** A step the person may skip, which Skip finishes as Done does. */
  optional?: true;
  /** When the person marked it done, or null; on the clips step, when its last beat was ready. */
  done: string | null;
}

/** What the make card shows: the piece, its steps, and the first one not done. */
export interface Making {
  piece: {
    id: string; kind: Piece['kind']; offer: string; experiment: string | null; status: Piece['status']; posted: string | null;
    /** The post CMOKit found on the brand's Instagram account, with Instagram's address for its cover, or null. */
    post: { link: string; cover: string | null } | null;
  };
  steps: MakeStep[];
  next: MakeStepId | null;
}

const BUILD: Record<Piece['kind'], { title: string; does: string }> = {
  reel: { title: 'Put it together in Edits', does: 'In Edits, add each beat\'s clip in order and give it its on-screen text. Copy each text from here.' },
  carousel: { title: 'Make the slides', does: 'Make each slide with its text, in order, in your design system\'s look. Copy each text from here.' },
  photo: { title: 'Make the image', does: 'Make the image with its text, in your design system\'s look. Copy the text from here.' },
  story: { title: 'Make the frames', does: 'Make each frame with its text, in order. Copy each text from here.' },
};

const isLink = (value: string) => /^https:\/\/\S+$/.test(value);

type Option = Piece['beats'][number]['options'][number];

/** A clip CMOKit recorded (ADR-0058): a screen recording whose media is the clip's link. */
const recorded = (option: Option) => option.source === 'screen' && isLink(option.media);

/**
 * The media a beat will use: its pick, or, before anything is picked, a clip CMOKit recorded for it,
 * or else its first option not dropped.
 */
export const chosen = (beat: Piece['beats'][number]) =>
  beat.options.find((o) => o.state === 'picked')
  ?? beat.options.find((o) => o.state === 'option' && recorded(o))
  ?? beat.options.find((o) => o.state === 'option');

/** How the chosen option's clip is got, and what to do for it. */
function capture(option: Option): Pick<MakeBeat, 'how' | 'does' | 'open'> {
  const open = isLink(option.media) ? { open: option.media } : {};
  switch (option.source) {
    case 'screen':
      if (recorded(option)) return { how: 'recorded', does: 'Recorded by CMOKit. Open it and save it to your phone.', ...open };
      if (/^moment:/.test(option.media)) return { how: 'waiting', does: 'CMOKit records this. Or screen record it on your phone.' };
      return { how: 'screen', does: 'Screen record it on your phone.' };
    case 'film': return { how: 'film', does: 'Film it on your phone, held upright.' };
    case 'stock': return { how: 'stock', does: open.open ? 'Open the stock clip and save it to your phone.' : 'Find the stock clip and save it to your phone.', ...open };
    case 'card': return { how: 'card', does: 'A text card, made in Edits in the next step.' };
    default: return { how: 'own', does: open.open ? 'Open it and save it to your phone.' : 'Use yours, from your camera roll.', ...open };
  }
}

const CLIPS: Record<Piece['kind'], { title: string; does: string }> = {
  reel: { title: 'Get your clips', does: 'Get each beat\'s clip onto your phone, in any order. Tap Got it on each as you go.' },
  story: { title: 'Get your clips', does: 'Get each frame\'s clip onto your phone, in any order. Tap Got it on each as you go.' },
  carousel: { title: 'Get your images', does: 'Get each slide\'s image onto your phone, in any order. Tap Got it on each as you go.' },
  photo: { title: 'Get your images', does: 'Get each image onto your phone. Tap Got it on each as you go.' },
};

/** Each beat with media chosen for it, how its clip is got, and whether it is ready. */
export function clipBeats(piece: Piece): MakeBeat[] {
  const beats: MakeBeat[] = [];
  for (const b of piece.beats) {
    const pick = chosen(b);
    if (!pick) continue;
    const how = capture(pick);
    const ready = how.how === 'recorded' || how.how === 'card' || !!piece.captured[String(b.beat)];
    beats.push({ beat: b.beat, need: b.need ?? pick.media, ...how, ready });
  }
  return beats;
}

/** The piece's steps, each with what it shows and whether it is done. A step with nothing to do is left out. */
export function makeSteps(piece: Piece): MakeStep[] {
  const handoff = piece.handoff;
  const reel = piece.kind === 'reel';
  const steps: Omit<MakeStep, 'done'>[] = [];
  const music = handoff?.music;

  // Every beat with media chosen for it, so the person sees which are ready and which are still to get.
  // A piece whose beats are all text cards has nothing to get.
  const clips = clipBeats(piece);
  if (clips.some((b) => b.how !== 'card')) {
    steps.push({ step: 'clips', ...CLIPS[piece.kind], items: [], beats: clips });
  }

  const screens = piece.beats.filter((b) => b.text || chosen(b));
  if (screens.length || handoff?.cover) {
    const items: MakeItem[] = [];
    for (const b of screens) {
      const pick = chosen(b);
      if (pick) items.push({ label: `Beat ${b.beat}, use`, ...(isLink(pick.media) ? { text: recorded(pick) ? 'The clip CMOKit recorded' : pick.media, open: pick.media } : { text: pick.media }) });
      if (b.text) items.push({ label: `Beat ${b.beat}, text`, copy: b.text });
    }
    if (handoff?.cover) items.push({ label: 'Cover text', copy: handoff.cover });
    steps.push({ step: 'build', ...BUILD[piece.kind], items });
  }

  if (reel && handoff?.script) {
    steps.push({
      step: 'voice',
      title: 'Record the voiceover',
      does: 'In Edits, open the teleprompter, paste the script and record the voiceover over the clips.',
      items: [{ label: 'Script', copy: handoff.script }],
    });
  }

  // The track is optional: a quiet bed under the voice, or none when the voice carries the Reel.
  if (reel && music) {
    const named = music.title ? `"${music.title}"${music.artist ? ` by ${music.artist}` : ''}` : null;
    steps.push({
      step: 'music',
      title: 'Add a track (optional)',
      does: named
        ? `Optional. A quiet track sets the pace under your voice. Search Instagram's audio for ${named}, save it and add it in Edits at about 10 to 20 percent. Skip it if your voice carries the Reel.`
        : 'Optional. A quiet track sets the pace under your voice. Search Instagram\'s audio for these words, save one and add it in Edits at about 10 to 20 percent. Skip it if your voice carries the Reel.',
      items: [named ? { label: 'Track', copy: music.title! } : { label: 'Search for', copy: music.search }],
      optional: true,
    });
  }

  if (reel && handoff && handoff.hooks.length > 1) {
    steps.push({
      step: 'hooks',
      title: 'Make a version for each hook',
      does: 'Duplicate the project once for each other hook. In each copy, change the first screen\'s text and record its first 3 seconds again.',
      items: handoff.hooks.map((h, i) => ({ label: `Hook ${i + 1}`, copy: h.text, ...(h.line ? { text: `Say: ${h.line}` } : {}) })),
    });
  }

  const link = piece.links.instagram ?? Object.values(piece.links)[0];
  const sticker: MakeItem[] = handoff?.story ? [
    ...(link ? [{ label: 'Link sticker', copy: link }] : []),
    { label: 'Sticker text', copy: handoff.story },
  ] : [];
  const posting: MakeItem[] = [
    ...(handoff?.caption ? [{ label: 'Caption', copy: handoff.caption }] : []),
    ...(handoff?.alt_text ?? []).map((alt, i, all) => ({ label: all.length > 1 ? `Alt text, ${i + 1}` : 'Alt text', copy: alt })),
    ...(handoff?.comment_word ? [{ label: 'Comment word', copy: handoff.comment_word }] : []),
  ];
  if (piece.kind === 'story') {
    steps.push({ step: 'post', title: 'Post your Story', does: 'Post it to your Story with a link sticker: paste the link, then the sticker\'s text.', items: [...sticker, ...posting] });
  } else {
    steps.push({
      step: 'post',
      title: 'Post it',
      does: reel
        ? 'Share it to Instagram from Edits, and paste the caption on Instagram\'s share screen as it is here, since CMOKit finds the post by it. Tap Done once it is up.'
        : 'Post it on Instagram, and paste the caption and alt text on the share screen, the caption as it is here, since CMOKit finds the post by it. Tap Done once it is up.',
      items: posting,
    });
    if (sticker.length) {
      steps.push({ step: 'story', title: 'Share it to your Story', does: 'Share the post to your Story and add a link sticker: paste the link, then the sticker\'s text.', items: sticker });
    }
  }

  return steps.map((s) => ({ ...s, done: s.beats ? clipsDone(piece, s.beats) : piece.made[s.step] ?? null }));
}

/** The clips step is done once every beat is ready: when the last was marked Got it, or when the piece was approved. */
function clipsDone(piece: Piece, beats: MakeBeat[]): string | null {
  if (!beats.every((b) => b.ready)) return null;
  const marked = beats.map((b) => piece.captured[String(b.beat)]).filter((at): at is string => !!at).sort();
  return marked.at(-1) ?? piece.approved?.at ?? piece.updated_at;
}

/** The make card's view of a piece. */
export function making(piece: Piece): Making {
  const steps = makeSteps(piece);
  const found = piece.posts.findLast((p) => p.platform === 'instagram' && p.url);
  return {
    piece: {
      id: piece.id, kind: piece.kind, offer: piece.offer, experiment: piece.experiment, status: piece.status,
      posted: piece.posts.at(-1)?.at ?? null,
      post: found ? { link: found.url!, cover: found.cover ?? null } : null,
    },
    steps,
    next: steps.find((s) => !s.done)?.step ?? null,
  };
}
