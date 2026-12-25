// The brief card at work (ADR-0049, CNT-34), in its own frame or opened in another card's. It is handed
// piece_show's result. Approve calls the server's card-only tool, on CMOKit itself at the card's tap
// address or else through the host (ui/call.ts), which records the approval of the brief as the card
// showed it, or of the changes since the last approval the person approved one at a time, and answers
// the brief as it now stands; the model never calls it. Open asks the host for full screen, and shows the
// whole storyboard in place where the host has none. Once the brief is approved, with no change left
// waiting, the card reads piece_make and turns to the next step the make card names: Upload your clips
// opens the upload page at the first missing clip, Record the voiceover opens its teleprompter, and the
// video's step turns it into the make card in this frame, so the person sees the video being made and
// what comes next on the same card (ADR-0060). Change saves the person's own edit of the brief's words
// by piece_edit, another tool only the card calls; a bigger change is asked of Claude in
// the chat, as the card says. A tap that saved nothing says why on the card, and the trace keeps it.
import { type App } from '@modelcontextprotocol/ext-apps';
import { useEffect, useState } from 'react';
import { withBrand } from '../ui/brand.ts';
import { callTool } from '../ui/call.ts';
import { openCard, openHost, NOT_YET, textOf } from '../ui/host.ts';
import { trace } from '../ui/trace.ts';
import { PlaysContext, keepPlays, usePlays } from '../ui/player.tsx';
import { useOpened } from '../ui/opened.tsx';
import { makingOf, type Making } from '../make/view.ts';
import { BriefCard, type After, type Outcome } from './card.tsx';
import { nextOf, stepsOf, type Next } from './summary.ts';
import { beatMedia, briefOf, waiting, type BriefShown, type editOf } from './view.ts';

export function BriefLive({
  app,
  initial,
}: {
  app: App | null | undefined;
  initial: BriefShown | null;
}) {
  const cards = useOpened();
  const [shown, setShown] = useState<BriefShown | null>(initial);
  useEffect(() => {
    if (initial) setShown(initial);
  }, [initial]);
  const [making, setMaking] = useState<Making | null>(null);
  const [full, setFull] = useState(false);

  useInline(app, setFull);
  const after = useAfter(app, shown);

  const expand = async () => {
    trace('click', { button: 'open', connected: Boolean(app) });
    // Claude grants full screen only from a recent tap, so this runs straight from the button.
    if (app?.getHostContext()?.availableDisplayModes?.includes('fullscreen')) {
      try {
        await app.requestDisplayMode({ mode: 'fullscreen' });
      } catch {
        // The whole storyboard shows in place instead.
      }
    }
    setFull(true);
  };
  const close = async () => {
    if (app?.getHostContext()?.displayMode === 'fullscreen') {
      try {
        await app.requestDisplayMode({ mode: 'inline' });
      } catch {
        // The card goes back to its short view all the same.
      }
    }
    setFull(false);
  };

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
      const result = await callTool(app, withBrand({ name: 'piece_approve', arguments: args }));
      if (!result.isError) {
        keepPlays(result);
        const fresh = briefOf(result.structuredContent);
        if (fresh) setShown(fresh);
        // Approved as a whole: the card turns to the next step, in the chat.
        if (fresh?.piece.status === 'approved' && waiting(fresh).length === 0) void close();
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
      const result = await callTool(
        app,
        withBrand({
          name: 'piece_edit',
          arguments: { id: brief.piece.id, seen: brief.piece.updated_at, ...change },
        }),
      );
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

  // The next step once approved: the upload page's teleprompter, or the make card in this frame.
  const onNext = async (next: Next): Promise<Outcome | null> => {
    trace('click', { button: next.act, connected: Boolean(app) });
    if (next.act === 'voice' || next.act === 'clips')
      return next.open
        ? open(next.open)
        : { tone: 'error', text: "The upload page isn't available here." };
    return shown ? make(shown) : null;
  };

  if (making) return cards.make(app, making);
  return (
    <PlaysContext.Provider value={plays}>
      <BriefCard
        shown={shown}
        approve={approve}
        edit={edit}
        open={open}
        full={full}
        expand={() => void expand()}
        close={() => void close()}
        after={after}
        onNext={onNext}
      />
    </PlaysContext.Provider>
  );
}

// The host may leave full screen itself, as from its own close: the card goes back to its short view.
function useInline(app: App | null | undefined, setFull: (full: boolean) => void) {
  useEffect(() => {
    const left = () => {
      if (app?.getHostContext()?.displayMode === 'inline') setFull(false);
    };
    app?.addEventListener('hostcontextchanged', left);
    return () => app?.removeEventListener('hostcontextchanged', left);
  }, [app, setFull]);
}

// Once approved, with nothing waiting, the card reads what comes next, again whenever the brief is saved.
function useAfter(app: App | null | undefined, shown: BriefShown | null): After | null {
  const [after, setAfter] = useState<After | null>(null);
  const settled =
    !!shown &&
    (shown.piece.status === 'approved' || shown.piece.status === 'posted') &&
    waiting(shown).length === 0;
  const id = settled ? shown?.piece.id : undefined;
  const saved = shown?.piece.updated_at;
  useEffect(() => {
    let live = true;
    const read = async () => {
      if (!app || !id || !saved) return;
      try {
        const result = await callTool(app, withBrand({ name: 'piece_make', arguments: { id } }), {
          stay: true,
        });
        const next = makingOf(result.structuredContent);
        if (live && next) setAfter({ steps: stepsOf(next), next: nextOf(next) });
      } catch {
        // A read that fails leaves the steps as they were.
      }
    };
    void read();
    return () => {
      live = false;
    };
  }, [app, id, saved]);

  return after;
}
