// The security event the issuer logs (SOC 2): each sign-in, as one structured line in the Worker's
// logs that names the person by their id and the way they signed in, and nothing else of theirs: no
// address, no network address and no browser, so the logs keep no personal data.

/**
 * The way a sign-in came in, from the path of the request that made its session: the provider a
 * callback names, email for a code, or the path itself for anything else.
 */
export function wayIn(
  path: string | undefined,
  params: Record<string, unknown> | undefined,
): string {
  const provider = params?.['id'] ?? params?.['providerId'];
  if (typeof provider === 'string' && provider) return provider;
  if (path?.includes('email-otp')) return 'email';
  return path ?? 'unknown';
}

/** The log line for a sign-in: one JSON object naming the event, the person, the way in and when. */
export const signInLine = (person: string, way: string, at: number): string =>
  JSON.stringify({ security: 'sign_in', by: person, way, at: new Date(at).toISOString() });
