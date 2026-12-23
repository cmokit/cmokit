// CMOKit's own look (ADR-0046): one stylesheet on every page, and fonts served from the page's own origin.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  HEADER,
  ICON,
  ICON_LINK,
  LOOK,
  fontResponse,
  iconResponse,
  type Fonts,
} from '../src/look.ts';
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
    assert.ok(body.includes(ICON_LINK), 'the tab shows the mark');
    assert.ok(!/ style="/.test(body), 'no element is styled on its own');
  }
});

/** The circle an SVG draws, with the stroke color it takes from the page left out. */
const ring = (svg: string) =>
  /<circle [^>]*\/>/.exec(svg)?.[0].replace(/ stroke="currentColor"/, '');

test("the tab icon is the header's mark, served as SVG and cached, and /favicon.ico leads to it", async () => {
  const response = iconResponse(new Request('https://auth.example/favicon.svg'))!;
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-type'), 'image/svg+xml');
  assert.match(response.headers.get('cache-control')!, /^public, max-age=\d+$/);
  const icon = await response.text();
  assert.equal(icon, ICON);
  // The same ring the header draws, in the look's accent color for light and for dark.
  assert.equal(ring(icon), ring(HEADER));
  for (const accent of LOOK.matchAll(/--accent:(#[0-9a-f]{6})/g))
    assert.ok(icon.includes(accent[1]!), accent[1]);
  assert.match(ICON_LINK, /href="\/favicon\.svg"/);

  const old = iconResponse(new Request('https://auth.example/favicon.ico'))!;
  assert.equal(old.status, 301);
  assert.equal(old.headers.get('location'), '/favicon.svg');
  const head = iconResponse(new Request('https://auth.example/favicon.svg', { method: 'HEAD' }))!;
  assert.equal(await head.text(), '');
  assert.equal(
    iconResponse(new Request('https://auth.example/favicon.svg', { method: 'POST' }))!.status,
    405,
  );
  assert.equal(iconResponse(new Request('https://auth.example/authorize')), undefined);
});
