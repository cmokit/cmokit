// What a card reports of itself to CMOKit's card trace (ADR-0049): that it loaded and which build it
// runs, the host it runs in, each answer it got and whether that carried its tap address, each tap and
// the way it went, and what came of it. Beside what CMOKit itself saw, the trace shows where a tap
// stops. The card reports to an address its page was served with, sealed for the person whose host
// fetched it; a page served without one reports nothing. A report goes by fetch, and by an image's
// address when the fetch fails, so a card whose connections are blocked still shows up, with why.
import { type App } from '@modelcontextprotocol/ext-apps';

type Value = string | number | boolean;

const meta = (name: string) =>
  (typeof document === 'undefined'
    ? null
    : document.querySelector(`meta[name="${name}"]`)?.getAttribute('content')) ?? undefined;
const address = meta('cmokit-trace');
const build = meta('cmokit-build') ?? 'none';
const loaded = Date.now();
let seq = 0;
let host: Record<string, Value> = {};

const base64url = (text: string) =>
  btoa(String.fromCharCode(...new TextEncoder().encode(text)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

/** Reports one thing the card saw or did. It never throws and never holds the card up. */
export function trace(event: string, fields: Record<string, Value> = {}): void {
  if (!address) return;
  const report = JSON.stringify({
    event,
    build,
    seq: ++seq,
    since_load: Date.now() - loaded,
    ...host,
    ...fields,
  });
  try {
    fetch(address, {
      method: 'POST',
      headers: { 'content-type': 'text/plain' },
      body: report,
      keepalive: true,
    }).catch((error: Error) => {
      const image = new Image();
      image.src = `${address}?r=${base64url(JSON.stringify({ ...JSON.parse(report), detail: `fetch failed: ${error.message}` }))}`;
    });
  } catch {
    // A card that cannot report still works.
  }
}

/** Notes the host the card runs in and whether it offers to make tool calls for cards, for every later report. */
export function traceHost(app: App): void {
  const version = app.getHostVersion();
  host = {
    host: version ? `${version.name} ${version.version}` : 'unknown',
    server_tools: Boolean(app.getHostCapabilities()?.serverTools),
  };
}

trace('load');
