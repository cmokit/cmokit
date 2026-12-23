// The one-time pages: on one a person enters a key for a vendor that only issues keys (ADR-0019), and
// the key travels from the person's browser to the content server, never through a conversation; on
// another a user accepts the server's terms (ADR-0039). The account page shows a signed-in person their
// account (ADR-0041), where they add a brand (ADR-0042), switch between their brands and invite
// someone to one (HST-10, HST-21), and run the brand's waitlist (ADR-0043); it is
// React, made by the package's build (ADR-0051), and this module wraps it in its page. Every page
// wears CMOKit's own look, shared with the sign-in pages (ADR-0046).

import { HEADER, ICON_LINK, LOOK } from '@cmokit/issuer/look';
import type { InstagramAccount, MetaAds, WaitlistEntry } from './customer.ts';
import type { Uploads } from './make.ts';

export function keyPage(page: {
  label: string;
  help: string;
  token: string;
  problem?: string;
}): Response {
  return html(
    `<h1>Connect ${escape(page.label)}</h1>
<p>${escape(page.help)}</p>
${page.problem ? `<p role="alert"><strong>${escape(page.problem)}</strong></p>` : ''}
<form method="post">
  <input type="hidden" name="t" value="${escape(page.token)}">
  <label for="key">${escape(page.label)} API key</label>
  <input id="key" name="key" type="password" autocomplete="off" required>
  <button type="submit" class="primary">Connect</button>
</form>
<p>CMOKit checks the key with ${escape(page.label)}, keeps it encrypted for this account alone, and never shows it again.</p>`,
    page.problem ? 400 : 200,
  );
}

export function donePage(label: string, calendar: string): Response {
  return html(
    `<h1>${escape(label)} is connected</h1>
<p>CMOKit can now read the calendar ${escape(calendar)}. Close this page and go back to Claude.</p>`,
    200,
  );
}

export function gonePage(): Response {
  return html(
    '<h1>This link has expired</h1><p>It was already used, or is more than a few minutes old. Ask Claude for a new one.</p>',
    410,
  );
}

/** The one-time page on which a user accepts the server's terms (ADR-0039). */
export function termsPage(page: {
  url: string;
  version: string;
  token: string;
  problem?: string;
}): Response {
  return html(
    `<h1>CMOKit beta terms</h1>
<p>Before you use CMOKit, read <a href="${escape(page.url)}" target="_blank" rel="noopener noreferrer">the beta terms</a> (version ${escape(page.version)}).</p>
${page.problem ? `<p role="alert"><strong>${escape(page.problem)}</strong></p>` : ''}
<form method="post">
  <input type="hidden" name="t" value="${escape(page.token)}">
  <label><input type="checkbox" name="accept" value="yes" required> I have read and accept the beta terms.</label>
  <button type="submit" class="primary">Accept</button>
</form>`,
    page.problem ? 400 : 200,
  );
}

export function acceptedPage(): Response {
  return html(
    '<h1>You accepted the beta terms</h1><p>Close this page and go back to Claude, and ask it to carry on.</p>',
    200,
  );
}

const SUBSCRIPTION = {
  started: [
    'Your trial has started',
    'Close this page and go back to Claude, and ask it to carry on setting up.',
  ],
  cancelled: [
    'No subscription was started',
    'Nothing was charged. Close this page and go back to Claude whenever you are ready.',
  ],
  managed: ['You are back from billing', 'Close this page and go back to Claude.'],
} as const;

/** Where the payment processor's hosted pages send the person back to. */
export function subscriptionPage(state: string): Response {
  const [title, text] = SUBSCRIPTION[state as keyof typeof SUBSCRIPTION] ?? SUBSCRIPTION.managed;
  return html(`<h1>${title}</h1><p>${text}</p>`, 200);
}

/** What the account page shows. Absent `customer` means the person is no customer's user yet. */
/**
 * The form field naming the brand the page that sent a change showed, which the change acts on, never
 * the brand a cookie last named, which another tab may have changed since.
 */
export const SHOWN = 'shown';

