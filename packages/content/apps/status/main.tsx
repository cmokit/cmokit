// The status card's connection to Claude, through the MCP Apps SDK (ADR-0049). The host hands the card
// work_status's result. A button that asks sends Claude a message in the person's words, as if they had
// typed it, which brings up that step's own card; a button that opens opens a page outside Claude by the
// host's open-link, which Claude confirms. The card shows everything when Claude has it full screen, and
// asks for full screen from "See everything". A host that offers no full screen, or refuses, gets
// everything in place instead.
import { type App, type McpUiHostContext } from '@modelcontextprotocol/ext-apps';
import { useApp, useHostStyles } from '@modelcontextprotocol/ext-apps/react';
import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '../theme.css';
import { StatusCard, type Outcome } from './card.tsx';
import { statusOf, type StatusAction, type WorkStatus } from './view.ts';

type Result = { structuredContent?: unknown };

const NOT_YET: Outcome = { tone: 'error', text: 'The card is not connected to Claude yet. Try again in a moment.' };

function Root() {
  const [status, setStatus] = useState<WorkStatus | null>(null);
  const [context, setContext] = useState<McpUiHostContext | undefined>();
  const [inPlace, setInPlace] = useState(false);
  const { app, error } = useApp({
    appInfo: { name: 'cmokit-status', version: '0.1.0' },
    capabilities: { availableDisplayModes: ['inline', 'fullscreen'] },
    onAppCreated: (created: App) => {
      created.ontoolresult = (result) => {
        const read = statusOf((result as Result).structuredContent);
        if (read) setStatus(read);
      };
      created.addEventListener('hostcontextchanged', () => setContext(created.getHostContext()));
    },
  });
  useHostStyles(app, app?.getHostContext());
  useEffect(() => setContext(app?.getHostContext()), [app]);

  const fullscreen = context?.displayMode === 'fullscreen';
  // Claude grants full screen only from a recent click, so this runs straight from the button.
  const expand = async () => {
    if (app && context?.availableDisplayModes?.includes('fullscreen')) {
      const { mode } = await app.requestDisplayMode({ mode: 'fullscreen' });
      if (mode === 'fullscreen') return;
    }
    setInPlace(true);
  };
  const inset = fullscreen ? context?.safeAreaInsets : undefined;

  if (error) return <p className="p-4 text-problem">The card could not reach Claude: {error.message}</p>;

  const act = async (action: StatusAction): Promise<Outcome | null> => {
    if (!app) return NOT_YET;
    try {
      if (action.open) {
        const { isError } = await app.openLink({ url: action.open });
        return isError ? { tone: 'error', text: 'Claude did not open the link.' } : null;
      }
      if (!action.ask) return null;
      // Back in the conversation, so the step's own card shows there.
      if (fullscreen) await app.requestDisplayMode({ mode: 'inline' });
      const { isError } = await app.sendMessage({ role: 'user', content: [{ type: 'text', text: action.ask }] });
      return isError ? { tone: 'error', text: 'Claude did not take the message. Ask in the chat instead.' } : null;
    } catch (failed) {
      return { tone: 'error', text: `That did not work: ${(failed as Error).message}` };
    }
  };

  return (
    <div style={inset && { paddingTop: inset.top, paddingRight: inset.right, paddingBottom: inset.bottom, paddingLeft: inset.left }}>
      <StatusCard status={status} act={act} view={fullscreen || inPlace ? 'full' : 'summary'} expand={expand} />
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<StrictMode><Root /></StrictMode>);
