// The content server (ADR-0029): CMOKit's remote MCP server for the content plugin, serving MCP over
// Streamable HTTP with no session, and the one-time pages that take a key (ADR-0019). Each customer
// has its own path, `/customers/<slug>/mcp`. The content plugin declares one hosted address, with the
// path `/mcp`, and a call there is routed to the customer the person chose when signing in, which the
// issuer's grant names. It issues no token: it names its issuer in Protected Resource Metadata and
// accepts only tokens the issuer issued for its audience, for a person who is a user of the customer
// served (HST-10). A person who had no customer when they signed in is served the one they have now;
// a person with none is offered only account_status, whose link starts a subscription (ADR-0017),
// unless they were activated without a checkout, as in a closed beta: then their first call makes
// their customer, with them as its first user (CUS-03). A customer whose access has lapsed keeps
// account_status and nothing else. When the server has terms, as a closed beta's, a person accepts
// them with a box on the issuer's sign-in screen, and their grant's version is kept with the customer
// at their first call; a user whose sign-in carried no acceptance of the current version is offered
// account_status alone, whose link opens the page to accept them (ADR-0047). The first time a user's
// Claude connects to a customer is noted, for the account page's setup. Any page on a site a brand's users listed adds people to that brand's
// waitlist at /join/<slug>, with no Worker of the site's own (ADR-0043). Handlers use the web-standard Request and Response only (ADR-0003); the Worker that
// wires the customer's Durable Object, the vault and the event platform's adapter is worker.ts.

import {
  connectPath,
  handleAccount,
  isAccountPath,
  STARTED_DONE,
  startedIn,
  type AccountOptions,
} from './account.ts';
import { MAX_CLIP, playKey, playLinks, type MediaStore, type Play } from './media.ts';
import { cardCallKey, earlierCall } from './card-calls.ts';
import {
  CARD_CALL_KEY,
  CARD_CALL_META,
  FRESH_META,
  freshOf,
  LATEST_META,
  SHOWN_META,
  subjectOf,
} from './fresh.ts';
import { TAP, TAP_LAPSED, TAP_META, tapOf, tapToken, type TokenUse } from './taps.ts';
import { buildOf, cardReport, logTrace, type TraceRow } from './trace.ts';
import type { Uploads } from './make.ts';
import {
  Refusal,
  type InstagramAccount,
  type InstagramStart,
  type MetaAds,
  type WaitlistDetails,
  type WaitlistEntry,
  type WaitlistJoined,
} from './customer.ts';
import type { InstagramApp, InstagramPage } from './instagram.ts';
import type { AdAccount, MetaAdsApp } from './meta.ts';
import { handleJoin, type JoinOptions } from './join.ts';
import {
  acceptedPage,
  donePage,
  gonePage,
  keyPage,
  subscriptionPage,
  termsPage,
  type Portal,
} from './pages.ts';
import {
  BRANDS_LIST,
  INSTRUCTIONS,
  MAX_PLAYS,
  PLAYS_LEAD,
  PROBE_PATH,
  TOOLS,
  brandLine,
  type Brand,
  type Context,
  type CustomerCalls,
  type Tool,
} from './tools.ts';

export type { AccountOptions } from './account.ts';
export type { AccountTab, AccountView, Portal } from './pages.ts';
export {
  BOOST_GOALS,
  Customer,
  MIGRATIONS,
  PAID_PLATFORMS,
  Refusal,
  SECTIONS,
  SPECIAL_AD_CATEGORIES,
  type Boost,
  type BoostInput,
  type BrandContext,
  type CustomerDeps,
  type Example,
  type ExampleBoost,
  type Handoff,
  type Offer,
  type Piece,
  type PostsFound,
  type InstagramAccount,
  type InstagramStart,
  type MetaAds,
  type PaidPlatform,
  type SetupPiece,
  type StoreBackup,
  type BrandCopy,
  type BrandProposal,
  type WaitlistDetails,
  type WaitlistEntry,
  type WaitlistJoined,
} from './customer.ts';
export {
  MAKE_STEPS,
  makeSteps,
  making,
  type MakeItem,
  type MakeStep,
  type MakeStepId,
  type Making,
} from './make.ts';
export {
  workStatus,
  type StatusAction,
  type StatusLine,
  type StatusSection,
  type WorkStatus,
} from './status.ts';
export {
  instagramApp,
  type InstagramMedia,
  type InstagramPost,
  type InstagramApp,
  type InstagramOptions,
  type ReelComment,
} from './instagram.ts';
export {
  AD_ACCOUNT_STATUS,
  metaAdsApp,
  MetaError,
  type AdAccount,
  type BoostNumbers,
  type MetaBoostChange,
  type MetaBoostPlan,
  type MetaAdAccount,
  type MetaAdsApp,
  type MetaAdsOptions,
  type MetaAppOptions,
  type MetaAssets,
  type MetaPage,
} from './meta.ts';
export { joinSnippet, type JoinOptions } from './join.ts';
export { tally, type EventSummary, type Events, type GuestFacts, type Tally } from './events.ts';
export { PLATFORMS, trackedLink, type Platform } from './links.ts';
export {
  askedMoment,
  clipFile,
  clipKey,
  clipLink,
  clipOf,
  clipPath,
  eraseClips,
  isMoment,
  linkedClip,
  type MediaStore,
} from './media.ts';
export { backUp, brandsOf, type BackupBucket, type Manifest, type NightlyDeps } from './backup.ts';
export {
  deletionsSince,
  drill,
  forgetAgain,
  latestCopy,
  markPoint,
  recordDeletion,
  restoreFromCopy,
  restorePoints,
  restoreToPoint,
  undoRestore,
  type BrandStore,
  type Deletion,
  type DrillResult,
  type RestoreBucket,
  type RestoreDeps,
  type RestorePoint,
} from './restore.ts';
export { migrate, schemaVersion, type Migration } from './migrations.ts';
export type { Row, Sql } from './sql.ts';
export { TOOLS, type CustomerCalls, type Tool } from './tools.ts';
export { aesGcmVault, type Vault } from './vault.ts';

/** Checks a bearer token with the issuer that issued it. */
export interface Tokens {
  /**
   * The person the token names, the audience it was issued for and the customer chosen when signing
   * in, or undefined when it is not valid.
   */
  check(
    token: string,
  ): Promise<
    { person: string; audience: string; customer?: string | undefined; terms?: string } | undefined
  >;
}

