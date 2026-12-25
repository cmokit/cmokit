/**
 * Marketing clips (ADR-0058): a beat's screen option names a moment of a card, the recorder plays it
 * against a copy of the brand on CI's local stack, and the clip is kept in the media store, linked
 * from the option, for the brand's users to save to their phone. Beside them, a brand's user uploads
 * a beat's clip and a Reel's voiceover from their phone on the upload page, in parts (ADR-0059), and
 * CMOKit keeps the video it renders of a Reel, one for each hook (ADR-0060).
 */

/** Where a brand's clips are kept, one object each, keyed `<brand>/<piece>/<file>`. */
export interface MediaStore {
  put(
    key: string,
    value: ArrayBuffer | ReadableStream,
    options?: { httpMetadata?: { contentType?: string } },
  ): Promise<unknown>;
  /** The object, or with `range` only those bytes of it, `size` still the whole object's, as R2's get. */
  get(
    key: string,
    options?: { range?: ByteRange },
  ): Promise<{
    body: ReadableStream;
    size: number;
    httpMetadata?: { contentType?: string };
  } | null>;
  list(options: {
    prefix: string;
    cursor?: string;
  }): Promise<{ objects: { key: string }[]; truncated: boolean; cursor?: string }>;
  delete(keys: string | string[]): Promise<void>;
  /** Starts an upload in parts, as R2's multipart upload, for a file too big for one request. */
  createMultipartUpload(
    key: string,
    options?: { httpMetadata?: { contentType?: string } },
  ): Promise<MultipartUpload>;
  /** An upload in parts already started, by its key and upload ID. */
  resumeMultipartUpload(key: string, uploadId: string): MultipartUpload;
}

/** Some of an object's bytes: from an offset, as many as `length` or to its end, or its last `suffix` bytes, as R2's range. */
export type ByteRange = { offset: number; length?: number } | { suffix: number };

/** One upload in parts: every part but the last is the same size, and completing it keeps the object. */
export interface MultipartUpload {
  readonly key: string;
  readonly uploadId: string;
  uploadPart(partNumber: number, value: ArrayBuffer): Promise<UploadedPart>;
  complete(parts: UploadedPart[]): Promise<unknown>;
  abort(): Promise<void>;
}

interface UploadedPart {
  partNumber: number;
  etag: string;
}

/** The size of each part of an upload but the last: well under a request's limit, and over R2's 5 MiB least part. */
export const UPLOAD_PART = 10 * 1024 * 1024;
/** The largest clip a person uploads: a minute or more of 4K from a phone. */
export const MAX_CLIP = 1024 * 1024 * 1024;
/** The largest voiceover a person uploads. */
export const MAX_VOICE = 100 * 1024 * 1024;

/** The types a person's clip is kept as, by the file's ending. */
const CLIP_TYPES: Record<string, string> = {
  'video/mp4': 'mp4',
  'video/quicktime': 'mov',
  'video/webm': 'webm',
};
/** The types a person's voiceover is kept as, by the file's ending; a phone's recorder may label an audio-only file video. */
const VOICE_TYPES: Record<string, string> = {
  'audio/mp4': 'm4a',
  'audio/x-m4a': 'm4a',
  'audio/aac': 'aac',
  'audio/mpeg': 'mp3',
  'audio/webm': 'weba',
  'audio/ogg': 'ogg',
  'audio/wav': 'wav',
  'audio/x-wav': 'wav',
  'video/mp4': 'm4a',
};
const ENDINGS: Record<string, string> = {
  mp4: 'video/mp4',
  mov: 'video/quicktime',
  webm: 'video/webm',
  m4a: 'audio/mp4',
  aac: 'audio/aac',
  mp3: 'audio/mpeg',
  weba: 'audio/webm',
  ogg: 'audio/ogg',
  wav: 'audio/wav',
};
/**
 * A person's upload: a beat's clip as `up-<beat>`, or the voiceover, then the upload's own name, so a
 * new upload never overwrites the file still in use until it replaces it.
 */
const UPLOAD =
  /^(?:up-([1-9][0-9]{0,2})|voice)-([a-z0-9]{8})\.(mp4|mov|webm|m4a|aac|mp3|weba|ogg|wav)$/;
/** An upload's own name. */
const NAME = /^[a-z0-9]{8}$/;
/** A Reel's video CMOKit rendered (ADR-0060): its hook, then the render's own name. */
const RENDERED = /^render-([1-9][0-9]?)-([a-z0-9]{8})\.mp4$/;