export interface AccountView {
  email: string | null;
  /** The Instagram handle they signed in with, for a person who proved no address (ADR-0048). */
  handle?: string;
  /** The line shown after a change made on the page, as an error when the change failed. */
  notice?: { text: string; tone: 'info' | 'error' };
  /**
   * For a person nobody activated, where CMOKit's waitlist is joined, or null when no site of its
   * is known; absent where a person subscribes instead.
   */
  join?: string | null;
  /** Whether the person can delete their account here (ADR-0053). */
  deletable?: boolean;
  /** The email addresses the person signs in with, their primary marked (ADR-0082). */
  emails?: { address: string; primary: boolean }[];
  /** Whether the person can make another address their primary, and remove one, here. */
  editEmails?: boolean;
  /** The other ways in the person signs in to their account with, as the page names them (ADR-0018). */
  ways?: string[];
  /** Whether the person can add another way in, or an email address, here. */
  addWay?: boolean;
  /** The one way in of an account that has only one, by its plain name, which the page asks them to add a second to. */
  alone?: string;
  /** A piece's upload page (ADR-0059), when that is the page shown. */
  upload?: UploadView;
  /** A brand's new invite link (HST-21), when that is the page shown: the brand's name, if it has one, and the link to send. */
  invite?: { name: string | null; link: string };
  /** Which step of deleting the shown brand the page shows: what goes with it, or the typed confirmation. */
  deleting?: 'ask' | 'confirm';
  /** A brand just deleted, by the name the person gave it, and the brand they are on now. */
  deleted?: { name: string | null; next: string | null };
  customer?: {
    /** The brand's slug, the name it goes by when signing in and in settings. */
    slug: string;
    /** Whether the person can add another brand here. */
    addBrand: boolean;
    /** Every brand the person is a user of, this one among them, with the name the person gave it. */
    brands: { slug: string; name: string | null }[];
    /** Whether the person can name this brand here. */
    rename: boolean;
    /** Whether the person can invite someone to this brand here (HST-21). */
    invite?: boolean;
    /** Whether the person can delete this brand here: any but their last brand and CMOKit's own. */
    deletable?: boolean;
    /**
     * The brand's users, each by the address or handle they sign in with, and the invites still
     * waiting, with who made each and until when it works (HST-21). Any user removes another or
     * cancels an invite.
     */
    people?: {
      users: { person: string; label: string; you: boolean }[];
      invites: { id: string; by: string; expires: string }[];
    };
    /** The brand's waitlist, ranked by referrals, and how a site joins it (ADR-0043). */
    waitlist?: {
      people: WaitlistEntry[];
      /** The site addresses whose pages may add people. */
      sites: string[];
      /** The form and script a site pastes into a page. */
      snippet: string;
      /** Whether activating someone on this list lets them use CMOKit itself, as on CMOKit's own brand. */
      grantsCmokit: boolean;
      /** The brand's own Instagram account, when an Instagram app is set up (ADR-0045); null until connected. */
      instagram?: InstagramAccount | null;
    };
    /** The brand's Meta ad accounts, when the Meta app has its ads configuration (ADR-0054); null until connected. */
    meta?: MetaAds | null;
    access: string;
    /** Each connection by its vendor's id, the name the page shows for it, and what it connected. */
    connections: { vendor: string; label: string; name: string }[];
    missing: { label: string; link: string; optional: boolean }[];
    /** The approved brand context, its sections in their order, with titles to show. */
    brand: {
      version: number;
      at: string | null;
      sections: { title: string; text: string }[];
      offers: string[];
    };
    terms?: { accepted: boolean; version: string; url: string; link?: string };
    manage?: string | undefined;
    /**
     * What the brand's setup shows as done beyond the brand context: Claude connected, a visit counted
     * on a page with the brand's form (ADR-0050), and a first piece planned; with the address Claude
     * connects to.
     */
    setup?: {
      claude: boolean;
      measured: boolean;
      planned: boolean;
      home: string;
      connector: string;
    };
  };
}

/** What the upload page shows, beside the piece: the brand, and how files are sent (ADR-0059). */
export interface UploadView extends Uploads {
  brand: { slug: string; name: string | null };
  /** The size of each part a file is sent in, and the largest clip and voiceover kept. */
  part: number;
  maxClip: number;
  maxVoice: number;
  /** The card it opens on, counting from 0: a beat's, in order, then the voiceover's; from the link's beat or step. */
  at: number;
}

/**
 * The account page's three tabs, each at a path of its own, with the bottom tab bar between them, and
 * pages with no tab bar: a piece's upload page, a brand's new invite link, the steps of deleting a
 * brand and the page after it.
 */
export type AccountTab =
  'home' | 'waitlist' | 'account' | 'upload' | 'invite' | 'delete' | 'deleted';

/**
 * The account page as the content package's build makes it (ADR-0051): React that renders a view to
 * HTML on the server, and the script and stylesheet that make the same view interactive in the
 * browser.
 */
export interface Portal {
  render(view: AccountView, tab: AccountTab): string;
  script: string;
  style: string;
}

/** The address the account page's script is served at, which changes whenever the script does. */
export function portalScript(portal: Portal): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < portal.script.length; i++)
    hash = Math.imul(hash ^ portal.script.charCodeAt(i), 0x01000193);
  return `/portal.js?v=${(hash >>> 0).toString(36)}`;
}