/** What the one-time pages call on a customer's records. */
export interface CustomerPages {
  linkFor(token: string): Promise<{ vendor: string; label: string; help: string } | undefined>;
  connect(
    token: string,
    key: string,
  ): Promise<{ ok: true; calendar: string } | { ok: false; problem: string }>;
  termsAccepted(person: string, version: string): Promise<boolean>;
  termsRecord(person: string, version: string): Promise<void>;
  termsLink(person: string): Promise<{ token: string; expires: string }>;
  termsFor(token: string): Promise<boolean>;
  acceptTerms(token: string, version: string): Promise<boolean>;
  /** Everything held for the customer, for the person to download (HST-13). */
  exportAll(): Promise<{ json: string; markdown: string }>;
  /** The first time each user's Claude connected, for the account page's setup. */
  claudeSeen(person: string): Promise<void>;
  claudeConnected(person: string): Promise<boolean>;
  /** Inviting another person to the brand, by a link its user sends them (HST-21). */
  inviteCreate(person: string, name: string | null): Promise<string>;
  inviteFor(token: string): Promise<{ name: string | null } | undefined>;
  inviteAccept(token: string, person: string): Promise<{ name: string | null } | undefined>;
  users(): Promise<string[]>;
  userRemove(by: string, person: string): Promise<boolean>;
  invites(): Promise<{ id: string; invitedBy: string; expires: string }[]>;
  inviteCancel(person: string, id: string): Promise<boolean>;
  /** The brand's waitlist and the site addresses allowed to join it (ADR-0043). */
  waitlistSites(): Promise<string[]>;
  waitlistSetSites(sites: string[]): Promise<string[]>;
  waitlistJoin(email: string, details?: WaitlistDetails): Promise<WaitlistJoined>;
  waitlistList(): Promise<WaitlistEntry[]>;
  waitlistActivate(email: string): Promise<{ found: boolean }>;
  waitlistDecline(email: string, declined?: boolean): Promise<{ found: boolean }>;
  /** Counting a visit to one of the brand's pages for its funnel (ADR-0050). */
  funnelVisit(page: string, source?: Record<string, string>): Promise<void>;
  /** Connecting the brand's Instagram, and counting comments on its Reels (ADR-0045). */
  instagramStart(person: string, kind?: InstagramStart['kind']): Promise<string>;
  instagramTake(token: string): Promise<InstagramStart | undefined>;
  instagramSave(
    person: string,
    id: string,
    username: string,
    token: string,
    page?: InstagramPage | null,
  ): Promise<void>;
  instagramAccount(): Promise<InstagramAccount | null>;
  instagramCount(): Promise<{ reels: number; people: number }>;
  instagramDisconnect(): Promise<void>;
  /** A piece's upload page, and keeping a clip or voiceover a user uploaded there (ADR-0059). */
  pieceUploads(id: string): Promise<Uploads>;
  pieceUpload(
    person: string,
    id: string,
    beat: number,
    link: string,
  ): Promise<{ uploads: Uploads; replaced: string | null }>;
  pieceVoice(
    person: string,
    id: string,
    link: string,
    starts?: unknown,
  ): Promise<{ uploads: Uploads; replaced: string | null }>;
  pieceLeave(person: string, id: string, step: number | 'voice', text: string): Promise<Uploads>;
  pieceText(person: string, id: string, step: number | 'voice', text: string): Promise<Uploads>;
  /** Each connection's page on the account page, and the event platform's connect and disconnect there (ADR-0019). */
  connection(
    which: 'instagram' | 'meta' | 'events',
  ): Promise<{ label: string; name: string | null }>;
  eventsLink(person: string, base: string): Promise<string>;
  eventsDisconnect(): Promise<void>;
  /** Connecting the brand's Meta ad accounts for paid promotion (ADR-0054). */
  metaSave(person: string, id: string, token: string, adAccounts: AdAccount[]): Promise<void>;
  metaAds(): Promise<MetaAds | null>;
  metaDisconnect(): Promise<void>;
}

/** Terms every user accepts before using the server, as a closed beta's (ADR-0047). */
export interface Terms {
  /** Where the terms are published. */
  url: string;
  /** Their current version; a new version is accepted again. */
  version: string;
}

/** The lifecycle's links for a hosted customer's subscription (ADR-0017). */
export interface Billing {
  /** A checkout link that starts a trial and makes a customer with the person as its first user. */
  checkout(person: string, returnTo: { successUrl: string; cancelUrl: string }): Promise<string>;
  /** A link to the customer's subscription portal. */
  portal(billing: string, returnUrl: string): Promise<string>;
}

export interface ContentServerOptions {
  /** The issuer's address, named in Protected Resource Metadata. */
  issuer: string;
  /** The audience the issuer issues the content server's tokens for. */
  audience: string;
  tokens: Tokens;
  /** The records of the customer whose slug the address names. */
  customer(slug: string): CustomerCalls & CustomerPages;
  /** The customers a person is a user of, for a token that names none. */
  customersOf?: ((person: string) => Promise<string[]>) | undefined;
  /**
   * The brands a person is a user of, each with the name they gave it, which a call at the hosted
   * address names (HST-21); absent, the brands are customersOf's, named by their slugs.
   */
  brandsOf?: ((person: string) => Promise<{ slug: string; name: string | null }[]>) | undefined;
  /** Absent when this server sells no subscription, as when it is self-hosted. */
  billing?: Billing | undefined;
  /**
   * Makes a customer, with the person as its first user, for a person activated without a checkout,
   * and returns its slug; undefined for anyone else. Safe to repeat for the same person.
   */
  activate?: ((person: string) => Promise<string | undefined>) | undefined;
  /**
   * Reads the terms users accept, only when a call or page needs them, so nothing else waits on where
   * they are published. Absent, or answering undefined, when users accept no terms on this server, as
   * when it is self-hosted.
   */
  terms?: (() => Promise<Terms | undefined>) | undefined;
  /** The account page, at an origin of its own; absent when this server serves none (ADR-0041). */
  account?: AccountOptions | undefined;
  /** How joins to a brand's waitlist are slowed; absent, none are (ADR-0043). */
  join?: JoinOptions;
  /**
   * The Instagram app, whose redirect address is the account page's /instagram/callback; absent, no
   * brand connects Instagram and the waitlist form offers no Instagram step (ADR-0045). It needs the
   * account page.
   */
  instagram?: InstagramApp | undefined;
  /**
   * The Meta app's ads configuration, which comes back to the same /instagram/callback; absent, no brand
   * connects Meta ads for paid promotion (ADR-0054). It needs the Instagram app.
   */
  meta?: MetaAdsApp | undefined;
  /** The built cards Claude shows beside tools' results; absent, tools answer in text alone (ADR-0049). */
  apps?: Apps | undefined;
  /** The built account page, in React (ADR-0051); absent, the account origin serves no page. */
  portal?: Portal;
  /** Where brands' marketing clips are kept, which the account page serves to their users (ADR-0058). */
  media?: MediaStore;
  /**
   * A 32-byte secret, in base64, the key that seals a card's tap address is derived from; absent, a
   * card's taps go only through the host (ADR-0049).
   */
  tapSecret?: string;
}

/** Each card as one self-contained HTML page, as the build makes it. */
export interface Apps {
  waitlist: string;
  setup: string;
  boost: string;
  make: string;
  status: string;
  brief: string;
  brand: string;
  plan: string;
  messages: string;
  /** The upload probe's card; absent, the probe tool answers in text alone. */
  probe?: string;
}

const LAPSED =
  "This customer's subscription has lapsed, so its records are closed until it is paid. " +
  'account_status has the link to manage the subscription.';

const VERSIONS = ['2026-07-28', '2025-11-25', '2025-06-18', '2025-03-26'];
const SLUG = '([a-z0-9][a-z0-9-]{0,62})';
const MCP = new RegExp(`^/customers/${SLUG}/mcp$`);
const METADATA = new RegExp(`^/\\.well-known/oauth-protected-resource/customers/${SLUG}/mcp$`);
const ONE_SLUG = new RegExp(`^${SLUG}$`);
const HOSTED = '/mcp';
/** Where a call carries what the model is not handed. */
const CALL_META = '_meta';
const HOSTED_METADATA = '/.well-known/oauth-protected-resource/mcp';
const CONNECT = new RegExp(`^/customers/${SLUG}/connect$`);
const TERMS_PAGE = new RegExp(`^/customers/${SLUG}/terms$`);
const UNACCEPTED =
  "Accept CMOKit's beta terms first. Call account_status for the link to read and accept them.";
