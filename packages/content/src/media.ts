/**
 * Marketing clips (ADR-0058): a beat's screen option names a moment of a card, the recorder plays it
 * against a copy of the brand on CI's local stack, and the clip is kept in the media store, linked
 * from the option, for the brand's users to save to their phone.
 */

/** Where a brand's clips are kept, one object each, keyed `<brand>/<piece>/<file>`. */
export interface MediaStore {
  put(key: string, value: ArrayBuffer, options?: { httpMetadata?: { contentType?: string } }): Promise<unknown>;
  get(key: string): Promise<{ body: ReadableStream; size: number } | null>;
  list(options: { prefix: string; cursor?: string }): Promise<{ objects: { key: string }[]; truncated: boolean; cursor?: string }>;
  delete(keys: string | string[]): Promise<void>;
}

/** A moment as a screen option asks for it: a name from the catalog, and the record it shows when it needs one. */
const ASKED = /^moment: ([a-z]+)(?: ([a-z0-9][a-z0-9-]{0,39}))?$/;
/** A moment as the recorder and the clip action name it: the same, without `moment: `. */
const MOMENT = /^([a-z]+)(?: ([a-z0-9][a-z0-9-]{0,39}))?$/;
/** A clip's file: its beat, then its moment, with an underscore before the record. */
const FILE = /^([1-9][0-9]{0,2})-([a-z]+)(?:_([a-z0-9][a-z0-9-]{0,39}))?\.mp4$/;
const SLUG = /^[a-z0-9][a-z0-9-]{0,62}$/;
const PIECE = /^[a-z0-9]{1,40}$/;
/** A clip's address on the account page. */
const PATH = /^\/media\/([a-z0-9][a-z0-9-]{0,62})\/([a-z0-9]{1,40})\/([^/]+)$/;

/** The moment an option's media asks for, as `brief pd7w0pgrci`, or undefined when it asks for none. */
export function askedMoment(media: string): string | undefined {
  const match = media.match(ASKED);
  return match ? (match[2] ? `${match[1]} ${match[2]}` : match[1]) : undefined;
}

/** Whether a moment is written as one: a name, and a record after a space when it needs one. */
export function isMoment(moment: string): boolean {
  return MOMENT.test(moment);
}

/** The file a beat's clip of a moment is kept as, such as `3-brief_pd7w0pgrci.mp4`. */
export function clipFile(beat: number, moment: string): string {
  const match = moment.match(MOMENT);
  if (!match || !Number.isInteger(beat) || beat < 1 || beat > 999) throw new Error(`No clip file for beat ${beat} and moment ${moment}.`);
  return `${beat}-${match[1]}${match[2] ? `_${match[2]}` : ''}.mp4`;
}

/** The beat and moment a clip's file was made for, or undefined for a file that is not a clip's. */
export function clipOf(file: string): { beat: number; moment: string } | undefined {
  const match = file.match(FILE);
  return match ? { beat: Number(match[1]), moment: match[3] ? `${match[2]} ${match[3]}` : match[2] } : undefined;
}

/** A clip's key in the media store. */
export function clipKey(brand: string, piece: string, file: string): string {
  if (!SLUG.test(brand) || !PIECE.test(piece) || !clipOf(file)) throw new Error(`No clip key for ${brand}, ${piece} and ${file}.`);
  return `${brand}/${piece}/${file}`;
}

/** A clip's link on the account page, which serves it to the brand's users. */
export function clipLink(origin: string, key: string): string {
  return `${origin}/media/${key}`;
}

/** The key an account page path names, or undefined for a path that is not a clip's. */
export function clipPath(pathname: string): { brand: string; key: string } | undefined {
  const match = pathname.match(PATH);
  if (!match || !clipOf(match[3])) return undefined;
  return { brand: match[1], key: `${match[1]}/${match[2]}/${match[3]}` };
}

/** The file a link to one of CMOKit's clips names, for a re-run to record it again, or undefined for any other link. */
export function linkedClip(media: string, origin: string): { piece: string; file: string } | undefined {
  if (!media.startsWith(`${origin}/media/`)) return undefined;
  const path = clipPath(media.slice(origin.length));
  if (!path) return undefined;
  const [, piece, file] = path.key.split('/');
  return { piece, file };
}

/** Deletes every clip of a brand (ADR-0053). Safe to repeat. */
export async function eraseClips(store: MediaStore, brand: string): Promise<number> {
  if (!SLUG.test(brand)) throw new Error(`${brand} is not a brand.`);
  let deleted = 0;
  let cursor: string | undefined;
  do {
    const page = await store.list({ prefix: `${brand}/`, ...(cursor ? { cursor } : {}) });
    const keys = page.objects.map((o) => o.key);
    if (keys.length) await store.delete(keys);
    deleted += keys.length;
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  return deleted;
}
