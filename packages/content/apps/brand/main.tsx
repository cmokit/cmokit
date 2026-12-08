// The brand card's connection to Claude, through the MCP Apps SDK (ADR-0049, CNT-34). The host hands the
// card brand_change's result. Approve calls the server's card-only tool, which saves the change as a new
// version of the brand context, and answers the change as saved; the model never calls it. Change sends
// Claude a message in the person's words.
import { type App } from '@modelcontextprotocol/ext-apps';
import { useApp, useHostStyles } from '@modelcontextprotocol/ext-apps/react';
import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '../theme.css';
import { keepBrand, withBrand } from '../ui/brand.ts';
import { callTool, keepTap } from '../ui/call.ts';
import { BrandCard, type Outcome } from './card.tsx';
import { proposedOf, type BrandProposed } from './view.ts';

type Result = { structuredContent?: unknown; content?: { type: string; text?: string }[]; isError?: boolean };

const textOf = (result: Result): string => result.content?.find((c) => c.type === 'text')?.text ?? 'That did not work.';
const NOT_YET: Outcome = { tone: 'error', text: 'The card is not connected to Claude yet. Try again in a moment.' };

function Root() {
  const [proposed, setProposed] = useState<BrandProposed | null>(null);
  const { app, error } = useApp({
    appInfo: { name: 'cmokit-brand', version: '0.1.0' },
    capabilities: {},
    onAppCreated: (created: App) => {
      created.ontoolresult = (result) => {
        keepBrand(result);
        keepTap(result);
        const read = proposedOf((result as Result).structuredContent);
        if (read) setProposed(read);
      };
    },
  });
  useHostStyles(app, app?.getHostContext());

  if (error) return <p className="p-4 text-problem">The card could not reach Claude: {error.message}</p>;

  const approve = async (change: BrandProposed): Promise<Outcome | null> => {
    if (!app) return NOT_YET;
    try {
      const result = await callTool(app, withBrand({ name: 'brand_approve', arguments: { id: change.proposal.id } })) as Result;
      if (result.isError) return { tone: 'error', text: textOf(result) };
      const fresh = proposedOf(result.structuredContent);
      if (fresh) setProposed(fresh);
      return null;
    } catch (failed) {
      return { tone: 'error', text: `Could not reach CMOKit: ${(failed as Error).message}` };
    }
  };

  const ask = async (text: string): Promise<Outcome | null> => {
    if (!app) return NOT_YET;
    try {
      const { isError } = await app.sendMessage({ role: 'user', content: [{ type: 'text', text }] });
      return isError ? { tone: 'error', text: 'Claude did not take the message. Ask in the chat instead.' } : null;
    } catch (failed) {
      return { tone: 'error', text: `That did not work: ${(failed as Error).message}` };
    }
  };

  return <BrandCard proposed={proposed} approve={approve} ask={ask} />;
}

createRoot(document.getElementById('root')!).render(<StrictMode><Root /></StrictMode>);