const SUBSCRIPTION = '/subscription';
const JOIN = new RegExp(`^/join/${SLUG}$`);
const INSTAGRAM_CALLBACK = '/instagram/callback';
/** The value Meta hands back names the brand, so one redirect address serves every brand. */
const INSTAGRAM_STATE = new RegExp(`^${SLUG}\\.([A-Za-z0-9_-]{32})$`);
const instagramState = (slug: string, token: string) => `${slug}.${token}`;

/** A sign-in that names no one customer. */
class Ambiguous extends Error {}

/** The brands a call's brand argument fits: the one with that slug, or else every one with that name, in any case. */
const pick = (brands: Brand[], named: string): Brand[] => {
  const asked = named.trim().toLowerCase();
  const bySlug = brands.find((b) => b.slug === asked);
  return bySlug ? [bySlug] : brands.filter((b) => b.name.toLowerCase() === asked);
};
const listOf = (brands: Brand[]) =>
  brands.map((b) => (b.name === b.slug ? b.name : `${b.name} (${b.slug})`)).join(', ');
const unknownBrand = (named: unknown, brands: Brand[]) =>
  brands.length
    ? `${JSON.stringify(named)} is not one of this account's brands, which are: ${listOf(brands)}. Name one of them.`
    : 'This account has no brands yet.';
// Two brands can share a name, as a person's own and one shared with them, so a name never picks one silently.
const sharedName = (named: string, matches: Brand[]) =>
  `More than one of this account's brands is called ${JSON.stringify(named.trim())}: ` +
  `${matches.map((b) => `${b.name} (${b.slug})`).join(', ')}. Ask the person which one this is for, and name it by its id in the call's brand argument. ` +
  `To keep one in a channel or project, add its line, like "${brandLine(matches[0]!, matches)}", to its instructions.`;
const whichBrand = (brands: Brand[]) =>
  `This account has several brands: ${listOf(brands)}. ` +
  "Ask the person which brand this is for, and name it in the call's brand argument. " +
  `To keep one brand in a channel or project, add a line like "${brandLine(brands[0]!, brands)}" to its instructions.`;

type Message = {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Record<string, any>;
};

