// The operator path's token (NFR-07): derived from the credential key the production environment
// already holds, on the runner that calls the path and in the server that checks it, so it is never
// stored, typed or passed anywhere, and changes when the key does.

/** The operator token for a 32-byte credential key in base64: HKDF-SHA-256 of the key, in base64url. */
export async function operatorToken(credentialKey: string): Promise<string> {
  const raw = Uint8Array.from(atob(credentialKey), (c) => c.charCodeAt(0));
  if (raw.byteLength !== 32) throw new Error('The credential key must be 32 bytes, in base64.');
  const base = await crypto.subtle.importKey('raw', raw, 'HKDF', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: new Uint8Array(32),
      info: new TextEncoder().encode('cmokit operator token'),
    },
    base,
    256,
  );
  return btoa(String.fromCharCode(...new Uint8Array(bits)))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '');
}

/** A value's SHA-256 digest. */
const sha256 = async (value: string) =>
  new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)));

/**
 * Whether a value someone sent is the secret, taking as long whatever the value: both are hashed, and
 * every byte of the hashes compared, so the time a check takes tells nothing about the secret.
 */
export async function sameSecret(given: string, secret: string): Promise<boolean> {
  const [a, b] = await Promise.all([sha256(given), sha256(secret)]);
  let differ = 0;
  for (const [i, byte] of a.entries()) differ |= byte ^ (b[i] ?? 0);
  return differ === 0;
}

/** Keys that name a brand, which an operator path's answer leaves out. */
const NAMES_A_BRAND = new Set(['brand', 'slug']);

/**
 * An operator path's result as the workflow that called it may print it: the run's log, summary and
 * kept result are public in a public repository, so every value under a key that names a brand is left
 * out, at any depth, and a list of failures becomes how many there were. The whole result is kept
 * privately in the backups bucket.
 */
export function publicResult(result: unknown): unknown {
  if (Array.isArray(result)) return result.map(publicResult);
  if (!result || typeof result !== 'object') return result;
  return Object.fromEntries(
    Object.entries(result)
      .filter(([key]) => !NAMES_A_BRAND.has(key))
      .map(([key, value]) => [
        key,
        key === 'failed' && Array.isArray(value) ? value.length : publicResult(value),
      ]),
  );
}
