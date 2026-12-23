// CMOKit's own look (ADR-0046): one stylesheet on every page, and fonts served from the page's own origin.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HEADER, ICON, LOOK, fontResponse, type Fonts } from '../src/look.ts';
import { codePage, signInPage } from '../src/pages.ts';

const fonts: Fonts = { display: new Uint8Array([1, 2]).buffer, body: new Uint8Array([3]).buffer };

test('each font is served as woff2, cached, and readable from another origin', async () => {
  const response = fontResponse(new Request('https://auth.example/fonts/display.woff2'), fonts)!;
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-type'), 'font/woff2');
  assert.match(response.headers.get('cache-control')!, /^public, max-age=\d+$/);
  assert.equal(response.headers.get('access-control-allow-origin'), '*');
  assert.deepEqual([...new Uint8Array(await response.arrayBuffer())], [1, 2]);
  assert.deepEqual(
    [
      ...new Uint8Array(
        await fontResponse(
          new Request('https://auth.example/fonts/body.woff2'),
          fonts,
        )!.arrayBuffer(),
      ),
    ],
    [3],
  );
  const head = fontResponse(
    new Request('https://auth.example/fonts/body.woff2', { method: 'HEAD' }),
    fonts,
  )!;
  assert.equal(head.status, 200);
  assert.equal(await head.text(), '');
});

test('fonts answer nothing but their two paths, and a deployment without them falls back to the system font', () => {
  assert.equal(fontResponse(new Request('https://auth.example/authorize'), fonts), undefined);
  assert.equal(
    fontResponse(new Request('https://auth.example/fonts/other.woff2'), fonts),
    undefined,
  );
  assert.equal(
    fontResponse(new Request('https://auth.example/fonts/body.woff2'), undefined)!.status,
    404,
  );
  assert.equal(
    fontResponse(new Request('https://auth.example/fonts/body.woff2', { method: 'POST' }), fonts)!
      .status,
    405,
  );
  assert.match(LOOK, /font-family:'Instrument Sans'[^}]*url\(\/fonts\/body\.woff2\)/);
  assert.match(LOOK, /--body:'Instrument Sans',system-ui/);
});

test('the sign-in pages wear the look under the wordmark, and load fonts only from their own origin', async () => {
  const client = {
    clientName: 'Claude',
    clientDomain: 'claude.ai',
    redirectHost: 'claude.ai',
    redirectIsLoopback: false,
  };
  for (const response of [
    signInPage({
      client,
      query: 'q',
      ways: [{ name: 'github', label: 'GitHub' }],
      email: false,
      headers: new Headers(),
    }),
    codePage({ address: 'ada@example.com', query: 'q', headers: new Headers() }),
  ]) {
    assert.equal(
      response.headers.get('content-security-policy'),
      "font-src 'self'; frame-ancestors 'none'",
    );
    // An iPhone sends a form's Origin as "null" under no-referrer, which the sign-in refuses.
    assert.equal(response.headers.get('referrer-policy'), 'same-origin');
    const body = await response.text();
    assert.ok(body.includes(`<style>${LOOK}</style>`));
    assert.ok(body.includes(HEADER));
    assert.ok(body.includes(ICON), 'the tab shows the mark');
    assert.ok(!/ style="/.test(body), 'no element is styled on its own');
  }
});

/** A ring's shape, whatever its color. */
const ringShape = (svg: string) =>
  svg.match(/<circle [^>]*\/>/)?.[0].replace(/ stroke="[^"]*"/, '');

test('the tab icon is the ring beside the wordmark, in the accent color, carried in the page', () => {
  const href = ICON.match(
    /^<link rel="icon" type="image\/svg\+xml" href="data:image\/svg\+xml,([^"]+)">$/,
  )?.[1];
  assert.ok(href, 'an SVG the page carries itself');
  const icon = decodeURIComponent(href);
  const accent = LOOK.match(/--accent:(#[0-9a-f]{6})/)?.[1];
  assert.ok(accent);
  assert.match(
    icon,
    /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 32 32"><circle [^>]+\/><\/svg>$/,
  );
  assert.ok(icon.includes(` stroke="${accent}"`), 'in the accent color');
  const mark = HEADER.match(
    /<svg class="mark" viewBox="0 0 32 32" aria-hidden="true">(<circle [^>]+\/>)<\/svg>/,
  )?.[1];
  assert.ok(mark, 'the header draws the ring');
  assert.ok(mark.includes(' stroke="currentColor"'), 'the header ring takes the text color');
  assert.equal(ringShape(icon), ringShape(mark), 'the same ring');
  assert.match(mark, /r="10\.5"[^>]*stroke-dasharray="52 14"/);
});
