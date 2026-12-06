// The moments the recorder can play (ADR-0058), by name, and whether each shows one piece, named after
// it, as `brief pd7w0pgrci`. A beat's screen option asks for one as `moment: <name>[ <piece>]`; how
// each is played is in moments.ts. Kept apart from it so the run script loads no browser.

export const CATALOG = { status: false, plan: false, setup: false, brand: false, brief: true, make: true, boost: true } as const;
export type MomentName = keyof typeof CATALOG;

/** One clip to record: the beat it is for, the moment, and the file it is kept as. */
export interface ClipRequest {
  beat: number;
  moment: string;
  file: string;
}

/** What is wrong with a moment as asked for, or undefined when the catalog plays it. */
export function momentProblem(moment: string): string | undefined {
  const [name, record] = moment.split(' ');
  if (!(name in CATALOG)) return `${name} is not a moment the recorder knows; it knows ${Object.keys(CATALOG).join(', ')}`;
  const needs = CATALOG[name as MomentName];
  if (needs && !record) return `${name} needs the piece it shows, as ${name} <piece>`;
  if (!needs && record) return `${name} shows no one piece, so it takes nothing after its name`;
  return undefined;
}
