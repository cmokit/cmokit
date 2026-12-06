// A brand loaded from a copy of a real one, for recording marketing clips of its cards (ADR-0058).
// The copy holds its brand context, pieces, plans and results, and none of its people's records; here
// it is loaded into Node's SQLite on the CI runner, given a stand-in person, and connected to the
// stand-ins for each service it had connected, under the names it had. Nothing here reaches
// production, and the brand is gone with the runner.

import { Customer, aesGcmVault, type BrandCopy, type InstagramMedia, type Piece } from '../../packages/content/src/index.ts';
import { KEY, sqlite } from '../../packages/content/test/fixtures.ts';
import { CALENDAR_KEY, INSTAGRAM_ID, PORTFOLIO_TOKEN, SYSTEM_TOKEN, eventsStandIn, instagramStandIn, metaStandIn, sharedAccount } from '../demo.ts';
import { MCP_ORIGIN, type Seeded } from '../names.ts';

const INSTAGRAM = 'instagram';
const META = 'meta';

/** The brand's posts as the stand-in Instagram answers them: each post its pieces recorded, with the piece's caption. */
function postsOf(copy: BrandCopy): () => InstagramMedia[] {
  const pieces = (copy.tables.pieces ?? []).map((row) => JSON.parse(row.record as string) as Piece);
  const posts = pieces.flatMap((piece) => piece.posts
    .filter((post) => post.platform === 'instagram' && post.url)
    .map((post, i) => ({
      id: `m-${piece.id}-${i}`, link: post.url!, caption: piece.handoff?.caption ?? '', kind: piece.kind === 'reel' ? 'Reel' : 'Carousel',
      at: post.at, cover: `${MCP_ORIGIN}/stand-in/cover.svg`,
    })));
  return () => [...posts].sort((a, b) => b.at.localeCompare(a.at));
}

/** Loads the copy as a brand for `person`, with stand-ins connected under the names the brand had. */
export async function copiedBrand(person: string, copy: BrandCopy): Promise<{ customer: Customer; seeded: Seeded }> {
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
    const token = new URL(missing.find((m) => m.what === 'event platform')!.link).searchParams.get('t')!;
    await customer.connect(token, CALENDAR_KEY);
  }
  if (named(INSTAGRAM)) await customer.instagramSave(person, INSTAGRAM_ID, handle, PORTFOLIO_TOKEN);
  if (adAccount) await customer.metaSave(person, 'su-copy', SYSTEM_TOKEN, [sharedAccount(adAccount)]);
  const version = Math.max(0, ...(copy.tables.brand ?? []).map((row) => Number(row.version)));
  return { customer, seeded: { posted: '', approved: '', drafted: '', version } };
}
