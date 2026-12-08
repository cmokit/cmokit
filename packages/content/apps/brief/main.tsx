// The brief card's connection to Claude, through the MCP Apps SDK (ADR-0049, CNT-34). The host hands the
// card piece_show's result. Approve calls the server's card-only tool, on CMOKit itself at the card's tap
// address or else through the host (ui/call.ts), which records the approval of the brief as the card showed it, or of the changes since the last approval the person approved one at a
// time, and answers the brief as it now stands; the model never calls it. Change
// and Make it send Claude a message in the person's words.
import { type App } from '@modelcontextprotocol/ext-apps';
import { useApp, useHostStyles } from '@modelcontextprotocol/ext-apps/react';
import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '../theme.css';
import { openLink } from '../ui/open.ts';
import { keepBrand, withBrand } from '../ui/brand.ts';
import { callTool, keepTap } from '../ui/call.ts';
import { trace, traceHost } from '../ui/trace.ts';
import { PlaysContext, keepPlays, usePlays } from '../ui/player.tsx';
import { BriefCard, type Outcome } from './card.tsx';
import { beatMedia, briefOf, type BriefShown } from './view.ts';

type Result = { structuredContent?: unknown; content?: { type: string; text?: string }[]; isError?: boolean };

const textOf = (result: Result): string => result.content?.find((c) => c.type === 'text')?.text ?? 'That did not work.';
/** The message a tap on Approve that saved nothing sends Claude: what failed, and in which host. */
function notSaved(brief: BriefShown, why: string, app: Pick<App, 'getHostVersion' | 'getHostCapabilities'>): string {
  const host = app.getHostVersion();
  const tools = app.getHostCapabilities()?.serverTools ? 'offers' : 'does not offer';
  return `I tapped Approve on "${brief.brief.title}", and it did not save. The card says: ${why} `
    + `(host ${host ? `${host.name} ${host.version}` : 'unknown'}, which ${tools} server tools to cards)`;
}
const NOT_YET: Outcome = { tone: 'error', text: 'The card is not connected to Claude yet. Try again in a moment.' };

function Root() {
  const [shown, setShown] = useState<BriefShown | null>(null);
  const { app, error } = useApp({
    appInfo: { name: 'cmokit-brief', version: '0.1.0' },
    capabilities: {},
    onAppCreated: (created: App) => {
      created.ontoolresult = (result) => {
        keepBrand(result);
        keepTap(result);
        keepPlays(result);
        const read = briefOf((result as Result).structuredContent);
        if (read) setShown(read);
      };
    },
  });
  useHostStyles(app, app?.getHostContext());
  // The trace notes the host once the card is connected to it (ADR-0049).
  useEffect(() => {
    if (!app) return;
    traceHost(app);
    trace('connected');
  }, [app]);

  // Each beat's clip CMOKit keeps, played on the card (ADR-0061).
  const plays = usePlays(app, (shown?.beats ?? []).map(beatMedia));

  if (error) return <p className="p-4 text-problem">The card could not reach Claude: {error.message}</p>;

  const approve = async (brief: BriefShown, accept?: string[]): Promise<Outcome | null> => {
    // Changes go one at a time only while some wait; a brief never approved is approved whole.
    const partial = accept && brief.changes?.length ? accept : undefined;
    trace('click', { button: partial ? 'approve-changes' : 'approve', connected: Boolean(app) });
    if (!app) return NOT_YET;
    let failed: Outcome;
    try {
      const args = { id: brief.piece.id, seen: brief.piece.updated_at, ...(partial ? { accept: partial } : {}) };
      const result = await callTool(app, withBrand({ name: 'piece_approve', arguments: args })) as Result;
      if (!result.isError) {
        keepPlays(result);
        const fresh = briefOf(result.structuredContent);
        if (fresh) setShown(fresh);
        return null;
      }
      failed = { tone: 'error', text: textOf(result) };
    } catch (error) {
      failed = { tone: 'error', text: `Could not reach CMOKit: ${(error as Error).message}` };
    }
    // A tap that saved nothing is told to Claude too, in the host's own words, so the chat knows the
    // approval did not go through and why, without the person reading it off the card.
    void ask(notSaved(brief, failed.text, app));
    return failed;
  };

  const ask = async (text: string): Promise<Outcome | null> => {
    if (!app) return NOT_YET;
    try {
      const { isError } = await app.sendMessage({ role: 'user', content: [{ type: 'text', text }] });
      trace('message', { outcome: isError ? 'refused' : 'sent' });
      return isError ? { tone: 'error', text: 'Claude did not take the message. Ask in the chat instead.' } : null;
    } catch (failed) {
      trace('message', { outcome: 'failed', detail: (failed as Error).message });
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