/**
 * A signed-in person's account (ADR-0041, ADR-0051), rendered on the server, with the view handed to
 * the page's script as data so the same page becomes interactive: Home is the brand, its setup,
 * access, terms, connections and brand context; Waitlist is the brand's waitlist; Account is the
 * person, their brands, the export and signing out. Every change still posts a form to the server.
 */
export function portalPage(portal: Portal, view: AccountView, tab: AccountTab): Response {
  // In a script element only "</" ends it early, so "<" is written as its escape.
  const data = JSON.stringify({ view, tab }).replace(/</g, '\\u003c');
  return new Response(
    `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="color-scheme" content="light dark"><meta name="referrer" content="same-origin"><title>CMOKit</title>
${ICON_LINK}
<style>${portal.style}</style>
</head><body>
<div id="root">${portal.render(view, tab)}</div>
<script type="application/json" id="portal-view">${data}</script>
<script type="module" src="${portalScript(portal)}"></script>
</body></html>`,
    {
      status: 200,
      headers: {
        'content-type': 'text/html; charset=utf-8',
        'cache-control': 'no-store',
        // As the other pages, with the page's own script from this origin and nothing inline; the upload
        // page sends files to this origin, and plays back a recording it just made.
        'content-security-policy':
          "default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; font-src 'self'; img-src 'self'; connect-src 'self'; media-src blob:; form-action 'self' https://www.facebook.com; frame-ancestors 'none'; base-uri 'none'",
      },
    },
  );
}

/**
 * Inviting someone to a brand (HST-21): the question an invitee answers, signed in to their own
 * account, or the word that an invite is used or expired. The link a user sends, once made, is the
 * account page's (`invite`), so it can be copied with a button.
 */
export function invitePage(
  page: { kind: 'ask'; name: string | null } | { kind: 'gone' },
  setCookie?: string,
): Response {
  const brand = (name: string | null) => (name ? escape(name) : 'this brand');
  let response: Response;
  if (page.kind === 'ask') {
    response = html(
      `<h1>Join ${brand(page.name)} on CMOKit?</h1>
<p>A user of this brand invited you. Joining makes you a user of it too, with your own account: you see and change its brand context, content and waitlist, as its other users do.</p>
<form method="post" action="/invite">
  <button type="submit" class="primary">Join ${brand(page.name)}</button>
</form>
<p><a href="/">Not now</a></p>`,
      200,
    );
  } else {
    response = html(
      '<h1>This invite has expired</h1><p>It was already used, or is more than a week old. Ask whoever invited you for a new one.</p><p><a href="/">Go to your account</a></p>',
      410,
    );
  }
  if (setCookie) response.headers.append('set-cookie', setCookie);
  return response;
}

/**
 * A connection's page, which Claude's links open (ADR-0019). A connection not there yet has one button
 * that connects it: the event platform's opens the one-time page for its key, and Instagram's and Meta's
 * start Meta's login for the brand. Meta's login for ad accounts gives a system user's token, which Meta
 * does not support on phones (ADR-0054). A connection that is there shows what it is connected as, and a
 * button that disconnects it.
 */
export function connectPage(
  page: {
    vendor: 'events' | 'instagram' | 'meta';
    /** The brand the page acts on, which each of its forms names (SHOWN). */
    slug: string;
    name: string | null;
    label: string;
    connected: string | null;
  },
  setCookie: string,
): Response {
  const brand = page.name ? ` for ${escape(page.name)}` : '';
  const label = escape(page.label);
  const shown = `<input type="hidden" name="${SHOWN}" value="${escape(page.slug)}">`;
  const back = page.vendor === 'instagram' ? '/waitlist' : '/';
  let body: string;
  if (page.connected !== null) {
    const what =
      page.vendor === 'meta'
        ? 'CMOKit forgets the ad accounts it was given and can no longer promote posts. Your ad accounts at Meta are unchanged.'
        : page.vendor === 'instagram'
          ? 'CMOKit can no longer read your Reels, count comments on them, or read your messages.'
          : 'CMOKit forgets its key and can no longer read your events.';
    body = `<h1>${label}${brand}</h1>
<p>Connected: ${escape(page.connected)}.</p>
<p>${what} Connecting again takes a new sign-in.</p>
<form method="post" action="/${page.vendor}/disconnect">
  ${shown}
  <button type="submit">Disconnect ${label}</button>
</form>
<p><a href="${back}">Keep it connected</a></p>`;
  } else if (page.vendor === 'meta') {
    body = `<h1>Connect Meta ads${brand}</h1>
<p>Meta asks you to pick your business portfolio, its ad accounts, Pages and Instagram accounts. No ad runs without your approval.</p>
<p><strong>Use a computer.</strong> Meta connects ad accounts only in a computer's web browser, and on a phone it answers that you don't have access. If you are on your phone, open this page on your computer.</p>
<form method="post" action="/meta/connect">
  ${shown}
  <button type="submit" class="primary">Connect Meta ads</button>
</form>
<p><a href="/">Not now</a></p>`;
  } else if (page.vendor === 'instagram') {
    body = `<h1>Connect Instagram${brand}</h1>
<p>Connect your brand's Instagram business or creator account to post, read results, and answer messages. People on your waitlist then comment their code on your Reels, and each Reel they comment on moves them up. CMOKit sends a reply to a message only when you tap Send on it.</p>
<form method="post" action="/instagram/connect">
  ${shown}
  <button type="submit" class="primary">Connect Instagram</button>
</form>
<p><a href="/waitlist">Not now</a></p>`;
  } else {
    body = `<h1>Connect ${label}${brand}</h1>
<p>CMOKit reads your events and their registrations with a key from ${label}. The next page asks for it, and the key is kept sealed, never shown to Claude.</p>
<form method="post" action="/events/connect">
  ${shown}
  <button type="submit" class="primary">Connect ${label}</button>
</form>
<p><a href="/">Not now</a></p>`;
  }
  const response = html(body, 200);
  response.headers.append('set-cookie', setCookie);
  return response;
}

