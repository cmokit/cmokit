// The security events the content server logs (SOC 2): a brand invite made, accepted or cancelled, a
// user taken off a brand, a boost approved, a brand deleted and an account deleted. Each is one structured line in the
// Worker's logs, naming the event and the ids that trace it: the brand's slug, the people by the
// issuer's ids, and the boost by its id. No line holds an address, a name, a token or an invite's
// link, so the logs keep no personal data.

/** One security event, by its name and the ids that trace it. */
export interface SecurityEvent {
  security:
    | 'invite_created'
    | 'invite_accepted'
    | 'invite_cancelled'
    | 'user_removed'
    | 'boost_approved'
    | 'brand_deleted'
    | 'account_deleted';
  brand?: string;
  brands?: string[];
  /** Who did it. */
  by: string;
  /** Who it was done to, when that is someone else. */
  person?: string;
  boost?: string;
  invite?: string;
  /** The people a deleted brand was taken from. */
  users?: string[];
}

const text = (value: unknown) => (typeof value === 'string' ? value : '');

type Made = (brand: string, args: unknown[], result: unknown) => SecurityEvent | undefined;

/** Each call on a brand's store that is a security event, and the event it makes. */
const EVENTS: Record<string, Made> = {
  inviteCreate: (brand, args) => ({ security: 'invite_created', brand, by: text(args[0]) }),
  inviteAccept: (brand, args, result) =>
    result === undefined || result === null
      ? undefined
      : { security: 'invite_accepted', brand, by: text(args[1]) },
  inviteCancel: (brand, args, result) =>
    result === true
      ? { security: 'invite_cancelled', brand, by: text(args[0]), invite: text(args[1]) }
      : undefined,
  userRemove: (brand, args, result) =>
    result === true
      ? { security: 'user_removed', brand, by: text(args[0]), person: text(args[1]) }
      : undefined,
  boostApprove: (brand, args) => ({
    security: 'boost_approved',
    brand,
    by: text(args[0]),
    boost: text(args[1]),
  }),
};

/**
 * The event a call on a brand's store makes, once it has succeeded, or undefined for a call that is
 * none, or that changed nothing: an invite already used or expired, or a person not on the brand.
 */
export const brandEvent = (
  call: string,
  brand: string,
  args: unknown[],
  result: unknown,
): SecurityEvent | undefined =>
  Object.hasOwn(EVENTS, call) ? EVENTS[call]?.(brand, args, result) : undefined;

/** The log line for an event at a time: one JSON object, the event first and its time after it. */
export const securityLine = (event: SecurityEvent, at: number): string =>
  JSON.stringify({ ...event, at: new Date(at).toISOString() });
