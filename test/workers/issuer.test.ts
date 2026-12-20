// Hosted CMOKit's issuer, run in the local runtime from hosted/issuer/wrangler.jsonc: the entry point
// wires the package's issuer, its database, its objects and its fonts together, and each answers at
// its address (ADR-0075). No terms are asked here, so no outside page is read.

import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { started, type Running } from './workerd.ts';

let worker: Running;
before(async () => {
  worker = await started('hosted/issuer/wrangler.jsonc', { TERMS_URL: '' });
});
after(() => worker.dispose());

const AUTH = 'https://auth.cmokit.ai';

test("the issuer's metadata names it, and where to sign in and get a token", async () => {
  const response = await worker.fetch(`${AUTH}/.well-known/oauth-authorization-server`);
  assert.equal(response.status, 200);
  const body = JSON.parse(await response.text());
  assert.equal(body.issuer, AUTH);
  assert.match(String(body.authorization_endpoint), new RegExp(`^${AUTH}/`));
  assert.match(String(body.token_endpoint), new RegExp(`^${AUTH}/`));
});

test('a page the issuer shows is in its own look', async () => {
  const response = await worker.fetch(`${AUTH}/problem?error=access_denied`);
  assert.match(response.headers.get('content-type') ?? '', /^text\/html/);
  const page = await response.text();
  assert.match(page, /Signing in was cancelled\./);
  assert.match(page, /\/fonts\/body\.woff2/);
});

/** Registers an app that sends sign-ins back to `redirect`. */
const register = (redirect: string) =>
  worker.fetch(`${AUTH}/oauth2/register`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ redirect_uris: [redirect], client_name: 'a test' }),
  });

test("an app on the person's own computer registers with its database, and one sending sign-ins elsewhere is refused", async () => {
  const local = await register('http://127.0.0.1:8976/callback');
  assert.ok(local.ok, `registered: ${local.status}`);
  const client = JSON.parse(await local.text());
  assert.ok(client.client_id, 'it gets an id');
  assert.deepEqual(client.redirect_uris, ['http://127.0.0.1:8976/callback']);
  const elsewhere = await register('https://elsewhere.example/callback');
  assert.equal(elsewhere.status, 400);
  assert.equal(JSON.parse(await elsewhere.text()).error, 'invalid_redirect_uri');
});

test("the entry point's fonts are served as fonts", async () => {
  for (const name of ['display', 'body']) {
    const response = await worker.fetch(`${AUTH}/fonts/${name}.woff2`);
    assert.equal(response.status, 200, name);
    assert.equal(response.headers.get('content-type'), 'font/woff2', name);
    assert.ok((await response.arrayBuffer()).byteLength > 1000, `${name} is a whole font`);
  }
});
