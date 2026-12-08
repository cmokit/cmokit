// The brief card's connection to Claude, through the MCP Apps SDK (ADR-0049, CNT-34). The host hands the
// card piece_show's result. Approve calls the server's card-only tool, which records the approval of the
// brief as the card showed it, or of the changes since the last approval the person approved one at a
// time, and answers the brief as it now stands; the model never calls it. Change
// and Make it send Claude a message in the person's words.
import { type App } from '@modelcontextprotocol/ext-apps';
import { useApp, useHostStyles } from '@modelcontextprotocol/ext-apps/react';
import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '../theme.css';
import { openLink } from '../ui/open.ts';
import { keepBrand, withBrand } from '../ui/brand.ts';
import { PlaysContext, keepPlays, usePlays } from '../ui/player.tsx';
import { BriefCard, type Outcome } from './card.tsx';
import { beatMedia, briefOf, type BriefShown } from './view.ts';

type Result = { structuredContent?: unknown; content?: { type: string; text?: string }[]; isError?: boolean };

const textOf = (result: Result): string => result.content?.find((c) => c.type === 'text')?.text ?? 'That did not work.';
const NOT_YET: Outcome = { tone: 'error', text: 'The card is not connected to Claude yet. Try again in a moment.' };

function Root() {
  const [shown, setShown] = useState<BriefShown | null>(null);
  const { app, error } = useApp({
    appInfo: { name: 'cmokit-brief', version: '0.1.0' },
    capabilities: {},
    onAppCreated: (created: App) => {
      created.ontoolresult = (result) => {
        keepBrand(result);
        keepPlays(result);
        const read = briefOf((result as Result).structuredContent);
        if (read) setShown(read);
      };
    },
  });
  useHostStyles(app, app?.getHostContext());

  // Each beat's clip CMOKit keeps, played on the card (ADR-0061).
  const plays = usePlays(app, (shown?.beats ?? []).map(beatMedia));

  if (error) return <p className="p-4 text-problem">The card could not reach Claude: {error.message}</p>;

  const approve = async (brief: BriefShown, accept?: string[]): Promise<Outcome | null> => {
    if (!app) return NOT_YET;
    try {
      const args = { id: brief.piece.id, seen: brief.piece.updated_at, ...(accept ? { accept } : {}) };
      const result = await app.callServerTool(withBrand({ name: 'piece_approve', arguments: args })) as Result;
      if (result.isError) return { tone: 'error', text: textOf(result) };
      keepPlays(result);
      const fresh = briefOf(result.structuredContent);
      if (fresh) setShown(fresh);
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

  const open = async (url: string): Promise<Outcome | null> => {
    if (!app) return NOT_YET;
    return await openLink(app, url) ? null : { tone: 'error', text: 'Claude did not open the link.' };
  };

  return <PlaysContext.Provider value={plays}><BriefCard shown={shown} approve={approve} ask={ask} open={open} /></PlaysContext.Provider>;
}

createRoot(document.getElementById('root')!).render(<StrictMode><Root /></StrictMode>);
