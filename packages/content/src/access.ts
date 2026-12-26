// What the content server's pages and its access checks need, shared by the server (index.ts) and the
// account page (account.ts) so neither imports the other: how a token is checked, the calls the pages
// make on a brand's records, the terms every user accepts, the lifecycle's billing links, and the check
// that a person accepted the current terms.

import type {
  InstagramAccount,
  InstagramStart,
  MetaAds,
  WaitlistDetails,
  WaitlistEntry,
  WaitlistJoined,
} from './customer.ts';
import type { InstagramPage } from './instagram.ts';
import type { Uploads } from './make.ts';
import type { AdAccount } from './meta.ts';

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
    beats?: unknown,
  ): Promise<{ uploads: Uploads; replaced: string[] }>;
  pieceVoiceUse(person: string, id: string): Promise<{ uploads: Uploads; replaced: string[] }>;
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