export function signedOutPage(): Response {
  return html('<h1>You are signed out</h1><p><a href="/">Sign in again</a></p>', 200);
}

/** Why a way in was not added to the account, in the sign-in's own words, with the way back (ADR-0018). */
export function wayProblemPage(message: string, setCookies: string[] = []): Response {
  const response = html(
    `<h1>This sign-in can't go on</h1><p>${escape(message)}</p><p><a href="/account">Account</a></p>`,
    409,
  );
  for (const value of setCookies) response.headers.append('set-cookie', value);
  return response;
}

/** What a person sees once their account is deleted (ADR-0053). */
export function deletedPage(): Response {
  return html(
    '<h1>Your account is deleted</h1><p>CMOKit no longer holds your brands, their content or your sign-in. ' +
      'If you used Instagram with CMOKit, you can also remove CMOKit in Instagram, under Settings &gt; Website permissions &gt; Apps and websites.</p>',
    200,
  );
}

/**
 * A kept video on a page of its own, from a signed link (ADR-0061): the card's fallback where the card
 * cannot play it. It plays at once, muted as a phone allows, and Save video downloads it, so a phone
 * keeps it in Files or Photos. No script, no sign-in. A lapsed link says to open the card again.
 */
export function watchPage(play: string | undefined): Response {
  const body = play
    ? `<video src="${escape(play)}" controls playsinline autoplay muted preload="auto"></video>
<a class="save" href="${escape(`${play}&dl=1`)}" download>Save video</a>`
    : '<p>This link has run out. Open the card in Claude again to watch it.</p>';
  return new Response(
    `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="referrer" content="no-referrer"><title>CMOKit</title>
<style>html,body{margin:0;height:100%;background:#1f1c18;color:#fffcf6;font-family:system-ui,sans-serif}
body{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;padding:16px;box-sizing:border-box}
video{width:100%;max-width:440px;max-height:calc(100% - 80px);aspect-ratio:9/16;background:#000;border-radius:12px;object-fit:contain}
.save{display:block;width:100%;max-width:440px;box-sizing:border-box;text-align:center;padding:14px;border-radius:12px;background:#fffcf6;color:#1f1c18;font-weight:600;text-decoration:none}
p{max-width:320px;text-align:center;line-height:1.5}</style>
</head><body>
${body}
</body></html>`,
    {
      status: play ? 200 : 410,
      headers: {
        'content-type': 'text/html; charset=utf-8',
        'cache-control': 'no-store',
        'content-security-policy':
          "default-src 'none'; style-src 'unsafe-inline'; media-src 'self'; frame-ancestors 'none'; base-uri 'none'",
        'x-content-type-options': 'nosniff',
      },
    },
  );
}

function html(body: string, status: number): Response {
  return new Response(
    `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="same-origin"><title>CMOKit</title>
${ICON_LINK}
<style>${LOOK}</style>
</head><body>
${HEADER}
${body}
</body></html>`,
    {
      status,
      headers: {
        'content-type': 'text/html; charset=utf-8',
        'cache-control': 'no-store',
        // Connect Instagram posts to this origin, which answers with a redirect to Facebook's login, and a
        // browser holds a form's redirects to form-action too: without Facebook here, Chrome stops there.
        'content-security-policy':
          "default-src 'none'; style-src 'unsafe-inline'; font-src 'self'; img-src 'self'; form-action 'self' https://www.facebook.com; frame-ancestors 'none'",
      },
    },
  );
}

function escape(text: string): string {
  return text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}