/** A moment as a screen option asks for it: a name from the catalog, and the record it shows when it needs one. */
const ASKED = /^moment: ([a-z]+)(?: ([a-z0-9][a-z0-9-]{0,39}))?$/;
/** A moment as the recorder and the clip action name it: the same, without `moment: `. */
const MOMENT = /^([a-z]+)(?: ([a-z0-9][a-z0-9-]{0,39}))?$/;
/**
 * A clip's file: its beat, then its moment, with an underscore before the record, then the recording's own
 * name after a dot, so each recording is a file of its own. A file kept before recordings had names has none.
 */
const FILE = /^([1-9][0-9]{0,2})-([a-z]+)(?:_([a-z0-9][a-z0-9-]{0,39}))?(?:\.([a-z0-9]{8}))?\.mp4$/;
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

/**
 * The file one recording of a beat's moment is kept as, such as `3-brief_pd7w0pgrci.k2f9x0aa.mp4`, with
 * the recording's own name, eight letters and digits; without one, such as `3-brief_pd7w0pgrci.mp4`, it
 * names the beat and moment only, as a run names its clip before the server keeps it.
 */
export function clipFile(beat: number, moment: string, name?: string): string {
  const match = moment.match(MOMENT);
  if (!match || !Number.isInteger(beat) || beat < 1 || beat > 999)
    throw new Error(`No clip file for beat ${beat} and moment ${moment}.`);
  if (name !== undefined && !NAME.test(name)) throw new Error(`${name} is not a recording's name.`);
  return `${beat}-${match[1]}${match[2] ? `_${match[2]}` : ''}${name ? `.${name}` : ''}.mp4`;
}

/** The beat and moment a clip's file was made for, or undefined for a file that is not a clip's. */
export function clipOf(file: string): { beat: number; moment: string } | undefined {
  const match = file.match(FILE);
  if (!match) return undefined;
  const [, beat, moment = '', variant] = match;
  return { beat: Number(beat), moment: variant ? `${moment} ${variant}` : moment };
}

/** A clip's key in the media store. */
export function clipKey(brand: string, piece: string, file: string): string {
  if (!SLUG.test(brand) || !PIECE.test(piece) || !clipOf(file))
    throw new Error(`No clip key for ${brand}, ${piece} and ${file}.`);
  return `${brand}/${piece}/${file}`;
}

/** A clip's link on the account page, which serves it to the brand's users. */
export function clipLink(origin: string, key: string): string {
  return `${origin}/media/${key}`;
}

/** The key an account page path names, or undefined for a path that is not a clip's or an upload's. */
export function clipPath(pathname: string): { brand: string; key: string } | undefined {
  const match = pathname.match(PATH);
  if (!match) return undefined;
  const [, brand = '', piece, file = ''] = match;
  if (!(clipOf(file) || uploadOf(file) || renderOf(file))) return undefined;
  return { brand, key: `${brand}/${piece}/${file}` };
}

/** What a person uploads: a beat's clip, or the piece's voiceover. */
export type UploadFor = { beat: number } | { voice: true };

/**
 * The file a person's upload is kept as, such as `up-3-k2f9x0aa.mov`, from the type their phone gives
 * it (its parameters dropped) and the upload's own name, eight letters and digits; undefined for a
 * type not kept: a beat takes a video, the voiceover a recording.
 */
export function uploadFile(target: UploadFor, type: string, name: string): string | undefined {
  if (!NAME.test(name)) return undefined;
  const plain = type.split(';')[0]!.trim().toLowerCase();
  if ('voice' in target)
    return VOICE_TYPES[plain] ? `voice-${name}.${VOICE_TYPES[plain]}` : undefined;
  if (!Number.isInteger(target.beat) || target.beat < 1 || target.beat > 999) return undefined;
  return CLIP_TYPES[plain] ? `up-${target.beat}-${name}.${CLIP_TYPES[plain]}` : undefined;
}

/** A new upload's own name, at random. */
export function uploadName(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return [...bytes].map((b) => '0123456789abcdefghijklmnopqrstuvwxyz'[b % 36]).join('');
}

/** What an upload's file is for, or undefined for a file that is not an upload's. */
export function uploadOf(file: string): UploadFor | undefined {
  const match = file.match(UPLOAD);
  if (!match) return undefined;
  return match[1] ? { beat: Number(match[1]) } : { voice: true };
}

/** An upload's key in the media store. */
export function uploadKey(brand: string, piece: string, file: string): string {
  if (!SLUG.test(brand) || !PIECE.test(piece) || !uploadOf(file))
    throw new Error(`No upload key for ${brand}, ${piece} and ${file}.`);
  return `${brand}/${piece}/${file}`;
}