export function createContentServer(options: ContentServerOptions) {
  return async function handle(request: Request): Promise<Response> {
    const url = new URL(request.url);
    let match: RegExpMatchArray | null;

    // The customer a sign-in serves at the hosted address: the one the person chose when signing in,
    // or, when they had none then, the one they have now, or one made for them when activated.
    const served = async (checked: {
      person: string;
      customer?: string | undefined;
    }): Promise<string | undefined> => {
      if (checked.customer !== undefined) return checked.customer;
      const customers = options.customersOf ? await options.customersOf(checked.person) : [];
      if (customers.length > 1) throw new Ambiguous();
      return (
        customers[0] ?? (options.activate ? await options.activate(checked.person) : undefined)
      );
    };

    // The brands a person is a user of, each with its name, or the one made for them when activated.
    const brandsFor = async (checked: {
      person: string;
      customer?: string | undefined;
    }): Promise<Brand[]> => {
      const listed = options.brandsOf
        ? await options.brandsOf(checked.person)
        : (options.customersOf ? await options.customersOf(checked.person) : []).map((slug) => ({
            slug,
            name: null,
          }));
      const slugs = listed.length
        ? listed
        : checked.customer
          ? [{ slug: checked.customer, name: null }]
          : [];
      if (!slugs.length && options.activate) {
        const made = await options.activate(checked.person);
        if (made) slugs.push({ slug: made, name: null });
      }
      return slugs.map(({ slug, name }) => ({ slug, name: name || slug }));
    };
    // The brand an address names, by the name the person gave it when it is one of theirs.
    const brandAt = async (person: string, slug: string): Promise<Brand> => {
      const listed = options.brandsOf
        ? (await options.brandsOf(person)).find((b) => b.slug === slug)
        : undefined;
      return { slug, name: listed?.name || slug };
    };

    const { account } = options;
    const instagram = account ? options.instagram : undefined;
    const meta = instagram ? options.meta : undefined;

    // A user's call, by a token the issuer issued them or by a tap on a card (ADR-0049): the brand
    // it acts on, checked as theirs, and the answer.
    const serve = async (
      checked: { person: string; customer?: string | undefined; terms?: string },
      slug: string | undefined,
      message: Message,
      tapping?: string,
    ): Promise<Response> => {
      // Each call names the brand it acts on, so one connection serves all of a person's brands at
      // once, each Claude conversation keeping its own (HST-21): an address that names a brand serves
      // it alone, and at the hosted address the brand is the one the call names, or the person's only
      // one. A call that could act on any of several brands and names none is asked which.
      const brands =
        slug !== undefined ? [await brandAt(checked.person, slug)] : await brandsFor(checked);
      const named = message.method === 'tools/call' ? message.params?.arguments?.brand : undefined;
      let brand: Brand | undefined;
      if (named !== undefined && brands.length) {
        const matches = typeof named === 'string' ? pick(brands, named) : [];
        if (matches.length > 1)
          return Response.json(refused(message.id ?? null, sharedName(named as string, matches)));
        brand = matches[0];
        if (!brand) return Response.json(refused(message.id ?? null, unknownBrand(named, brands)));
      } else if (
        brands.length > 1 &&
        message.method === 'tools/call' &&
        message.params?.name !== BRANDS_LIST
      ) {
        return Response.json(refused(message.id ?? null, whichBrand(brands)));
      } else {
        // A call that acts on no one brand, as listing the tools, is answered as for any of them.
        brand = brands.find((b) => b.slug === checked.customer) ?? brands[0];
      }
      const chosen = brand?.slug;
      if (chosen !== undefined && !ONE_SLUG.test(chosen))
        return new Response('This sign-in names no customer. Sign in again.', { status: 403 });
      const customer = chosen === undefined ? undefined : options.customer(chosen);
      if (customer && !(await customer.isUser(checked.person))) {
        return new Response('This account is not a user of this customer.', { status: 403 });
      }
      if (message.id === undefined) return new Response(null, { status: 202 });
      const back = (state: string) => `${url.origin}${SUBSCRIPTION}?s=${state}`;
      if (!customer || chosen === undefined)
        return Response.json(
          await respondUnsubscribed(message, checked.person, options.billing, back),
        );
      const { billing } = options;
      const manage = billing
        ? async () => {
            const held = await customer.billing();
            return held ? billing.portal(held, back('managed')) : undefined;
          }
        : undefined;
      // Claude is connected for every brand this connection serves.
      if (message.method === 'initialize') {
        for (const { slug: each } of brands) {
          const seen = options.customer(each);
          if (each === chosen || (await seen.isUser(checked.person)))
            await seen.claudeSeen(checked.person);
        }
      }
      const base = `${url.origin}/customers/${chosen}`;
      const terms = await options.terms?.();
      const unaccepted =
        terms && !(await accepted(customer, checked, terms))
          ? async () => {
              const { token, expires } = await customer.termsLink(checked.person);
              return {
                what: 'terms',
                label: 'CMOKit beta terms',
                terms: terms.url,
                link: `${base}/terms?t=${token}`,
                expires,
              };
            }
          : undefined;
      // Each connection is connected and disconnected on its page in the account page (ADR-0019), where
      // the Meta app's redirect goes too (ADR-0045, ADR-0054): each link opens that page, for this brand.
      const connect = account
        ? {
            events: `${account.origin}${connectPath('events', chosen)}`,
            ...(instagram
              ? { instagram: `${account.origin}${connectPath('instagram', chosen)}` }
              : {}),
            ...(meta ? { meta: `${account.origin}${connectPath('meta', chosen)}` } : {}),
          }
        : {};
      // A piece's upload page on the account page, for this brand (ADR-0059).
      // Where its kept files, a rendered Reel's videos among them, are kept and linked (ADR-0060).
      // Where a card plays them, by links signed for the brand the call names (ADR-0061).
      const play = account?.playSecret
        ? {
            play: async (link: string) =>
              playLinks(link, chosen, account.origin, await playKey(account.playSecret!)),
          }
        : {};
      const upload =
        account && options.media
          ? {
              upload: `${account.origin}/upload?b=${chosen}`,
              media: { brand: chosen, origin: account.origin, ...play },
            }
          : {};
      const who = options.account
        ? { who: (person: string) => options.account!.email(person) }
        : {};
      // Each answer a card shows carries where that card's taps go, so a tap reaches CMOKit even where
      // the host makes no call for the card (ADR-0049); a tap's own answer, the same card's again.
      const { tapSecret } = options;
      // A tap's answer carries its own card's address, but a tap that opens another card carries that card's,
      // unless it was refused, as the tapping card then stays where it is.
      const opens =
        tapping !== undefined &&
        (OPENS[tapping] ?? []).some((o) => o.tool === message.params?.name);
      const tap = tapSecret
        ? async (card: string, refused = false, use: TokenUse = 'tap') =>
            `${url.origin}${use === 'trace' ? TRACE_PATH : '/tap'}/${await tapToken({ brand: chosen, person: checked.person, card: opens && !refused ? card : (tapping ?? card), use }, tapSecret)}`
        : undefined;
      // A card's tap carries one key however it arrives (ADR-0081): the same key again gets the first
      // answer, and the tap is applied once.
      const keyed = cardCallKey(message);
      const key = keyed?.key;
      if (keyed) {
        const earlier = await earlierCall(customer, checked.person, keyed);
        if (earlier) return Response.json({ jsonrpc: '2.0', id: message.id ?? null, ...earlier });
      }
      let answer: unknown;
      try {
        answer = await respond(
          message,
          {
            person: checked.person,
            base,
            customer,
            brand: brand!,
            brands,
            ...connect,
            ...upload,
            ...who,
            // The upload test's address, sealed for this person and brand, so only the card it opens sends there.
            ...(tapSecret
              ? {
                  probe: async () =>
                    `${url.origin}${PROBE_PATH}/${await tapToken({ brand: chosen, person: checked.person, card: 'probe', use: 'probe' }, tapSecret)}`,
                }
              : {}),
          },
          manage,
          unaccepted,
          options.apps,
          tap,
          async (subject) => {
            // A tap, or a call a card asked Claude to make, reads which copy is newest; only Claude
            // showing the card makes a new one.
            if (tapping !== undefined || message.params?.[CALL_META]?.[CARD_CALL_META] === true)
              return { latest: await customer.cardLatest(subject) };
            const at = await customer.cardShown(subject);
            return { shown: at, latest: at };
          },
        );
      } catch (error) {
        if (key) await customer.cardCallForget(checked.person, key);
        // A call that breaks is answered and traced like any other, so a card says what happened
        // and the trace shows where, never a bare server error a card's frame cannot read.
        const why = error instanceof Error ? error.message : String(error);
        console.log(
          JSON.stringify({
            call: 'broke',
            brand: chosen,
            method: message.method,
            tool: message.params?.name,
            why,
          }),
        );
        await traceServed(
          customer,
          chosen,
          message,
          failure(message.id ?? null, -32603, why),
          tapping,
        );
        return Response.json(
          failure(
            message.id ?? null,
            -32603,
            'CMOKit hit a problem and saved nothing. It is logged for a fix.',
          ),
        );
      }
      if (key) {
        const result: unknown =
          answer && typeof answer === 'object' && 'result' in answer ? answer.result : undefined;
        if (result === undefined) await customer.cardCallForget(checked.person, key);
        else await customer.cardCallDone(checked.person, key, result);
      }
      await traceServed(customer, chosen, message, answer, tapping);
      return Response.json(answer);
    };

    if (
      instagram &&
      url.origin === account!.origin &&
      url.pathname === INSTAGRAM_CALLBACK &&
      request.method === 'GET'
    ) {
      return instagramCallback(request, url, instagram, meta, options.customer, account!.origin);
    }
    if (account && url.origin === account.origin && isAccountPath(url.pathname)) {
      try {
        return await handleAccount(request, url, account, {
          issuer: options.issuer,
          audience: options.audience,
          tokens: options.tokens,
          billing: options.billing,
          terms: options.terms,
          customer: options.customer,
          ...(options.portal ? { portal: options.portal } : {}),
          ...(options.media ? { media: options.media } : {}),
          ...(instagram ? { instagram: { app: instagram, state: instagramState } } : {}),
          ...(meta ? { meta } : {}),
          served: async (checked) => {
            const slug = await served(checked);
            if (slug !== undefined && !ONE_SLUG.test(slug)) throw new Ambiguous();
            return slug;
          },
        });
      } catch (error) {
        // A sign-in made before the person had several brands names none of them: signing in again
        // asks which brand to show.
        if (error instanceof Ambiguous)
          return new Response(null, { status: 303, headers: { location: '/signin' } });
        throw error;
      }
    }

    if ((match = url.pathname.match(METADATA)))
      return metadata(request, `${url.origin}/customers/${match[1]}/mcp`, options.issuer);
    if (url.pathname === HOSTED_METADATA)
      return metadata(request, `${url.origin}${HOSTED}`, options.issuer);

    if ((match = url.pathname.match(PROBE)))
      return probe(request, match[1] ?? '', options.tapSecret);
    if ((match = url.pathname.match(CONNECT)))
      return connectPage(request, url, options.customer(match[1] ?? ''));
    if ((match = url.pathname.match(TERMS_PAGE))) {
      return options.terms
        ? acceptPage(request, url, options.customer(match[1] ?? ''), options.terms)
        : new Response('Not found', { status: 404 });
    }
    if (url.pathname === SUBSCRIPTION && request.method === 'GET')
      return subscriptionPage(url.searchParams.get('s') ?? '');
    if ((match = url.pathname.match(JOIN))) {
      const [, slug = ''] = match;
      const customer = options.customer(slug);
      // The form's Instagram step names the brand's account, so it shows only while an app is set up.
      return handleJoin(
        request,
        instagram
          ? customer
          : {
              waitlistSites: () => customer.waitlistSites(),
              waitlistJoin: (email, details) => customer.waitlistJoin(email, details),
              funnelVisit: (page, source) => customer.funnelVisit(page, source),
            },
        options.join,
      );
    }

    if ((match = url.pathname.match(TAP)))
      return tapped(request, match[1]!, options.tapSecret, serve, options.customer);
    if ((match = url.pathname.match(TRACE)))
      return cardTraced(request, url, match[1]!, options.tapSecret, options.customer);

    const slug = url.pathname.match(MCP)?.[1];
    if (slug !== undefined || url.pathname === HOSTED) {
      if (request.method !== 'POST')
        return new Response(null, { status: 405, headers: { allow: 'POST' } });
      const challenge = () =>
        new Response(null, {
          status: 401,
          headers: {
            'www-authenticate': `Bearer resource_metadata="${url.origin}/.well-known/oauth-protected-resource${url.pathname}"`,
          },
        });
      const token = request.headers.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1];
      if (!token) return challenge();
      const checked = await options.tokens.check(token);
      if (!checked || checked.audience !== options.audience) return challenge();
      let message: Message;
      try {
        message = (await request.json()) as Message;
      } catch {
        return Response.json(failure(null, -32700, 'Parse error'), { status: 400 });
      }
      if (Array.isArray(message) || typeof message !== 'object' || message === null) {
        return Response.json(failure(null, -32600, 'Send one JSON-RPC message per request'), {
          status: 400,
        });
      }
      return serve(checked, slug, message);
    }

    return new Response('Not found', { status: 404 });
  };
}

