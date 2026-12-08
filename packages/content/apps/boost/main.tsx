// The boost card's connection to Claude, through the MCP Apps SDK (ADR-0049). The host hands the card
// boost_propose's, boost_change's or boost_results' result. Approve calls the server's card-only tool, which runs the
// boost, or the change waiting on it, on Meta and answers it as it now stands; the model never calls it (PAID-05).
import { type App } from '@modelcontextprotocol/ext-apps';
import { useApp, useHostStyles } from '@modelcontextprotocol/ext-apps/react';
import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '../theme.css';
import { keepBrand, withBrand } from '../ui/brand.ts';
import { callTool, keepTap } from '../ui/call.ts';
import { BoostCard, type Outcome } from './card.tsx';
import { shownOf, type Boost, type Shown } from './view.ts';

type Result = { structuredContent?: unknown; content?: { type: string; text?: string }[]; isError?: boolean };

const textOf = (result: Result): string => result.content?.find((c) => c.type === 'text')?.text ?? 'That did not work.';

function Root() {
  const [shown, setShown] = useState<Shown | null>(null);
  const { app, error } = useApp({
    appInfo: { name: 'cmokit-boost', version: '0.1.0' },
    capabilities: {},
    onAppCreated: (created: App) => {
      created.ontoolresult = (result) => {
        keepBrand(result);
        keepTap(result);
        const read = shownOf((result as Result).structuredContent);
        if (read) setShown(read);
      };
    },
  });
  useHostStyles(app, app?.getHostContext());

  if (error) return <p className="p-4 text-problem">The card could not reach Claude: {error.message}</p>;

  const approve = async (boost: Boost): Promise<Outcome> => {
    if (!app) return { tone: 'error', text: 'The card is not connected to Claude yet. Try again in a moment.' };
    try {
      const result = await callTool(app, withBrand({ name: 'boost_approve', arguments: { id: boost.id } })) as Result;
      const fresh = shownOf(result.structuredContent);
      if (fresh) setShown(fresh);
      if (result.isError) return { tone: 'error', text: textOf(result) };
      const now = fresh && 'boost' in fresh ? fresh.boost : undefined;
      if (boost.change) return { tone: 'info', text: `Changed. The boost is ${now?.status ?? 'running'} on Meta with the new terms.` };
      return now?.status === 'running'
        ? { tone: 'info', text: 'Approved. The boost is running on Meta, which reviews the ad before it delivers.' }
        : { tone: 'error', text: now?.failure ?? 'The boost did not start.' };
    } catch (failed) {
      return { tone: 'error', text: `Could not reach CMOKit: ${(failed as Error).message}` };
    }
  };

  return <BoostCard shown={shown} approve={approve} />;
}

createRoot(document.getElementById('root')!).render(<StrictMode><Root /></StrictMode>);
