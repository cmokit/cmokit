// A sign-in code is kept as an HMAC-SHA-256 keyed with the issuer's secret (ADR-0035), written as
// base64url, checked here against Node's own HMAC.

import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { test } from 'node:test';
import { keptCode } from '../src/auth.ts';

test("a kept code is the HMAC of the code under the issuer's secret, in base64url", async () => {
  const secret = 'a-secret-of-the-issuers';
  const codes = Array.from({ length: 40 }, (_, i) => String(100_000 + i * 7919));
  const kept = await Promise.all(codes.map((code) => keptCode(secret, code)));
  assert.deepEqual(
    kept,
    codes.map((code) =>
      createHmac('sha256', secret).update(`sign-in code:${code}`).digest('base64url'),
    ),
  );
  assert.ok(kept.some((each) => each.includes('-')) && kept.some((each) => each.includes('_')));
  assert.notEqual(await keptCode('another-secret', codes[0]!), kept[0]);
});