/**
 * Whether the person accepted the current terms: on record, or ticked at the sign-in this token came
 * from, which is then recorded with the customer (ADR-0047).
 */
export async function accepted(
  customer: CustomerPages,
  checked: { person: string; terms?: string },
  terms: Terms,
): Promise<boolean> {
  if (await customer.termsAccepted(checked.person, terms.version)) return true;
  if (checked.terms !== terms.version) return false;
  await customer.termsRecord(checked.person, terms.version);
  return true;
}

function metadata(request: Request, resource: string, issuer: string): Response {
  if (request.method !== 'GET')
    return new Response(null, { status: 405, headers: { allow: 'GET' } });
  return Response.json({
    resource,
    authorization_servers: [issuer],
    bearer_methods_supported: ['header'],
    resource_name: 'CMOKit',
  });
}

function initialized(id: string | number | null, params: Record<string, any>, apps?: Apps) {
  const asked = params.protocolVersion;
  return success(id, {
    protocolVersion: VERSIONS.includes(asked) ? asked : VERSIONS[0],
    capabilities: apps ? { tools: {}, resources: {} } : { tools: {} },
    serverInfo: { name: 'cmokit', title: 'CMOKit', version: '0.1.0' },
    instructions: INSTRUCTIONS,
  });
}

/** The cards a tool's result can show, by the MCP Apps extension's ui:// addresses (ADR-0049). */
export const CARDS = {
  waitlist: 'ui://cmokit/waitlist.html',
  setup: 'ui://cmokit/setup.html',
  boost: 'ui://cmokit/boost.html',
  make: 'ui://cmokit/make.html',
  status: 'ui://cmokit/status.html',
  brief: 'ui://cmokit/brief.html',
  brand: 'ui://cmokit/brand.html',
  plan: 'ui://cmokit/plan.html',
  messages: 'ui://cmokit/messages.html',
  probe: 'ui://cmokit/probe.html',
} as const;
const CARD_LIST = [
  {
    card: 'waitlist',
    title: 'Waitlist',
    description: "The brand's waitlist, to sort, filter, activate and decline.",
  },
  {
    card: 'setup',
    title: 'Setup',
    description: "Each of the brand's connections, ready or missing, to connect or disconnect.",
  },
  {
    card: 'boost',
    title: 'Boost',
    description: "A boost of one of the brand's posts to approve, then its results.",
  },
  {
    card: 'make',
    title: 'Make and post',
    description:
      'The steps to make and post an approved piece, one at a time, with each value to paste.',
  },
  {
    card: 'status',
    title: 'To do',
    description:
      "What is left to do on the brand's work in flight, the next thing first, with a button that starts each one.",
  },
  { card: 'brief', title: 'Brief', description: "A piece's brief, to approve or ask to change." },
  {
    card: 'brand',
    title: 'Brand context change',
    description: 'A change to the brand context, before and after, to approve or ask to change.',
  },
  {
    card: 'plan',
    title: 'Plan',
    description:
      "A week's plan, or one experiment, with its design and read, to approve and start or ask to change.",
  },
  {
    card: 'messages',
    title: 'Instagram messages',
    description: "The brand's Instagram inbox, with each reply drafted to review, edit and send.",
  },
  {
    card: 'probe',
    title: 'Upload test',
    description:
      'A test of picking a video on the card and sending it to CMOKit, which keeps nothing.',
  },
] as const;
/** A tool's input with the brand it acts on, which every tool but brands_list takes (HST-21). */
const withBrand = (schema: Record<string, unknown>) => ({
  ...schema,
  properties: {
    brand: {
      type: 'string',
      description:
        'The brand this call acts on, by its name, as the "CMOKit brand:" line in this conversation\'s ' +
        'instructions names it. Needed when the account has several brands; brands_list lists them.',
    },
    ...(schema.properties as Record<string, unknown> | undefined),
  },
});
/** Where Claude serves the font its style variables name (Anthropic Sans), which a card loads. */
const HOST_FONTS = 'https://assets.claude.ai';
/** Where Instagram serves a post's cover, which the make card shows once CMOKit finds the post. */
const INSTAGRAM_IMAGES = ['https://*.cdninstagram.com', 'https://*.fbcdn.net'];
const CARD_TYPE = 'text/html;profile=mcp-app';
/** The cards that show a brand's kept videos, and play them. */
const PLAYING = ['make', 'brief', 'plan'];

/** A tool as tools/list gives it: with its card's address when the server has the card built. */
const listed = (tool: Tool, apps?: Apps) => {
  const { call: _call, card, cardOnly, ...bare } = tool;
  const rest =
    tool.name === BRANDS_LIST ? bare : { ...bare, inputSchema: withBrand(bare.inputSchema) };
  if (!card || !apps?.[card]) return rest;
  // Hosts read the nested key; older ones read the flat one. A card-only tool is hidden from the model.
  const ui = cardOnly
    ? { resourceUri: CARDS[card], visibility: ['app'] }
    : { resourceUri: CARDS[card] };
  return { ...rest, _meta: { ui, 'ui/resourceUri': CARDS[card] } };
};
/** The tools a server lists: those only a card calls only where it has the cards, and the upload probe only with its card. */
const offered = (apps?: Apps) =>
  TOOLS.filter((t) => (apps || !t.cardOnly) && (t.card !== 'probe' || apps?.probe));

/** The tools as tools/list gives them to a person who has accepted the terms (ADR-0071's contract). */
export const listTools = (apps?: Apps) => offered(apps).map((t) => listed(t, apps));

/**
 * A card's page, with the look's two fonts loaded from this server's own origin, which the card's
 * content security policy names as its one other source.
 */
function cardPage(page: string, origin: string, build: string, trace?: string): string {
  // The card reports what it sees to the trace at an address sealed for the person who fetched it
  // (ADR-0049), naming the build it runs.
  const report = `<meta name="cmokit-build" content="${build}">${trace ? `<meta name="cmokit-trace" content="${trace}">` : ''}`;
  const faces =
    report +
    `<style>@font-face{font-family:'Schibsted Grotesk';src:url(${origin}/fonts/display.woff2) format('woff2');font-weight:400 900;font-display:swap}` +
    `@font-face{font-family:'Instrument Sans';src:url(${origin}/fonts/body.woff2) format('woff2');font-weight:400 700;font-display:swap}</style>`;
  return page.includes('</head>') ? page.replace('</head>', `${faces}</head>`) : faces + page;
}

