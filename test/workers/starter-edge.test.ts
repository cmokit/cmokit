// The starter site's edge, run in the local runtime from the template's wrangler.jsonc with its own
// cmokit.config.ts (ADR-0075). CMOKIT_ORIGIN points it at a stand-in for the site, on this machine.

import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import { after, before, test } from 'node:test';
import { started, type Running } from './workerd.ts';

let site: Server;
const asked: string[] = [];
let worker: Running;
before(async () => {
  site = createServer((request, response) => {
    asked.push(request.url ?? '');
    const page = (request.headers.accept ?? '').includes('text/html');
    response.writeHead(200, { 'content-type': page ? 'text/html' : 'text/css' });
    response.end(page ? `<html><body>the site at ${request.url}</body></html>` : 'body {}');
  });
  await new Promise<void>((done) => site.listen(0, '127.0.0.1', done));
  const address = site.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  worker = await started('packages/create-cmokit/template/wrangler.jsonc', {
    CMOKIT_ORIGIN: `http://127.0.0.1:${port}`,
  });
});
after(async () => {
  await worker.dispose();
  await new Promise((done) => site.close(done));
});

test('a page is fetched from the site with its path and query', async () => {
  const response = await worker.fetch('https://example.com/pricing/?plan=pro', {
    headers: { accept: 'text/html' },
  });
  assert.equal(response.status, 200);
  assert.match(await response.text(), /the site at \/pricing\/\?plan=pro/);
  assert.ok(asked.includes('/pricing/?plan=pro'));
});

test('anything that is not a page passes through to the site as it is', async () => {
  const response = await worker.fetch('https://example.com/style.css');
  assert.equal(response.status, 200);
  assert.equal(await response.text(), 'body {}');
  assert.ok(asked.includes('/style.css'));
});

test("a lead's address the edge does not serve is not found, and never reaches the site", async () => {
  const count = asked.length;
  const response = await worker.fetch('https://example.com/_cmokit/leads/anything');
  assert.equal(response.status, 404);
  await response.arrayBuffer();
  assert.equal(asked.length, count);
});
