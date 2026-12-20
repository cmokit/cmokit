// The moments the recorder can play (ADR-0058), by name, and whether each shows one piece, named after
// it, as `brief pd7w0pgrci`. A beat's screen option asks for one as `moment: <name>[ <piece>]`; how
// each is played is in moments.ts. Kept apart from it so the run script loads no browser.

import type { Example } from '../../packages/content/src/index.ts';
import type { Chat } from './chat.ts';

export const CATALOG = {
  status: false,
  plan: false,
  setup: false,
  brand: false,
  brief: true,
  make: true,
  boost: true,
  boosts: true,
  question: false,
  ask: false,
  answer: false,
  stock: false,
} as const;
export type MomentName = keyof typeof CATALOG;

/** The moments that replay the conversation the beat keeps as its chat, rather than showing a card. */
export const CHATS: MomentName[] = ['question', 'ask', 'answer'];
/** The moments cut from the beat's own stock clips with ffmpeg, with no browser. */
export const CUT: MomentName[] = ['stock'];

/** One clip to record: the beat it is for, the moment, and the file it is kept as. */
export interface ClipRequest {
  beat: number;
  moment: string;
  file: string;
  /** The conversation a chat moment replays: the beat's own. */
  chat?: Chat;
  /** The week the plan moment shows: the piece's own, so the clip shows the plan it is part of. */
  week?: string;
  /** The made-up records the moment shows in place of the brand's own: the beat's own example. */
  example?: Example;
  /** How long the beat runs, so the clip lasts at least as long. */
  seconds?: number;
}

/** The moments that show the beat's example in place of the brand's records, and need one. */
export const EXAMPLES: MomentName[] = ['boosts'];

/** What is wrong with a moment as asked for, or undefined when the catalog plays it. */
export function momentProblem(moment: string): string | undefined {
  const [name = '', record] = moment.split(' ');
  if (!(name in CATALOG))
    return `${name} is not a moment the recorder knows; it knows ${Object.keys(CATALOG).join(', ')}`;
  const needs = CATALOG[name as MomentName];
  if (needs && !record) return `${name} needs the piece it shows, as ${name} <piece>`;
  if (!needs && record) return `${name} shows no one piece, so it takes nothing after its name`;
  return undefined;
}