async function cards(
  id: string | number | null,
  method: string,
  params: Record<string, any>,
  apps: Apps | undefined,
  origin: string,
  media?: string,
  trace?: (card: string) => Promise<string>,
) {
  const all = apps
    ? CARD_LIST.filter(({ card }) => apps[card]).map(({ card, ...about }) => ({
        uri: CARDS[card],
        name: card,
        ...about,
        mimeType: CARD_TYPE,
      }))
    : [];
  if (method === 'resources/list') return success(id, { resources: all });
  const card = apps && CARD_LIST.find((c) => CARDS[c.card] === params.uri && apps[c.card])?.card;
  if (card) {
    // Every card sends its taps to this server (ADR-0049), and the probe's card a picked file, so each
    // may connect to it. The cards that play a brand's kept videos load them from the account page's
    // origin (ADR-0061).
    const plays = media && PLAYING.includes(card) ? [media] : [];
    const csp = {
      resourceDomains: [origin, HOST_FONTS, ...plays, ...(card === 'make' ? INSTAGRAM_IMAGES : [])],
      connectDomains: [origin],
    };
    const build = await buildOf(apps[card]!);
    return success(id, {
      contents: [
        {
          uri: CARDS[card],
          mimeType: CARD_TYPE,
          text: cardPage(apps[card]!, origin, build, trace ? await trace(card) : undefined),
          _meta: { ui: { prefersBorder: false, csp }, [BUILD_META]: build },
        },
      ],
    });
  }
  return failure(id, -32002, `Resource not found: ${params.uri}`);
}
const result = (
  id: string | number | null,
  data: unknown,
  brand?: Brand,
  lead?: string,
  plays?: Record<string, Play>,
  meta?: Record<string, unknown>,
) => {
  const answered = Array.isArray(data) ? { items: data } : (data as Record<string, unknown>);
  // Every answer names the brand it is about, so a reply can say it (HST-22).
  const named =
    brand && answered && typeof answered === 'object' && !('brand' in answered)
      ? { brand, ...answered }
      : answered;
  // An answer that links kept videos carries their signed links, for its card and the person (ADR-0061).
  const structured = plays && Object.keys(plays).length > 0 ? { ...named, plays } : named;
  const leads = [lead, structured !== named ? PLAYS_LEAD : undefined].filter(Boolean).join('\n');
  const text = JSON.stringify(structured, null, 1);
  // Where the card's taps go rides in _meta, which hosts hand the card and not the model (ADR-0049).
  return success(id, {
    content: [{ type: 'text', text: leads ? `${leads}\n${text}` : text }],
    structuredContent: structured,
    ...(meta ? { _meta: meta } : {}),
  });
};

/**
 * Signed links for the brand's kept videos an answer links (ADR-0061, CNT-40), so the card that shows
 * the answer plays them with no call of its own, and the person is never handed a link that asks them
 * to sign in.
 */
async function playsIn(
  data: unknown,
  media: NonNullable<Context['media']>,
): Promise<Record<string, Play> | undefined> {
  if (!media.play) return undefined;
  const links = new Set<string>();
  const walk = (value: unknown): void => {
    if (links.size >= MAX_PLAYS) return;
    if (typeof value === 'string') {
      if (value.startsWith(`${media.origin}/media/`)) links.add(value);
    } else if (Array.isArray(value)) value.forEach(walk);
    else if (value && typeof value === 'object') Object.values(value).forEach(walk);
  };
  walk(data);
  const plays: Record<string, Play> = {};
  for (const link of links) {
    const play = await media.play(link);
    if (play) plays[link] = play;
  }
  return plays;
}
const refused = (id: string | number | null, text: string) =>
  success(id, { content: [{ type: 'text', text }], isError: true });

/** A signed-in person who is no customer's user yet: account_status alone, with the link to subscribe. */
async function respondUnsubscribed(
  message: Message,
  person: string,
  billing: Billing | undefined,
  back: (state: string) => string,
) {
  const { id = null, method, params = {} } = message;
  const status = TOOLS.find((t) => t.name === 'account_status')!;
  if (method === 'initialize') return initialized(id, params);
  if (method === 'ping') return success(id, {});
  if (method === 'tools/list') return success(id, { tools: [listed(status)] });
  if (method === 'tools/call') {
    if (params.name !== status.name)
      return refused(
        id,
        'This account has no CMOKit subscription yet. Call account_status for the link to start one.',
      );
    if (!billing)
      return refused(
        id,
        'This account is not a user of any customer on this server. Ask whoever runs it to add you.',
      );
    const link = await billing.checkout(person, {
      successUrl: back('started'),
      cancelUrl: back('cancelled'),
    });
    return result(id, {
      access: 'none',
      connections: [],
      missing: [{ what: 'subscription', label: 'CMOKit', link }],
    });
  }
  return failure(id, -32601, `Method not found: ${method}`);
}

/**
 * A user's call. `unaccepted` is present while the person has not accepted the server's terms, and
 * makes the missing item that links to the page to accept them.
 */
async function respond(
  message: Message,
  context: Context,
  manage?: () => Promise<string | undefined>,
  unaccepted?: () => Promise<Record<string, unknown>>,
  apps?: Apps,
  tap?: (card: string, refused?: boolean, use?: TokenUse) => Promise<string>,
  copy?: (subject: string) => Promise<{ shown?: number; latest: number | null }>,
) {
  const { id = null, method, params = {} } = message;
  if (method === 'initialize') return initialized(id, params, apps);
  if (method === 'ping') return success(id, {});
  if (method === 'tools/list')
    return success(id, {
      tools: unaccepted
        ? TOOLS.filter((t) => t.name === 'account_status').map((t) => listed(t, apps))
        : listTools(apps),
    });
  if (method === 'resources/list' || method === 'resources/read') {
    // A card reports to the trace at an address sealed for the trace alone (ADR-0049).
    const trace = tap ? (card: string) => tap(card, false, 'trace') : undefined;
    return cards(
      id,
      method,
      params,
      apps,
      new URL(context.base).origin,
      context.media?.play ? context.media.origin : undefined,
      trace,
    );
  }
  if (method === 'tools/call') {
    const tool = offered(apps).find((t) => t.name === params.name);
    if (!tool) return failure(id, -32602, `Unknown tool: ${params.name}`);
    const isStatus = tool.name === 'account_status';
    if (!isStatus && unaccepted) return refused(id, UNACCEPTED);
    if (!isStatus && (await context.customer.access()) === 'lapsed') return refused(id, LAPSED);
    try {
      const { brand: _named, ...args } = (params.arguments ?? {}) as Record<string, unknown>;
      let data = await tool.call(args, context);
      if (isStatus && unaccepted) {
        const status = data as { missing: unknown[] };
        data = { ...status, missing: [await unaccepted(), ...status.missing] };
      }
      if (isStatus && manage) {
        // The status still answers when the billing portal cannot be reached.
        const link = await manage().catch(() => undefined);
        if (link)
          return result(
            id,
            { ...(data as Record<string, unknown>), subscription: { manage: link } },
            context.brand,
          );
      }
      const plays =
        context.media && tool.name !== 'media_play'
          ? await playsIn(data, context.media)
          : undefined;
      const shown = tool.card && apps?.[tool.card] ? tool.card : undefined;
      // Where the card's taps go, and the read that shows the card as it stands whenever it is seen again.
      const fresh = shown ? freshOf(shown, args, data) : undefined;
      // Which copy this is: Claude showing the card makes it the newest; a tap's answer says which is.
      const seen = shown && fresh && copy ? await copy(subjectOf(shown, fresh)) : undefined;
      const kept = {
        ...(shown && tap ? { [TAP_META]: await tap(shown) } : {}),
        ...(fresh ? { [FRESH_META]: fresh } : {}),
        ...(seen?.shown !== undefined ? { [SHOWN_META]: seen.shown } : {}),
        ...(seen?.latest != null ? { [LATEST_META]: seen.latest } : {}),
      };
      const meta = Object.keys(kept).length ? kept : undefined;
      return result(
        id,
        data,
        tool.name === BRANDS_LIST ? undefined : context.brand,
        shown ? tool.lead : undefined,
        plays,
        meta,
      );
    } catch (error) {
      if (error instanceof Refusal || (error as Error).name === 'Refusal') {
        // A refusal keeps the card's tap address too, so the card's next tap still reaches CMOKit itself.
        const shown = tool.card && apps?.[tool.card] ? tool.card : undefined;
        const meta = shown && tap ? { _meta: { [TAP_META]: await tap(shown, true) } } : {};
        return success(id, {
          content: [{ type: 'text', text: (error as Error).message }],
          isError: true,
          ...meta,
        });
      }
      throw error;
    }
  }
  return failure(id, -32601, `Method not found: ${method}`);
}