/** The hook a rendered video's file was made for, or undefined for a file that is not a render's. */
function renderOf(file: string): { hook: number } | undefined {
  const match = file.match(RENDERED);
  return match ? { hook: Number(match[1]) } : undefined;
}

/** A rendered video's key in the media store, such as `acme/p1/render-2-k2f9x0aa.mp4`. */
export function renderKey(brand: string, piece: string, hook: number, name: string): string {
  const file = `render-${hook}-${name}.mp4`;
  if (!SLUG.test(brand) || !PIECE.test(piece) || !NAME.test(name) || !renderOf(file))
    throw new Error(`No render key for ${brand}, ${piece} and hook ${hook}.`);
  return `${brand}/${piece}/${file}`;
}

/** The key a link to one of a brand's kept files names, on any account page's origin, or undefined for any other link. */
export function keyOfLink(link: string): string | undefined {
  const match = link.match(/^https?:\/\/[^/\s]+(\/media\/[^?#\s]+)$/);
  return match ? clipPath(match[1]!)?.key : undefined;
}

/**
 * Keeps a stream of unknown length in the store, as one object when it is small and in parts of
 * UPLOAD_PART when it is not, so no more than a part is held in memory at once. Answers its size.
 */
export async function putStream(
  store: MediaStore,
  key: string,
  stream: ReadableStream<Uint8Array>,
  contentType: string,
): Promise<number> {
  const reader = stream.getReader();
  let held: Uint8Array[] = [];
  let heldBytes = 0;
  let total = 0;
  let upload: MultipartUpload | undefined;
  const parts: UploadedPart[] = [];
  const take = (bytes: number): ArrayBuffer => {
    const out = new Uint8Array(bytes);
    let at = 0;
    while (at < bytes) {
      const chunk = held[0]!;
      const need = Math.min(chunk.byteLength, bytes - at);
      out.set(chunk.subarray(0, need), at);
      at += need;
      if (need === chunk.byteLength) held.shift();
      else held[0] = chunk.subarray(need);
    }
    heldBytes -= bytes;
    return out.buffer;
  };
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      held.push(value);
      heldBytes += value.byteLength;
      total += value.byteLength;
      while (heldBytes >= UPLOAD_PART) {
        upload ??= await store.createMultipartUpload(key, { httpMetadata: { contentType } });
        parts.push(await upload.uploadPart(parts.length + 1, take(UPLOAD_PART)));
      }
    }
    if (!upload) {
      await store.put(key, take(heldBytes), { httpMetadata: { contentType } });
      return total;
    }
    if (heldBytes > 0) parts.push(await upload.uploadPart(parts.length + 1, take(heldBytes)));
    await upload.complete(parts);
    return total;
  } catch (error) {
    await upload?.abort().catch(() => undefined);
    await reader.cancel().catch(() => undefined);
    throw error;
  } finally {
    held = [];
  }
}

/** The type a kept file is served as, from its ending. */
export function mediaType(key: string): string {
  return ENDINGS[key.slice(key.lastIndexOf('.') + 1)] ?? 'application/octet-stream';
}

/** Whether a beat's media is the link to a clip a person uploaded, on any account page's origin, https or (on a local stack) http. */
export function isUploadLink(media: string): boolean {
  const match = media.match(/^https?:\/\/[^/\s]+(\/media\/[^?#\s]+)$/);
  const path = match ? clipPath(match[1]!) : undefined;
  return path !== undefined && 'beat' in (uploadOf(path.key.split('/')[2]!) ?? {});
}

/** The file a link to one of CMOKit's clips names, for a re-run to record it again, or undefined for any other link. */
export function linkedClip(
  media: string,
  origin: string,
): { piece: string; file: string } | undefined {
  if (!media.startsWith(`${origin}/media/`)) return undefined;
  const path = clipPath(media.slice(origin.length));
  if (!path) return undefined;
  const [, piece = '', file = ''] = path.key.split('/');
  return { piece, file };
}

/** A bucket files are copied out of and into, streamed, as R2's. */
export interface FileBucket {
  list(options: {
    prefix: string;
    cursor?: string;
  }): Promise<{ objects: { key: string }[]; truncated: boolean; cursor?: string }>;
  get(key: string): Promise<{
    body: ReadableStream;
    httpMetadata?: { contentType?: string };
  } | null>;
  put(
    key: string,
    value: ReadableStream,
    options?: { httpMetadata?: { contentType?: string } },
  ): Promise<unknown>;
}

/**
 * Where the nightly backup keeps a copy of each upload (ADR-0087): under this prefix, at the upload's
 * own key, so one copy stands for it for as long as the backup bucket's lock and expiry keep it.
 */
export const UPLOAD_COPIES = 'uploads/';

/** Every key under a prefix, page by page. */
async function keysUnder(bucket: Pick<FileBucket, 'list'>, prefix: string): Promise<string[]> {
  const keys: string[] = [];
  let cursor: string | undefined;
  do {
    const page = await bucket.list({ prefix, ...(cursor ? { cursor } : {}) });
    keys.push(...page.objects.map((o) => o.key));
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  return keys;
}

/** Copies one object across buckets, streamed, keeping its type; false when it is gone. */
async function copy(from: FileBucket, key: string, to: FileBucket, as: string): Promise<boolean> {
  const object = await from.get(key);
  if (!object) return false;
  const type = object.httpMetadata?.contentType;
  await to.put(as, object.body, type ? { httpMetadata: { contentType: type } } : undefined);
  return true;
}

/**
 * Copies each of a brand's uploads, its people's clips and voiceovers, that the backup bucket does not
 * hold yet (ADR-0087). Clips CMOKit records and videos it renders are left out: running the recorder
 * or the render again makes them. `uploads` counts the brand's uploads, `copied` those copied now.
 */
export async function copyUploads(
  media: FileBucket,
  backups: FileBucket,
  brand: string,
): Promise<{ uploads: number; copied: number }> {
  if (!SLUG.test(brand)) throw new Error(`${brand} is not a brand.`);
  const held = new Set(await keysUnder(backups, `${UPLOAD_COPIES}${brand}/`));
  let uploads = 0;
  let copied = 0;
  for (const key of await keysUnder(media, `${brand}/`)) {
    if (!uploadOf(key.slice(key.lastIndexOf('/') + 1))) continue;
    uploads++;
    if (held.has(UPLOAD_COPIES + key)) continue;
    if (await copy(media, key, backups, UPLOAD_COPIES + key)) copied++;
  }
  return { uploads, copied };
}

/**
 * Puts back each copied upload of a brand that the media bucket no longer holds, for the pieces the
 * brand has now (ADR-0087). An upload of a piece the brand no longer has, as after its account was
 * deleted, is not put back.
 */
export async function putBackUploads(
  backups: FileBucket,
  media: FileBucket,
  brand: string,
  pieces: ReadonlySet<string>,
): Promise<{ putBack: number; left: number }> {
  if (!SLUG.test(brand)) throw new Error(`${brand} is not a brand.`);
  const held = new Set(await keysUnder(media, `${brand}/`));
  let putBack = 0;
  let left = 0;
  for (const copied of await keysUnder(backups, `${UPLOAD_COPIES}${brand}/`)) {
    const key = copied.slice(UPLOAD_COPIES.length);
    if (held.has(key)) continue;
    if (!pieces.has(key.split('/')[1] ?? '')) {
      left++;
      continue;
    }
    if (await copy(backups, copied, media, key)) putBack++;
  }
  return { putBack, left };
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

/**
 * A link that plays one of a brand's kept videos with no sign-in, for the card that shows it (ADR-0061).
 * A card runs in a frame of Claude's, on another site, so the account page's session cookie never
 * reaches it there: instead CMOKit signs the file's key and when the link lapses, and the account page
 * plays it inline, a range of bytes at a time as a phone's player asks. A lapsed or altered link plays
 * nothing.
 */
export const PLAY_SECONDS = 6 * 3600;
/** Where a signed link plays a file, and where it opens on a page of its own, with Save video. */
const PLAY = /^\/(play|watch)\/([a-z0-9][a-z0-9-]{0,62})\/([a-z0-9]{1,40})\/([^/]+)$/;
const VIDEO = /\.(mp4|mov|webm)$/;
/** Keys already derived. Only a key already made is kept: a Worker drops a promise that settles after the request that made it has ended. */
const keys = new Map<string, CryptoKey>();

/** The key that signs play links, derived from a 32-byte secret in base64, so it is never the secret itself. */
export function playKey(secret: string): Promise<CryptoKey> {
  const known = keys.get(secret);
  if (known) return Promise.resolve(known);
  const raw = Uint8Array.from(atob(secret), (c) => c.charCodeAt(0));
  if (raw.byteLength !== 32) throw new Error("The play links' secret must be 32 bytes, in base64.");
  return crypto.subtle
    .importKey('raw', raw, 'HKDF', false, ['deriveKey'])
    .then((base) =>
      crypto.subtle.deriveKey(
        {
          name: 'HKDF',
          hash: 'SHA-256',
          salt: new Uint8Array(32),
          info: new TextEncoder().encode('cmokit play links'),
        },
        base,
        { name: 'HMAC', hash: 'SHA-256', length: 256 },
        false,
        ['sign', 'verify'],
      ),
    )
    .then((key) => {
      keys.set(secret, key);
      return key;
    });
}

const signed = (key: string, expires: number) => new TextEncoder().encode(`${key}\n${expires}`);
const base64url = (bytes: ArrayBuffer) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

/** A kept video's links that play it, on the card and on a page of its own, until `expires` (seconds since 1970). */
export interface Play {
  play: string;
  watch: string;
  expires: number;
}

/**
 * The links that play the file a link to one of the brand's kept files names, or undefined when the
 * link is to another brand's file, another origin's, or a file that is not a video.
 */
export async function playLinks(
  link: string,
  brand: string,
  origin: string,
  key: CryptoKey,
  now = Date.now(),
): Promise<Play | undefined> {
  if (!link.startsWith(`${origin}/media/`)) return undefined;
  const path = clipPath(link.slice(origin.length));
  if (!path || path.brand !== brand || !VIDEO.test(path.key)) return undefined;
  const expires = Math.floor(now / 1000) + PLAY_SECONDS;
  const query = `?e=${expires}&s=${base64url(await crypto.subtle.sign('HMAC', key, signed(path.key, expires)))}`;
  return {
    play: `${origin}/play/${path.key}${query}`,
    watch: `${origin}/watch/${path.key}${query}`,
    expires,
  };
}

/** Whether a path is a signed link's, before its signature is checked. */
export function isPlayPath(pathname: string): boolean {
  const match = pathname.match(PLAY);
  return (
    !!match &&
    VIDEO.test(match[4]!) &&
    clipPath(`/media/${match[2]}/${match[3]}/${match[4]}`) !== undefined
  );
}

/** What a signed link plays and how, when its signature holds and it has not lapsed; undefined otherwise. */
export async function playOf(
  url: URL,
  key: CryptoKey,
  now = Date.now(),
): Promise<{ page: 'play' | 'watch'; key: string } | undefined> {
  const match = url.pathname.match(PLAY);
  if (!match || !isPlayPath(url.pathname)) return undefined;
  const file = `${match[2]}/${match[3]}/${match[4]}`;
  const expires = Number(url.searchParams.get('e'));
  const signature = url.searchParams.get('s') ?? '';
  if (
    !Number.isSafeInteger(expires) ||
    expires * 1000 < now ||
    !/^[A-Za-z0-9_-]{43}$/.test(signature)
  )
    return undefined;
  const bytes = Uint8Array.from(atob(signature.replace(/-/g, '+').replace(/_/g, '/')), (c) =>
    c.charCodeAt(0),
  );
  return (await crypto.subtle.verify('HMAC', key, bytes, signed(file, expires)))
    ? { page: match[1] as 'play' | 'watch', key: file }
    : undefined;
}

/**
 * The bytes a Range header asks for, as one range: `bytes=a-b`, `bytes=a-` or `bytes=-n`. Undefined
 * for no header or one of more than one range, which is answered whole; null for one that cannot be read.
 */
export function rangeOf(header: string | null): ByteRange | null | undefined {
  if (!header) return undefined;
  const match = header.trim().match(/^bytes=(\d*)-(\d*)$/);
  if (!match) return header.includes(',') ? undefined : null;
  const [, from, to] = match;
  if (from === '' && to === '') return null;
  if (from === '') return Number(to) > 0 ? { suffix: Number(to) } : null;
  if (to !== '' && Number(to) < Number(from)) return null;
  return to === ''
    ? { offset: Number(from) }
    : { offset: Number(from), length: Number(to) - Number(from) + 1 };
}

/** The first and last byte a range covers of an object of `size` bytes, or undefined when it covers none. */
export function rangeBytes(
  range: ByteRange,
  size: number,
): { first: number; last: number } | undefined {
  if ('suffix' in range)
    return size > 0 ? { first: Math.max(size - range.suffix, 0), last: size - 1 } : undefined;
  if (range.offset >= size) return undefined;
  return {
    first: range.offset,
    last: range.length === undefined ? size - 1 : Math.min(range.offset + range.length, size) - 1,
  };
}
