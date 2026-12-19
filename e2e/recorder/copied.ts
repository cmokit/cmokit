// A brand loaded from a copy of a real one, for recording marketing clips of its cards (ADR-0058).
// The copy holds its brand context, pieces, plans and results, and none of its people's records; here
// it is loaded into Node's SQLite on the CI runner, given a stand-in person, and connected to the
// stand-ins for each service it had connected, under the names it had. Nothing here reaches
// production, and the brand is gone with the runner.

import { readFile } from 'node:fs/promises';
import {
  Customer,
  aesGcmVault,
  type BrandCopy,
  type InstagramMedia,
  type Piece,
} from '../../packages/content/src/index.ts';
import { clipLink, clipPath, type MediaStore } from '../../packages/content/src/media.ts';
import { KEY, sqlite } from '../../packages/content/test/fixtures.ts';
import {
  CALENDAR_KEY,
  INSTAGRAM_ID,
  PORTFOLIO_TOKEN,
  SYSTEM_TOKEN,
  eventsStandIn,
  instagramStandIn,
  metaStandIn,
  sharedAccount,
} from '../demo.ts';
import { APP_ORIGIN, MCP_ORIGIN, type Seeded } from '../names.ts';

const INSTAGRAM = 'instagram';
const META = 'meta';

/** The brand's posts as the stand-in Instagram answers them: each post its pieces recorded, with the piece's caption. */
function postsOf(copy: BrandCopy): () => InstagramMedia[] {
  const pieces = (copy.tables.pieces ?? []).map((row) => JSON.parse(row.record as string) as Piece);
  const posts = pieces.flatMap((piece) =>
    piece.posts
      .filter((post) => post.platform === 'instagram' && post.url)
      .map((post, i) => ({
        id: `m-${piece.id}-${i}`,
        link: post.url!,
        caption: piece.handoff?.caption ?? '',
        kind: piece.kind === 'reel' ? 'Reel' : 'Carousel',
        at: post.at,
        cover: `${MCP_ORIGIN}/stand-in/cover.svg`,
      })),
  );
  return () => [...posts].sort((a, b) => b.at.localeCompare(a.at));
}

/** Loads the copy as a brand for `person`, with stand-ins connected under the names the brand had. */
export async function copiedBrand(
  person: string,
  copy: BrandCopy,
): Promise<{ customer: Customer; seeded: Seeded }> {
  const named = (vendor: string) => copy.connected.find((c) => c.vendor === vendor)?.name;
  const calendar = copy.connected.find((c) => c.vendor !== INSTAGRAM && c.vendor !== META)?.name;
  const handle = (named(INSTAGRAM) ?? '@brand').replace(/^@/, '');
  const adAccount = named(META);
  const customer = new Customer(sqlite(), {
    vault: aesGcmVault(KEY),
    events: eventsStandIn(Date.now(), { calendar: calendar ?? 'Events' }),
    instagram: instagramStandIn({ handle, posts: postsOf(copy) }),
    meta: metaStandIn({ adAccount: adAccount ?? 'Ads', page: handle, handle }),
  });
  await customer.restore(copy);
  await customer.addUser(person);
  if (calendar) {
    const { missing } = await customer.status(person, `${MCP_ORIGIN}/customers/copy`);
    const token = new URL(missing.find((m) => m.what === 'event platform')!.link).searchParams.get(
      't',
    )!;
    await customer.connect(token, CALENDAR_KEY);
  }
  if (named(INSTAGRAM)) await customer.instagramSave(person, INSTAGRAM_ID, handle, PORTFOLIO_TOKEN);
  if (adAccount)
    await customer.metaSave(person, 'su-copy', SYSTEM_TOKEN, [sharedAccount(adAccount)]);
  const version = Math.max(0, ...(copy.tables.brand ?? []).map((row) => Number(row.version)));
  return { customer, seeded: { posted: '', approved: '', drafted: '', version } };
}

/** The clips, uploads and renders the copy's pieces link to, as the run downloaded them: each link, with the file it is kept in on the runner. */
export type CopiedMedia = Record<string, string>;

const TYPES: Record<string, string> = {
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
 * The copy with each downloaded file's link moved to the stack's account page, under the brand loaded
 * as `slug`, and the file kept in the stack's media store there, so the cards play the brand's own
 * clips as they do in production. A link the run did not download is left as it was.
 */
export async function localMedia(
  copy: BrandCopy,
  slug: string,
  files: CopiedMedia,
  store: MediaStore,
): Promise<BrandCopy> {
  const moved = new Map<string, string>();
  for (const [link, path] of Object.entries(files)) {
    const found = clipPath(new URL(link).pathname);
    if (!found) continue;
    const key = `${slug}/${found.key.slice(found.brand.length + 1)}`;
    const bytes = await readFile(path);
    await store.put(
      key,
      bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer,
      { httpMetadata: { contentType: TYPES[key.split('.').pop()!] ?? 'application/octet-stream' } },
    );
    moved.set(link, clipLink(APP_ORIGIN, key));
  }
  const pieces = (copy.tables.pieces ?? []).map((row) => {
    let record = row.record as string;
    for (const [from, to] of moved)
      record = record.replaceAll(
        JSON.stringify(from).slice(1, -1),
        JSON.stringify(to).slice(1, -1),
      );
    return { ...row, record };
  });
  return { ...copy, tables: { ...copy.tables, pieces } };
}
