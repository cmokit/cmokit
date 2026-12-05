// The steps to make and post an approved piece (CNT-17, ADR-0028), worked out from what the piece
// holds, the same every time: the make card shows them one at a time, and where Claude shows no card
// the skill gives the same steps one message at a time. Nothing here is written by the model at the
// moment of posting: every value to paste was saved on the piece when it was drafted and approved.

import type { Piece } from './customer.ts';

/** Each step a piece can have, in the order they come. */
export const MAKE_STEPS = ['track', 'film', 'build', 'voice', 'music', 'hooks', 'post', 'story'] as const;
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

export interface MakeStep {
  step: MakeStepId;
  title: string;
  /** What to do, in a sentence or two. */
  does: string;
  items: MakeItem[];
  /** When the person marked it done, or null. */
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

/** The media a beat will use: its pick, or, before anything is picked, its first option not dropped. */
const chosen = (beat: Piece['beats'][number]) =>
  beat.options.find((o) => o.state === 'picked') ?? beat.options.find((o) => o.state === 'option');

/** The piece's steps, each with what it shows and whether it is done. A step with nothing to do is left out. */
export function makeSteps(piece: Piece): MakeStep[] {
  const handoff = piece.handoff;
  const reel = piece.kind === 'reel';
  const steps: Omit<MakeStep, 'done'>[] = [];
  const music = handoff?.music;

  if (reel && music) {
    const named = music.title ? `"${music.title}"${music.artist ? ` by ${music.artist}` : ''}` : null;
    steps.push({
      step: 'track',
      title: 'Find the track',
      does: named
        ? `In Instagram, search the audio for ${named} and tap Save, so you can add it in Edits.`
        : 'In Instagram, search the audio for these words, pick a track and tap Save, so you can add it in Edits.',
      items: [named ? { label: 'Track', copy: music.title! } : { label: 'Search for', copy: music.search }],
    });
  }

  // Only what is still to be filmed: a beat whose chosen media is to film, picked or not yet.
  const toFilm = piece.beats.filter((b) => chosen(b)?.source === 'film');
  if (toFilm.length) {
    steps.push({
      step: 'film',
      title: 'Film what is still to film',
      does: 'Film each of these on your phone, held upright.',
      items: toFilm.map((b) => ({ label: `Beat ${b.beat}`, text: b.need ?? chosen(b)!.media })),
    });
  }

  const screens = piece.beats.filter((b) => b.text || chosen(b));
  if (screens.length || handoff?.cover) {
    const items: MakeItem[] = [];
    for (const b of screens) {
      const pick = chosen(b);
      if (pick) items.push({ label: `Beat ${b.beat}, use`, ...(isLink(pick.media) ? { text: pick.media, open: pick.media } : { text: pick.media }) });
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

  if (reel && music) {
    steps.push({ step: 'music', title: 'Add the track', does: 'In Edits, add the track you saved, low under the voice.', items: [] });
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

  return steps.map((s) => ({ ...s, done: piece.made[s.step] ?? null }));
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
