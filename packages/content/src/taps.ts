// A card's taps reach CMOKit without the host (ADR-0049, CNT-34). A host may refuse, or answer without
// making, the tool calls a card asks it to make, so every answer a card shows carries, beside what the
// model reads, the address a tap on that card goes to. The address holds a token sealed with AES-GCM
// that names the brand, the person and the card, and lapses on its own: a tap there runs one of that
// card's own tools as that person, as if the host had made the call. Only the card holds it, so only
// the person's tap uses it. An address works once (ADR-0089): each answer to a tap carries the card's
// next one, so a card in use always holds a fresh address, and one used again is refused.

/**
 * How long a card's tap address lasts once it is given: an hour, the inactivity limit NIST SP 800-63B-4
 * sets at AAL2. Each tap's answer gives the next address, so the hour runs from the card's last tap.
 */
export const TAP_SECONDS = 3600;

/**
 * The status CMOKit answers a tap with when its address lapsed or was not sealed here, so the card makes
 * the call through Claude instead (ADR-0049).
 */
export const TAP_LAPSED = 401;
/** Where a card's tap goes, with its token. */
export const TAP = /^\/tap\/([A-Za-z0-9_-]{40,600})$/;
/** The key in an answer's _meta that carries the address, which hosts hand the card and not the model. */
export const TAP_META = 'cmokit/tap';
/**
 * The key in a card's call's _meta that says the call reads for this card and opens no other, so its
 * answer carries this card's next address and not the other card's (ADR-0089).
 */
export const TAP_STAY = 'cmokit/stay';

/**
 * What a token is for: a card's taps, its reports to the trace, which act on nothing, or the upload
 * test's file, which is counted and kept nowhere. Each is sealed with its use, so a trace or upload
 * test address never works as a tap's, nor the other way round (ADR-0049).
 */
export type TokenUse = 'tap' | 'trace' | 'probe';

/**
 * Who a tap acts as, on which brand, from which card, for which use, until when (seconds since 1970),
 * and the address's own id, by which it is spent once and named in the audit log.
 */
export interface Tap {
  id: string;
  brand: string;
  person: string;
  card: string;
  use: TokenUse;
  expires: number;
}

/** Keys already derived. Only a key already made is kept: a Worker drops a promise that settles after the request that made it has ended. */
const keys = new Map<string, CryptoKey>();

/** The key that seals tap tokens, derived from a 32-byte secret in base64, so it is never the secret itself. */
function tapKey(secret: string): Promise<CryptoKey> {
  const known = keys.get(secret);
  if (known) return Promise.resolve(known);
  const raw = Uint8Array.from(atob(secret), (c) => c.charCodeAt(0));
  if (raw.byteLength !== 32) throw new Error("The taps' secret must be 32 bytes, in base64.");
  return crypto.subtle
    .importKey('raw', raw, 'HKDF', false, ['deriveKey'])
    .then((base) =>
      crypto.subtle.deriveKey(
        {
          name: 'HKDF',
          hash: 'SHA-256',
          salt: new Uint8Array(32),
          info: new TextEncoder().encode('cmokit card taps'),
        },
        base,
        { name: 'AES-GCM', length: 256 },
        false,
        ['encrypt', 'decrypt'],
      ),
    )
    .then((key) => {
      keys.set(secret, key);
      return key;
    });
}

const base64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
const unbase64url = (text: string) =>
  Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

/** The token for a card's taps, or its trace, as a person on a brand, lasting TAP_SECONDS from now. */
export async function tapToken(
  tap: Omit<Tap, 'expires' | 'id'>,
  secret: string,
  now = Date.now(),
): Promise<string> {
  const plain: Tap = {
    ...tap,
    id: base64url(crypto.getRandomValues(new Uint8Array(16))),
    expires: Math.floor(now / 1000) + TAP_SECONDS,
  };
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const sealed = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv },
      await tapKey(secret),
      new TextEncoder().encode(JSON.stringify(plain)),
    ),
  );
  return base64url(new Uint8Array([...iv, ...sealed]));
}

/**
 * Who a token's taps act as, when it was sealed here for this use and has not lapsed; undefined
 * otherwise. With lapsed, a sealed token that has lapsed is still read, for the card trace alone, which
 * acts on nothing.
 */
export async function tapOf(
  token: string,
  secret: string,
  now = Date.now(),
  { lapsed = false, use = 'tap' }: { lapsed?: boolean; use?: TokenUse } = {},
): Promise<Tap | undefined> {
  try {
    const bytes = unbase64url(token);
    const plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: bytes.slice(0, 12) },
      await tapKey(secret),
      bytes.slice(12),
    );
    const tap = JSON.parse(new TextDecoder().decode(plain)) as Tap;
    if (
      typeof tap.id !== 'string' ||
      typeof tap.brand !== 'string' ||
      typeof tap.person !== 'string' ||
      typeof tap.card !== 'string' ||
      tap.use !== use
    )
      return undefined;
    return Number.isSafeInteger(tap.expires) && (lapsed || tap.expires * 1000 >= now)
      ? tap
      : undefined;
  } catch {
    return undefined;
  }
}
