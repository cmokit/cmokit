// The status card's connection to Claude, through the MCP Apps SDK (ADR-0049). The host hands the card
// work_status's result. A button that asks sends Claude a message in the person's words, as if they had
// typed it, which brings up that step's own card; a button that opens opens a page outside Claude by the
// host's open-link, which Claude confirms. The card stays inline and shows the rest of its list in place.
import { type App } from '@modelcontextprotocol/ext-apps';
import { useApp, useHostStyles } from '@modelcontextprotocol/ext-apps/react';
import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '../theme.css';
import { openLink } from '../ui/open.ts';
import { StatusCard, type Outcome } from './card.tsx';
import { statusOf, type StatusAction, type WorkStatus } from './view.ts';

type Result = { structuredContent?: unknown };

const NOT_YET: Outcome = { tone: 'error', text: 'The card is not connected to Claude yet. Try again in a moment.' };

function Root() {
  const [status, setStatus] = useState<WorkStatus | null>(null);
  const { app, error } = useApp({
    appInfo: { name: 'cmokit-status', version: '0.1.0' },
    capabilities: { availableDisplayModes: ['inline'] },
    onAppCreated: (created: App) => {
      created.ontoolresult = (result) => {
        const read = statusOf((result as Result).structuredContent);
        if (read) setStatus(read);
      };
    },
  });
  useHostStyles(app, app?.getHostContext());

  if (error) return <p className="p-4 text-problem">The card could not reach Claude: {error.message}</p>;

  const act = async (action: StatusAction): Promise<Outcome | null> => {
    if (!app) return NOT_YET;
    try {
      if (action.open) {
        return await openLink(app, action.open) ? null : { tone: 'error', text: 'Claude did not open the link.' };
      }
      if (!action.ask) return null;
      const { isError } = await app.sendMessage({ role: 'user', content: [{ type: 'text', text: action.ask }] });
      return isError ? { tone: 'error', text: 'Claude did not take the message. Ask in the chat instead.' } : null;
    } catch (failed) {
      return { tone: 'error', text: `That did not work: ${(failed as Error).message}` };
    }
  };

  return <StatusCard status={status} act={act} />;
}

createRoot(document.getElementById('root')!).render(<StrictMode><Root /></StrictMode>);