/**
 * Where Meta sends a brand's user back after they connected the brand's Instagram. Either way they go
 * back to the account page, which says whether it worked. Only the browser that started the
 * connection can finish it.
 */
async function instagramCallback(
  request: Request,
  url: URL,
  instagram: InstagramApp,
  meta: MetaAdsApp | undefined,
  customerOf: ContentServerOptions['customer'],
  origin: string,
): Promise<Response> {
  const state = url.searchParams.get('state')?.match(INSTAGRAM_STATE);
  if (!state) return gonePage();
  const [, slug = '', nonce = ''] = state;
  if (startedIn(request) !== nonce) return gonePage();
  const customer = customerOf(slug);
  const start = await customer.instagramTake(nonce);
  if (!start) return gonePage();
  // Instagram is connected from the waitlist tab, and the ad accounts from the home tab.
  const ads = start.kind === 'ads' ? meta : undefined;
  const page = ads ? '/?meta' : '/waitlist?instagram';
  const back = (outcome: string) =>
    new Response(null, {
      status: 303,
      headers: { location: `${origin}${page}=${outcome}`, 'set-cookie': STARTED_DONE },
    });
  const code = url.searchParams.get('code');
  if (!code || (start.kind === 'ads' && !ads)) return back('failed');
  try {
    if (ads) {
      const connected = await ads.connect(code);
      await customer.metaSave(start.person, connected.id, connected.token, connected.adAccounts);
    } else {
      const connected = await instagram.connect(code);
      await customer.instagramSave(
        start.person,
        connected.id,
        connected.username,
        connected.token,
        connected.page,
      );
    }
  } catch (error) {
    if ((error as Error).name === 'MetaError') return back('failed');
    throw error;
  }
  return back('connected');
}

async function connectPage(request: Request, url: URL, customer: CustomerPages): Promise<Response> {
  if (request.method === 'GET') {
    const token = url.searchParams.get('t') ?? '';
    const link = token ? await customer.linkFor(token) : undefined;
    if (!link) return gonePage();
    return keyPage({ label: link.label, help: link.help, token });
  }
  if (request.method === 'POST') {
    const form = await request.formData();
    const token = String(form.get('t') ?? '');
    const key = String(form.get('key') ?? '');
    const link = token ? await customer.linkFor(token) : undefined;
    if (!link) return gonePage();
    const result = await customer.connect(token, key);
    return result.ok
      ? donePage(link.label, result.calendar)
      : keyPage({ label: link.label, help: link.help, token, problem: result.problem });
  }
  return new Response(null, { status: 405, headers: { allow: 'GET, POST' } });
}

async function acceptPage(
  request: Request,
  url: URL,
  customer: CustomerPages,
  read: () => Promise<Terms | undefined>,
): Promise<Response> {
  const terms = await read();
  if (!terms) return new Response('Not found', { status: 404 });
  if (request.method === 'GET') {
    const token = url.searchParams.get('t') ?? '';
    if (!token || !(await customer.termsFor(token))) return gonePage();
    return termsPage({ url: terms.url, version: terms.version, token });
  }
  if (request.method === 'POST') {
    const form = await request.formData();
    const token = String(form.get('t') ?? '');
    if (form.get('accept') !== 'yes')
      return termsPage({
        url: terms.url,
        version: terms.version,
        token,
        problem: 'Tick the box to accept the terms.',
      });
    return token && (await customer.acceptTerms(token, terms.version))
      ? acceptedPage()
      : gonePage();
  }
  return new Response(null, { status: 405, headers: { allow: 'GET, POST' } });
}

/**
 * The cards a card opens in its own frame, each by a tool that shows it (ADR-0049): a button that opens
 * the next step's card calls that tool on the tap and shows its answer in place, as no host has to take
 * a card's message to Claude. Its answer carries the opened card's own tap address.
 */
export const OPENS: Record<string, { card: string; tool: string }[]> = {
  brief: [{ card: 'make', tool: 'piece_make' }],
  make: [
    { card: 'boost', tool: 'boost_propose' },
    { card: 'brief', tool: 'piece_show' },
  ],
  status: [
    { card: 'brief', tool: 'piece_show' },
    { card: 'make', tool: 'piece_make' },
    { card: 'boost', tool: 'boost_results' },
    { card: 'plan', tool: 'experiment_show' },
  ],
};

/** Whether a card's tap may call a tool: one of its own, media_play, or the tool that opens a card it opens. */
const tappable = (card: string, tool: { name: string; card?: string }): boolean =>
  tool.card === card ||
  tool.name === 'media_play' ||
  (OPENS[card] ?? []).some((o) => o.tool === tool.name);

/**
 * A tap on a card, by the address its answer carried (ADR-0049, CNT-34): one of that card's own tools, or
 * the tool that shows a card it opens in place (OPENS), run as the person the address names, on its brand, exactly as the call the host would have made,
 * and answered as that tool's result. Open to any origin, as a card's frame has none of its own: the
 * sealed token alone says who taps. Every card plays the brand's videos, so media_play is every card's.
 */
async function tapped(
  request: Request,
  token: string,
  secret: string | undefined,
  serve: (
    checked: { person: string; customer: string },
    slug: string,
    message: Message,
    card: string,
  ) => Promise<Response>,
  customerOf: (slug: string) => CustomerCalls,
): Promise<Response> {
  const cors = {
    'access-control-allow-origin': '*',
    'access-control-allow-methods': 'POST, OPTIONS',
    'access-control-allow-headers': 'content-type',
  };
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (request.method !== 'POST')
    return new Response(null, { status: 405, headers: { ...cors, allow: 'POST, OPTIONS' } });
  const no = (text: string, status = 200) =>
    Response.json({ content: [{ type: 'text', text }], isError: true }, { status, headers: cors });
  const tap = secret ? await tapOf(token, secret) : undefined;
  // A tap CMOKit refuses is traced too, with why, so the trace shows a tap that arrived and went no further.
  const refuse = async (why: string, text: string, status?: number) => {
    const row = {
      source: 'server' as const,
      event: 'tap-refused',
      fields: { why, ...(tap ? { card: tap.card } : {}) },
    };
    logTrace(tap?.brand, row);
    if (tap)
      await customerOf(tap.brand)
        .traceAdd(row)
        .catch(() => undefined);
    return no(text, status);
  };
  if (!tap)
    return refuse(
      secret ? 'token lapsed or not sealed here' : 'no tap secret on this server',
      'This card has been open too long for CMOKit to take its tap. Ask Claude to show it again.',
      TAP_LAPSED,
    );
  let call: { name?: unknown; arguments?: unknown; [CALL_META]?: Record<string, unknown> };
  try {
    call = JSON.parse(await request.text());
  } catch {
    return refuse('not JSON', 'Send the tool and its arguments as JSON.', 400);
  }
  const tool = TOOLS.find((t) => t.name === call?.name);
  if (!tool || !tappable(tap.card, tool))
    return refuse(
      `tool ${String(call?.name).slice(0, 40)} is not this card's`,
      `That is not a tool this card calls.`,
      403,
    );
  const args =
    call.arguments && typeof call.arguments === 'object' && !Array.isArray(call.arguments)
      ? call.arguments
      : {};
  let response: Response;
  try {
    response = await serve(
      { person: tap.person, customer: tap.brand },
      tap.brand,
      {
        jsonrpc: '2.0',
        id: 0,
        method: 'tools/call',
        params: {
          name: tool.name,
          arguments: { ...args, brand: tap.brand },
          ...(typeof call[CALL_META]?.[CARD_CALL_KEY] === 'string'
            ? { [CALL_META]: { [CARD_CALL_KEY]: call[CALL_META][CARD_CALL_KEY] } }
            : {}),
        },
      },
      tap.card,
    );
  } catch (error) {
    // Whatever breaks, the card gets an answer it can read, and the trace says why.
    return refuse(
      `broke: ${(error instanceof Error ? error.message : String(error)).slice(0, 200)}`,
      'CMOKit hit a problem and saved nothing. It is logged for a fix.',
      500,
    );
  }
  if (!response.headers.get('content-type')?.includes('json'))
    return no(`CMOKit did not take the tap: ${(await response.text()) || response.status}`);
  const body = (await response.json()) as { result?: object; error?: { message?: string } };
  return body.result
    ? Response.json(body.result, { headers: cors })
    : no(`CMOKit did not take the tap: ${body.error?.message ?? 'no answer'}`);
}

