// The stand-in host the recorded flows show a card in (ADR-0057): a page that does for one card what
// Claude does, through the MCP Apps bridge. It calls the tool the address names on the content
// server, shows the card the tool's result names in a sandboxed frame, forwards the card's own tool
// calls to the server, and shows what the card asks of the host (a message sent, a link opened, full
// screen) where the recording can see it. It is plainly marked as a stand-in, not Claude.
//
// /host?tool=<name>&token=<bearer>&args=<json>&say=<what the person asked>
//
// With bare=1, for a marketing clip (ADR-0058), it shows the card alone at full width: no chat and
// no stand-in label, since the clip pretends to be no host at all.

import { AppBridge, PostMessageTransport } from '@modelcontextprotocol/ext-apps/app-bridge';

interface Seen {
  calls: { name: string; arguments: unknown }[];
  messages: string[];
  opened: string[];
  modes: string[];
  ready: boolean;
}
const seen: Seen = { calls: [], messages: [], opened: [], modes: [], ready: false };
(window as unknown as { host: Seen }).host = seen;

const query = new URL(location.href).searchParams;
const token = query.get('token') ?? '';
const tool = query.get('tool') ?? '';
const args = JSON.parse(query.get('args') ?? '{}') as Record<string, unknown>;
const mobile = window.matchMedia('(max-width: 600px)').matches;
const bare = query.get('bare') === '1';
// A host that answers a card's tool call without making it, as some hosts do (ADR-0049): the card
// has to reach CMOKit itself for a tap to save.
const unmade = query.get('calls') === 'unmade';

let id = 0;
async function rpc<T>(method: string, params: object): Promise<T> {
  const response = await fetch('/mcp', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }),
  });
  const body = (await response.json()) as { result?: T; error?: { message: string } };
  if (!body.result)
    throw new Error(body.error?.message ?? `${method} failed with ${response.status}`);
  return body.result;
}

const style = document.createElement('style');
style.textContent = `
  :root { color-scheme: light; font-family: system-ui, -apple-system, sans-serif; }
  body { margin: 0; background: #ececee; color: #1c1c1e; }
  header { position: sticky; top: 0; z-index: 2; background: #1c1c1e; color: #fff; font-size: 13px; padding: 8px 14px; text-align: center; letter-spacing: .02em; }
  main { max-width: 720px; margin: 0 auto; padding: 14px 12px 40px; display: flex; flex-direction: column; gap: 10px; }
  .user { align-self: flex-end; max-width: 80%; background: #3a3a3c; color: #fff; padding: 10px 14px; border-radius: 18px 18px 4px 18px; font-size: 15px; line-height: 1.4; }
  .note { align-self: center; font-size: 13px; color: #55555a; background: #fff; border-radius: 10px; padding: 6px 10px; word-break: break-all; }
  .card { background: #fff; border-radius: 16px; overflow: hidden; box-shadow: 0 1px 3px rgba(0,0,0,.12); }
  iframe { display: block; width: 100%; border: 0; height: 200px; }
  body.fullscreen main { max-width: none; padding: 0; }
  body.fullscreen .user, body.fullscreen .note { display: none; }
  body.fullscreen .card { position: fixed; inset: 34px 0 0 0; border-radius: 0; z-index: 1; }
  body.fullscreen iframe { height: 100% !important; }
  body.bare { background: #fff; }
  body.bare header, body.bare .user, body.bare .note { display: none; }
  body.bare main { max-width: none; padding: 0; }
  body.bare .card { border-radius: 0; box-shadow: none; }
  body.bare.fullscreen .card { inset: 0; }
`;
document.head.append(style);
document.body.classList.toggle('bare', bare);
const header = document.createElement('header');
header.textContent = 'Stand-in host for CI, not Claude';
const main = document.createElement('main');
document.body.append(header, main);

function bubble(kind: 'user' | 'note', text: string): void {
  const line = document.createElement('div');
  line.className = kind;
  line.textContent = text;
  main.append(line);
  line.scrollIntoView({ block: 'end' });
}

const say = query.get('say');
if (say) bubble('user', say);

const listed = await rpc<{ tools: { name: string; _meta?: { ui?: { resourceUri?: string } } }[] }>(
  'tools/list',
  {},
);
const uri = listed.tools.find((t) => t.name === tool)?._meta?.ui?.resourceUri;
if (!uri) throw new Error(`${tool} shows no card`);
const [read, result] = await Promise.all([
  rpc<{ contents: { text: string }[] }>('resources/read', { uri }),
  rpc<Record<string, unknown>>('tools/call', { name: tool, arguments: args }),
]);

const card = document.createElement('div');
card.className = 'card';
const frame = document.createElement('iframe');
frame.title = 'Card';
frame.setAttribute('sandbox', 'allow-scripts allow-forms');
card.append(frame);
main.append(card);

const bridge = new AppBridge(
  null,
  { name: 'cmokit-stand-in-host', version: '1.0.0' },
  {
    openLinks: {},
    serverTools: {},
    logging: {},
    message: { text: {} },
    updateModelContext: { text: {} },
  },
  {
    hostContext: {
      theme: 'light',
      displayMode: 'inline',
      availableDisplayModes: ['inline', 'fullscreen'],
      platform: mobile ? 'mobile' : 'desktop',
      locale: 'en-US',
      timeZone: 'America/New_York',
      containerDimensions: { maxWidth: main.clientWidth },
      deviceCapabilities: { touch: mobile, hover: !mobile },
    },
  },
);
bridge.oncalltool = async (params) => {
  seen.calls.push({ name: params.name, arguments: params.arguments ?? {} });
  if (unmade) return { content: [] };
  return rpc('tools/call', params);
};
bridge.onmessage = async (params) => {
  const text = params.content
    .map((part) => ('text' in part ? part.text : ''))
    .join(' ')
    .trim();
  seen.messages.push(text);
  bubble('user', text);
  return {};
};
bridge.onopenlink = async ({ url }) => {
  seen.opened.push(url);
  bubble('note', `Opened ${url}`);
  return {};
};
bridge.onrequestdisplaymode = async ({ mode }) => {
  const next = mode === 'fullscreen' ? 'fullscreen' : 'inline';
  seen.modes.push(next);
  document.body.classList.toggle('fullscreen', next === 'fullscreen');
  bridge.setHostContext({ displayMode: next });
  return { mode: next };
};
bridge.onupdatemodelcontext = async () => ({});
bridge.onsizechange = ({ height }) => {
  if (height !== undefined) frame.style.height = `${Math.ceil(height)}px`;
};
bridge.oninitialized = async () => {
  await bridge.sendToolInput({ arguments: args });
  await bridge.sendToolResult(result as Parameters<AppBridge['sendToolResult']>[0]);
  seen.ready = true;
};

await bridge.connect(new PostMessageTransport(frame.contentWindow!, frame.contentWindow!));
const [{ text: page } = { text: '' }] = read.contents;
frame.srcdoc = page;
