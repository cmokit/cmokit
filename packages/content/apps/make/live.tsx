// The make card at work (ADR-0049), in its own frame or opened in another card's. It is handed
// piece_make's result. Done, and Got it on a beat of the clips step, call the server's card-only tool,
// which marks the step (or the beat's clip) done on the piece,
// and on the post step finds the post on the brand's Instagram and records it, and answers the steps
// as they now stand; the model never calls it. Open opens a page outside Claude by the host's
// open-link, which Claude confirms. Each clip and video the steps link plays on the card itself, by
// links the card-only media tool signs. Propose a boost reads what the form can offer (boost_options),
// and Propose there calls boost_propose and opens the boost card in place, where only Approve spends.
// A change to the video is asked of Claude in the chat, as the card says. The switch at the top
// calls piece_maker and Make it calls piece_render; while the video is being made, the card reads
// piece_make every few seconds until it is ready.
import { type App } from '@modelcontextprotocol/ext-apps';
import { useEffect, useState } from 'react';
import { withBrand } from '../ui/brand.ts';
import { callTool } from '../ui/call.ts';
import { openCard, openHost, NOT_YET, textOf, type Result } from '../ui/host.ts';
import { trace } from '../ui/trace.ts';
import { BoostLive } from '../boost/live.tsx';
import { shownOf, type Shown } from '../boost/view.ts';
import { PlaysContext, keepPlays, usePlays } from '../ui/player.tsx';
import { MakeCard, type Outcome } from './card.tsx';
import { boostOptionsOf, makingOf, rendering, type BoostOptions, type MakeStep, type Making } from './view.ts';

/** How often the card looks again while a video is being made. */
const POLL_MS = 5000;

export function MakeLive({ app, initial }: { app: App | null | undefined; initial: Making | null }) {
  const [making, setMaking] = useState<Making | null>(initial);
  useEffect(() => { if (initial) setMaking(initial); }, [initial]);
  // While CMOKit makes the video, look again until it is ready.
  const waiting = !!making && rendering(making);
  useEffect(() => {
    if (!app || !making || !waiting) return;
    const timer = setTimeout(() => {
      callTool(app, withBrand({ name: 'piece_make', arguments: { id: making.piece.id } }))
        .then((result) => { keepPlays(result); const fresh = makingOf((result as Result).structuredContent); setMaking(fresh ?? { ...making }); })
        .catch(() => setMaking({ ...making }));
    }, POLL_MS);
    return () => clearTimeout(timer);
  }, [app, making, waiting]);

  // Each clip and video the steps link, played on the card (ADR-0061).
  const plays = usePlays(app, (making?.steps ?? []).flatMap((s) => [
    ...s.items.map((i) => i.open), ...(s.beats ?? []).map((b) => b.open), ...(s.render?.videos ?? []).map((v) => v.link),
  ]));

  const done = async (step: MakeStep, beat?: number): Promise<Outcome | null> => {
    if (!app || !making) return NOT_YET;
    try {
      const args = { id: making.piece.id, step: step.step, ...(beat ? { beat } : {}) };
      const result = await callTool(app, withBrand({ name: 'piece_step', arguments: args })) as Result;
      if (result.isError) return { tone: 'error', text: textOf(result) };
      keepPlays(result);
      const fresh = makingOf(result.structuredContent);
      if (fresh) setMaking(fresh);
      return null;
    } catch (failed) {
      return { tone: 'error', text: `Could not reach CMOKit: ${(failed as Error).message}` };
    }
  };

  const act = async (action: { maker: 'cmokit' | 'edits' } | { render: true }): Promise<Outcome | null> => {
    if (!app || !making) return NOT_YET;
    try {
      const call = 'maker' in action
        ? { name: 'piece_maker', arguments: { id: making.piece.id, maker: action.maker } }
        : { name: 'piece_render', arguments: { id: making.piece.id } };
      const result = await callTool(app, withBrand(call)) as Result;
      if (result.isError) return { tone: 'error', text: textOf(result) };
      keepPlays(result);
      const fresh = makingOf(result.structuredContent);
      if (fresh) setMaking(fresh);
      return null;
    } catch (failed) {
      return { tone: 'error', text: `Could not reach CMOKit: ${(failed as Error).message}` };
    }
  };

  const open = (url: string) => openHost(app, url);

  // The boost form asks boost_options what it can offer, and Propose opens the boost card in place.
  const [boosted, setBoosted] = useState<Shown | null>(null);
  const boost = {
    options: async (): Promise<BoostOptions | Outcome> => {
      if (!app || !making) return NOT_YET;
      trace('click', { button: 'boost-options', connected: true });
      try {
        const result = await callTool(app, withBrand({ name: 'boost_options', arguments: { piece: making.piece.id } })) as Result;
        if (result.isError) return { tone: 'error', text: textOf(result) };
        return boostOptionsOf(result.structuredContent) ?? { tone: 'error', text: textOf(result) };
      } catch (failed) {
        return { tone: 'error', text: `Could not reach CMOKit: ${(failed as Error).message}` };
      }
    },
    propose: async (args: Record<string, unknown>): Promise<Outcome | null> => {
      const answer = await openCard(app, { name: 'boost_propose', arguments: args });
      if ('failed' in answer) return answer.failed;
      const read = shownOf(answer.opened.structuredContent);
      if (!read) return { tone: 'error', text: textOf(answer.opened) };
      setBoosted(read);
      return null;
    },
  };

  if (boosted) return <BoostLive app={app} initial={boosted} />;
  return <PlaysContext.Provider value={plays}><MakeCard making={making} done={done} act={act} open={open} boost={boost} /></PlaysContext.Provider>;
}
