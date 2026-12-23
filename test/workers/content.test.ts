// Hosted CMOKit's content server, run in the local runtime from hosted/content/wrangler.jsonc: the
// entry point wires the package's server, its cards, its fonts and its account page together, and
// each answers at its address (ADR-0075). No terms are asked here, so no outside page is read. The
// account page, which signs in through the issuer's binding, is tested with the issuer in hosted.test.ts.

import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { started, type Running } from './workerd.ts';

let worker: Running;
before(async () => {
  worker = await started('hosted/content/wrangler.jsonc', { TERMS_URL: '' });
});
after(() => worker.dispose());

const MCP = 'https://mcp.cmokit.ai';
const APP = 'https://app.cmokit.ai';

test("the content server names its issuer in the MCP endpoint's metadata", async () => {
  const response = await worker.fetch(`${MCP}/.well-known/oauth-protected-resource/mcp`);
  assert.equal(response.status, 200);
  const body = JSON.parse(await response.text());
  assert.equal(body.resource, `${MCP}/mcp`);
  assert.deepEqual(body.authorization_servers, ['https://auth.cmokit.ai']);
});

test('the MCP endpoint turns away a call with no token, and says where its metadata is', async () => {
  const response = await worker.fetch(`${MCP}/mcp`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
  });
  assert.equal(response.status, 401);
  assert.match(
    response.headers.get('www-authenticate') ?? '',
    new RegExp(`resource_metadata="${MCP}/\\.well-known/oauth-protected-resource/mcp"`),
  );
});

test("the entry point's fonts are served as fonts", async () => {
  for (const name of ['display', 'body']) {
    const response = await worker.fetch(`${APP}/fonts/${name}.woff2`);
    assert.equal(response.status, 200, name);
    assert.equal(response.headers.get('content-type'), 'font/woff2', name);
    assert.ok((await response.arrayBuffer()).byteLength > 1000, `${name} is a whole font`);
  }
});

test('an address the server does not serve is not found', async () => {
  const response = await worker.fetch(`${MCP}/nothing-here`);
  assert.equal(response.status, 404);
  await response.arrayBuffer();
});
