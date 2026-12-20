// The starter site's lifecycle Worker, run in the local runtime from the template's
// lifecycle/wrangler.jsonc, with its own cmokit.config.ts and messages (ADR-0075). With no SendGrid key
// it sends nothing and captures no lead, but its pages and its leads' objects answer.

import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { started, type Running } from './workerd.ts';

let worker: Running;
before(async () => {
  worker = await started('packages/create-cmokit/template/lifecycle/wrangler.jsonc');
});
after(() => worker.dispose());

const SITE = 'https://example.com';
const UNSUBSCRIBE = `${SITE}/_cmokit/leads/unsubscribe?s=welcome&l=nobody&t=wrong`;

test('the unsubscribe page asks before it unsubscribes', async () => {
  const response = await worker.fetch(UNSUBSCRIBE);
  assert.equal(response.status, 200);
  assert.match(await response.text(), /<form method="post">/);
});

test("a link whose token is not the lead's unsubscribes nobody", async () => {
  const response = await worker.fetch(UNSUBSCRIBE, { method: 'POST' });
  assert.equal(response.status, 400);
  assert.match(await response.text(), /This link is not valid\./);
});

test('a lead the edge hands over without an address is refused', async () => {
  const response = await worker.fetch('https://lifecycle.internal/internal/lead', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ key: 'k1', visitor: 'v1', event: 'signup' }),
  });
  assert.equal(response.status, 400);
  await response.arrayBuffer();
});
