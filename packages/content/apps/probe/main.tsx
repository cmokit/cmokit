// The upload probe's card: a throwaway test of whether a card in Claude can pick a video from the
// phone and send it to CMOKit. The host hands it upload_probe's result, the address that counts what
// arrives and keeps nothing; the card shows what was picked, the upload's progress, and what arrived,
// so a person can tell at a glance whether it worked where they are, inline and full screen.
import { type App, type McpUiHostContext } from '@modelcontextprotocol/ext-apps';
import { useApp, useHostStyles } from '@modelcontextprotocol/ext-apps/react';
import { StrictMode, useEffect, useState, type ChangeEvent } from 'react';
import { createRoot } from 'react-dom/client';
import '../theme.css';
import { Button } from '../ui/button.tsx';
import { type Result } from '../ui/call.ts';

type Arrived = { bytes: number; type: string; head: string };
type State =
  | { at: 'ready' }
  | { at: 'picked'; file: File }
  | { at: 'sending'; file: File; sent: number }
  | { at: 'done'; file: File; arrived: Arrived; seconds: number }
  | { at: 'failed'; file?: File; why: string };

const size = (bytes: number) =>
  bytes >= 1024 * 1024
    ? `${(bytes / 1024 / 1024).toFixed(1)} MB`
    : `${Math.round(bytes / 1024)} KB`;

function send(to: string, file: File, onSent: (sent: number) => void): Promise<Arrived> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open('POST', to);
    request.setRequestHeader('content-type', file.type || 'application/octet-stream');
    request.upload.onprogress = (event) => onSent(event.loaded);
    request.onload = () => {
      if (request.status !== 200) return reject(new Error(`CMOKit answered ${request.status}.`));
      try {
        resolve(JSON.parse(request.responseText) as Arrived);
      } catch {
        reject(new Error("CMOKit's answer could not be read."));
      }
    };
    request.onerror = () => reject(new Error('The upload was blocked or the connection dropped.'));
    request.send(file);
  });
}

function Root() {
  const [to, setTo] = useState<string | null>(null);
  const [state, setState] = useState<State>({ at: 'ready' });
  const [context, setContext] = useState<McpUiHostContext | undefined>();
  const { app, error } = useApp({
    appInfo: { name: 'cmokit-probe', version: '0.1.0' },
    capabilities: { availableDisplayModes: ['inline', 'fullscreen'] },
    onAppCreated: (created: App) => {
      created.ontoolresult = (result) => {
        const probe = (result as Result<{ probe?: unknown }>).structuredContent?.probe;
        if (typeof probe === 'string') setTo(probe);
      };
      created.addEventListener('hostcontextchanged', () => setContext(created.getHostContext()));
    },
  });
  useHostStyles(app, app?.getHostContext());
  useEffect(() => setContext(app?.getHostContext()), [app]);

  if (error)
    return <p className="p-4 text-problem">The card could not reach Claude: {error.message}</p>;

  const fullscreen = context?.displayMode === 'fullscreen';
  const inset = fullscreen ? context?.safeAreaInsets : undefined;
  const toggle = async () => {
    if (!app) return;
    await app
      .requestDisplayMode({ mode: fullscreen ? 'inline' : 'fullscreen' })
      .catch(() => undefined);
  };

  const picked = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    setState(
      file ? { at: 'picked', file } : { at: 'failed', why: 'No file came back from the picker.' },
    );
  };
  const upload = async (file: File) => {
    if (!to) return setState({ at: 'failed', file, why: 'The card has no upload address yet.' });
    const started = Date.now();
    setState({ at: 'sending', file, sent: 0 });
    try {
      const arrived = await send(to, file, (sent) => setState({ at: 'sending', file, sent }));
      setState({
        at: 'done',
        file,
        arrived,
        seconds: Math.max(1, Math.round((Date.now() - started) / 1000)),
      });
    } catch (failed) {
      setState({ at: 'failed', file, why: (failed as Error).message });
    }
  };

  const file = 'file' in state ? state.file : undefined;
  const busy = state.at === 'sending';
  return (
    <div
      style={
        inset && {
          paddingTop: inset.top,
          paddingRight: inset.right,
          paddingBottom: inset.bottom,
          paddingLeft: inset.left,
        }
      }
    >
      <div className="m-1 flex flex-col gap-4 rounded-2xl border border-line bg-surface p-4 text-ink">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-base font-semibold">Upload test</h2>
          {context?.availableDisplayModes?.includes('fullscreen') && (
            <Button size="sm" variant="ghost" onClick={toggle}>
              {fullscreen ? 'Back to chat' : 'Full screen'}
            </Button>
          )}
        </div>

        <label
          className={`inline-flex h-11 cursor-pointer items-center justify-center rounded-full bg-accent px-4 text-sm font-medium text-on-accent ${busy ? 'pointer-events-none opacity-50' : ''}`}
        >
          Pick a clip
          <input
            type="file"
            accept="video/*"
            className="sr-only"
            onChange={picked}
            disabled={busy}
          />
        </label>

        {file && (
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
            <dt className="text-muted">Picked</dt>
            <dd className="break-all">{file.name || '(no name)'}</dd>
            <dt className="text-muted">Size</dt>
            <dd>{size(file.size)}</dd>
            <dt className="text-muted">Type</dt>
            <dd>{file.type || '(none given)'}</dd>
          </dl>
        )}

        {state.at === 'picked' && (
          <Button size="md" variant="primary" onClick={() => upload(state.file)}>
            Upload it
          </Button>
        )}
        {state.at === 'sending' && (
          <div className="flex flex-col gap-1 text-sm">
            <div className="h-2 overflow-hidden rounded-full bg-sunk">
              <div
                className="h-full bg-accent"
                style={{
                  width: `${Math.round((state.sent / Math.max(1, state.file.size)) * 100)}%`,
                }}
              />
            </div>
            <span className="text-muted">
              Sending {size(state.sent)} of {size(state.file.size)}
            </span>
          </div>
        )}
        {state.at === 'done' && (
          <p
            className={`text-sm font-medium ${state.arrived.bytes === state.file.size ? 'text-accent' : 'text-problem'}`}
          >
            {state.arrived.bytes === state.file.size
              ? `It worked: CMOKit got all ${size(state.arrived.bytes)} in ${state.seconds}s.`
              : `CMOKit got ${size(state.arrived.bytes)}, not ${size(state.file.size)}.`}
          </p>
        )}
        {state.at === 'failed' && (
          <p className="text-sm font-medium text-problem">It did not work: {state.why}</p>
        )}

        <p className="text-xs text-muted">
          {fullscreen ? 'Full screen' : 'Inline'} · {context?.platform ?? 'unknown platform'} ·
          CMOKit keeps nothing from this test.
        </p>
      </div>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
);
