// The brief card at work (ADR-0049, CNT-34), in its own frame or opened in another card's. It is handed
// piece_show's result. Approve calls the server's card-only tool, on CMOKit itself at the card's tap
// address or else through the host (ui/call.ts), which records the approval of the brief as the card
// showed it, or of the changes since the last approval the person approved one at a time, and answers
// the brief as it now stands; the model never calls it. Once the brief is approved, with no change left
// waiting, the card turns into the make card in this frame, by piece_make, so the person sees the video
// being made and what comes next on the same card (ADR-0060). Change saves the person's own edit of the
// brief's words by piece_edit, another tool only the card calls; a bigger change is asked of Claude in
// the chat, as the card says. A tap that saved nothing says why on the card, and the trace keeps it.
import { type App } from '@modelcontextprotocol/ext-apps';
import { useEffect, useState } from 'react';
import { withBrand } from '../ui/brand.ts';
import { callTool } from '../ui/call.ts';
import { openCard, openHost, NOT_YET, textOf, type Result } from '../ui/host.ts';
import { trace } from '../ui/trace.ts';
import { PlaysContext, keepPlays, usePlays } from '../ui/player.tsx';
import { MakeLive } from '../make/live.tsx';
import { makingOf, type Making } from '../make/view.ts';
import { BriefCard, type Outcome } from './card.tsx';
import { beatMedia, briefOf, waiting, type BriefShown, type editOf } from './view.ts';

export function BriefLive({
  app,
  initial,
}: {
  app: App | null | undefined;
  initial: BriefShown | null;
}) {
  const [shown, setShown] = useState<BriefShown | null>(initial);
  useEffect(() => {
    if (initial) setShown(initial);
  }, [initial]);
  const [making, setMaking] = useState<Making | null>(null);

  // Each beat's clip CMOKit keeps, played on the card (ADR-0061).
  const plays = usePlays(app, (shown?.beats ?? []).map(beatMedia));

  const approve = async (brief: BriefShown, accept?: string[]): Promise<Outcome | null> => {
    // Changes go one at a time only while some wait; a brief never approved is approved whole.
    const partial = accept && brief.changes?.length ? accept : undefined;
    trace('click', { button: partial ? 'approve-changes' : 'approve', connected: Boolean(app) });
    if (!app) return NOT_YET;
    try {
      const args = {
        id: brief.piece.id,
        seen: brief.piece.updated_at,
        ...(partial ? { accept: partial } : {}),
      };
      const result = (await callTool(
        app,
        withBrand({ name: 'piece_approve', arguments: args }),
      )) as Result;
      if (!result.isError) {
        keepPlays(result);
        const fresh = briefOf(result.structuredContent);
        if (fresh) setShown(fresh);
        // Approved as a whole: the same card goes on to making it.
        if (fresh?.piece.status === 'approved' && waiting(fresh).length === 0) return make(fresh);
        return null;
      }
      return { tone: 'error', text: textOf(result) };
    } catch (error) {
      return { tone: 'error', text: `Could not reach CMOKit: ${(error as Error).message}` };
    }
  };

  // Change on the card saves the person's own edit of the brief's words, which wait for Approve as changes.
  const edit = async (
    brief: BriefShown,
    change: NonNullable<ReturnType<typeof editOf>>,
  ): Promise<Outcome | null> => {
    trace('click', { button: 'edit', connected: Boolean(app) });
    if (!app) return NOT_YET;
    try {
      const result = (await callTool(
        app,
        withBrand({
          name: 'piece_edit',
          arguments: { id: brief.piece.id, seen: brief.piece.updated_at, ...change },
        }),
      )) as Result;
      if (result.isError) return { tone: 'error', text: textOf(result) };
      keepPlays(result);
      const fresh = briefOf(result.structuredContent);
      if (fresh) setShown(fresh);
      return null;
    } catch (error) {
      return { tone: 'error', text: `Could not reach CMOKit: ${(error as Error).message}` };
    }
  };

  const open = (url: string) => openHost(app, url);
  async function make(brief: BriefShown): Promise<Outcome | null> {
    const answer = await openCard(app, { name: 'piece_make', arguments: { id: brief.piece.id } });
    if ('failed' in answer) return answer.failed;
    const read = makingOf(answer.opened.structuredContent);
    if (!read) return { tone: 'error', text: textOf(answer.opened) };
    setMaking(read);
    return null;
  }

  if (making) return <MakeLive app={app} initial={making} />;
  return (
    <PlaysContext.Provider value={plays}>
      <BriefCard shown={shown} approve={approve} edit={edit} open={open} />
    </PlaysContext.Provider>
  );
}
