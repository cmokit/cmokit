// The brief card at work (ADR-0049, CNT-34), in its own frame or opened in another card's. It is handed
// piece_show's result. Approve calls the server's card-only tool, on CMOKit itself at the card's tap
// address or else through the host (ui/call.ts), which records the approval of the brief as the card
// showed it, or of the changes since the last approval the person approved one at a time, and answers
// the brief as it now stands; the model never calls it. Make it opens the make card in this frame, by
// piece_make, as some hosts refuse a card's message to Claude. Change sends Claude a message in the
// person's words.
import { type App } from '@modelcontextprotocol/ext-apps';
import { useEffect, useState } from 'react';
import { withBrand } from '../ui/brand.ts';
import { callTool } from '../ui/call.ts';
import { askHost, openCard, openHost, NOT_YET, textOf, type Result } from '../ui/host.ts';
import { trace } from '../ui/trace.ts';
import { PlaysContext, keepPlays, usePlays } from '../ui/player.tsx';
import { MakeLive } from '../make/live.tsx';
import { makingOf, type Making } from '../make/view.ts';
import { BriefCard, type Outcome } from './card.tsx';
import { beatMedia, briefOf, type BriefShown } from './view.ts';

/** The message a tap on Approve that saved nothing sends Claude: what failed, and in which host. */
function notSaved(brief: BriefShown, why: string, app: Pick<App, 'getHostVersion' | 'getHostCapabilities'>): string {
  const host = app.getHostVersion();
  const tools = app.getHostCapabilities()?.serverTools ? 'offers' : 'does not offer';
  return `I tapped Approve on "${brief.brief.title}", and it did not save. The card says: ${why} `
    + `(host ${host ? `${host.name} ${host.version}` : 'unknown'}, which ${tools} server tools to cards)`;
}

export function BriefLive({ app, initial }: { app: App | null | undefined; initial: BriefShown | null }) {
  const [shown, setShown] = useState<BriefShown | null>(initial);
  useEffect(() => { if (initial) setShown(initial); }, [initial]);
  const [making, setMaking] = useState<Making | null>(null);

  // Each beat's clip CMOKit keeps, played on the card (ADR-0061).
  const plays = usePlays(app, (shown?.beats ?? []).map(beatMedia));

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

  const ask = (text: string) => askHost(app, text);
  const open = (url: string) => openHost(app, url);
  const make = async (brief: BriefShown): Promise<Outcome | null> => {
    const answer = await openCard(app, { name: 'piece_make', arguments: { id: brief.piece.id } });
    if ('failed' in answer) return answer.failed;
    const read = makingOf(answer.opened.structuredContent);
    if (!read) return { tone: 'error', text: textOf(answer.opened) };
    setMaking(read);
    return null;
  };

  if (making) return <MakeLive app={app} initial={making} />;
  return <PlaysContext.Provider value={plays}><BriefCard shown={shown} approve={approve} make={make} ask={ask} open={open} /></PlaysContext.Provider>;
}