/** Where a card sends what it sees to the trace (ADR-0049), with a token sealed like a tap's. */
export const TRACE_PATH = '/trace';
const TRACE = /^\/trace\/([A-Za-z0-9_-]{40,600})$/;
/** The key in a card page's _meta that names its build, which the trace records with each fetch. */
const BUILD_META = 'cmokit/build';

/**
 * Traces a call a user made, by the host or by a tap (ADR-0049): a card's page fetched and its build, or a
 * tool called, the card it came from and whether it saved. Tracing never stops the call it traces.
 */
async function traceServed(
  customer: CustomerCalls,
  brand: string,
  message: Message,
  answer: unknown,
  tapping?: string,
): Promise<void> {
  let row: Omit<TraceRow, 'at'> | undefined;
  const result = (answer as { result?: Record<string, any>; error?: { message?: string } }).result;
  if (message.method === 'resources/read') {
    const content = result?.contents?.[0];
    row = {
      source: 'server',
      event: 'card-fetched',
      fields: {
        card: String(message.params?.uri ?? ''),
        build: content?._meta?.[BUILD_META] ?? 'none',
      },
    };
  } else if (message.method === 'tools/call' && message.params?.name !== 'card_trace') {
    const name = String(message.params?.name ?? '');
    const tool = TOOLS.find((t) => t.name === name);
    const text = result?.content?.find((c: { type: string }) => c.type === 'text')?.text;
    const outcome = !result ? 'failed' : result.isError ? 'refused' : 'done';
    row = {
      source: 'server',
      event: tapping ? 'tap' : 'call',
      fields: {
        tool: name,
        by: tapping ? 'tap' : 'host',
        ...((tapping ?? tool?.card) ? { card: tapping ?? tool!.card! } : {}),
        outcome,
        ...(outcome !== 'done'
          ? {
              detail: String(
                text ?? (answer as { error?: { message?: string } }).error?.message ?? '',
              ),
            }
          : {}),
        ...(tool?.card ? { tap_address: Boolean(result?._meta?.[TAP_META]) } : {}),
      },
    };
  }
  if (!row) return;
  logTrace(brand, row);
  await customer
    .traceAdd(row)
    .catch((error: Error) =>
      console.log(JSON.stringify({ trace: 'not-kept', why: error.message })),
    );
}

/**
 * What a card reports of itself (ADR-0049): that it loaded, the answers it got, each tap and the way it
 * went. It comes by fetch, or by an image's address where the card's connections are blocked, so the
 * trace shows that too. The address is sealed for the brand and person whose host fetched the card,
 * and is still taken after it lapses, marked so, as a card the host kept from an earlier fetch reports
 * with it; it lets a card add to its brand's trace and nothing else. Open to any origin, as a card's
 * frame has none of its own.
 */
async function cardTraced(
  request: Request,
  url: URL,
  token: string,
  secret: string | undefined,
  customerOf: (slug: string) => CustomerCalls,
): Promise<Response> {
  const cors = {
    'access-control-allow-origin': '*',
    'access-control-allow-methods': 'GET, POST, OPTIONS',
    'access-control-allow-headers': 'content-type',
  };
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (request.method !== 'POST' && request.method !== 'GET')
    return new Response(null, { status: 405, headers: { ...cors, allow: 'GET, POST, OPTIONS' } });
  const sealed = secret
    ? await tapOf(token, secret, Date.now(), { lapsed: true, use: 'trace' })
    : undefined;
  if (!sealed) return new Response(null, { status: 404, headers: cors });
  let body: unknown;
  try {
    body =
      request.method === 'POST'
        ? { ...JSON.parse((await request.text()).slice(0, 4000)), via: 'fetch' }
        : {
            ...JSON.parse(
              atob((url.searchParams.get('r') ?? '').replace(/-/g, '+').replace(/_/g, '/')).slice(
                0,
                4000,
              ),
            ),
            via: 'image',
          };
  } catch {
    return new Response(null, { status: 400, headers: cors });
  }
  const report = cardReport(body);
  if (!report) return new Response(null, { status: 400, headers: cors });
  const lapsed = sealed.expires * 1000 < Date.now();
  const row = {
    source: 'card' as const,
    event: report.event,
    fields: { card: sealed.card, ...report.fields, ...(lapsed ? { lapsed } : {}) },
  };
  logTrace(sealed.brand, row);
  await customerOf(sealed.brand)
    .traceAdd(row)
    .catch(() => undefined);
  return new Response(null, { status: 204, headers: cors });
}

/** Where the upload test's card sends a picked file, with its sealed token. */
const PROBE = new RegExp(`^${PROBE_PATH}/([A-Za-z0-9_-]{40,600})$`);

/**
 * The upload probe's end: reads a file a card sends, counts its bytes, and keeps none of it, so a
 * test of picking and uploading on a card shows what arrived. It reads a file only at an address
 * sealed for the upload test (its token's use is `probe`), which only the card upload_probe opens
 * holds, and that has not lapsed; it answers any origin, as a card's taps do.
 */
async function probe(
  request: Request,
  token: string,
  secret: string | undefined,
): Promise<Response> {
  const cors = {
    'access-control-allow-origin': '*',
    'access-control-allow-methods': 'POST, OPTIONS',
    'access-control-allow-headers': 'content-type',
  };
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (request.method !== 'POST' || !request.body)
    return new Response(null, { status: 405, headers: { ...cors, allow: 'POST, OPTIONS' } });
  if (!secret || !(await tapOf(token, secret, Date.now(), { use: 'probe' })))
    return Response.json(
      { error: 'This upload link has lapsed. Open the upload test again.' },
      { status: 401, headers: cors },
    );
  const reader = request.body.getReader();
  let bytes = 0;
  let head = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (bytes < 12)
      head += [...value.subarray(0, 12 - bytes)]
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    bytes += value.byteLength;
    if (bytes > MAX_CLIP) {
      await reader.cancel();
      return Response.json(
        { error: 'Larger than the largest clip.' },
        { status: 413, headers: cors },
      );
    }
  }
  return Response.json(
    { bytes, type: request.headers.get('content-type') ?? '', head },
    { headers: cors },
  );
}

const success = (id: string | number | null, result: object) => ({ jsonrpc: '2.0', id, result });
const failure = (id: string | number | null, code: number, message: string) => ({
  jsonrpc: '2.0',
  id,
  error: { code, message },
});
