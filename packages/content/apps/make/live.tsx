// The make card at work (ADR-0049), in its own frame or opened in another card's. It is handed
// piece_make's result. Done, and Got it on a beat of the clips step, call the server's card-only tool,
// which marks the step (or the beat's clip) done on the piece,
// and on the post step finds the post on the brand's Instagram and records it, and answers the steps
// as they now stand; the model never calls it. Open opens a page outside Claude by the host's
// open-link, which Claude confirms. Each clip and video the steps link plays on the card itself, by
// links the card-only media tool signs. Propose a boost reads what the form can offer (boost_options),
// and Propose there calls boost_propose and opens the boost card in place, where only Approve spends.
// The switch at the top calls piece_maker, Make it calls piece_render, Post now calls piece_post and
// Save on the caption calls piece_caption, each a tool only the card calls. While the video is being
// made or posted, the card reads piece_make every few seconds until it is done, and it reads it again
// whenever the person comes back to it, as from the upload page after a change. Each time where the
// Reel stands changes, the card tells Claude (updateModelContext), so Claude answers from it.
import { type App } from '@modelcontextprotocol/ext-apps';
import { useEffect, useState } from 'react';
import { withBrand } from '../ui/brand.ts';
import { callTool } from '../ui/call.ts';
import { openCard, openHost, NOT_YET, textOf } from '../ui/host.ts';
import { trace } from '../ui/trace.ts';
import { BoostLive } from '../boost/live.tsx';
import { shownOf, type Shown } from '../boost/view.ts';
import { PlaysContext, keepPlays, usePlays } from '../ui/player.tsx';
import { useOpened } from '../ui/opened.tsx';
import { briefOf, type BriefShown } from '../brief/view.ts';
import { MakeCard, type Outcome } from './card.tsx';
import { Paused } from './paused.tsx';
import {
  boostOptionsOf,
  contextOf,
  makingOf,
  working,
  type BoostOptions,
  type MakeStep,
  type Making,
} from './view.ts';

/** How often the card looks again while a video is being made. */
const POLL_MS = 5000;

export function MakeLive({
  app,
  initial,
}: {
  app: App | null | undefined;
  initial: Making | null;
}) {
  const cards = useOpened();
  const [making, setMaking] = useState<Making | null>(initial);
  useEffect(() => {
    if (initial) setMaking(initial);
  }, [initial]);
  // Reads where the piece stands now. A read that fails leaves the card as it was, and looks again after.
  const look = (from: Making) => {
    if (!app) return;
    callTool(app, withBrand({ name: 'piece_make', arguments: { id: from.piece.id } }))
      .then((result) => {
        keepPlays(result);
        const fresh = makingOf(result.structuredContent);
        setMaking(fresh ?? { ...from });
      })
      .catch(() => setMaking({ ...from }));
  };
  // While CMOKit makes the video or posts it, look again until it is done.
  const waiting = !!making && working(making);
  useEffect(() => {
    if (!app || !making || !waiting) return;
    const timer = setTimeout(() => look(making), POLL_MS);
    return () => clearTimeout(timer);
  }, [app, making, waiting]);
  // Coming back to the card, as from the upload page after changing a clip, look again.
  useEffect(() => {
    if (!app || !making) return;
    const back = () => {
      if (document.visibilityState === 'visible') look(making);
    };
    document.addEventListener('visibilitychange', back);
    return () => document.removeEventListener('visibilitychange', back);
  }, [app, making]);
  // Claude answers from where the Reel stands, so the card tells it each time that changes.
  const context = making ? contextOf(making) : null;
  useEffect(() => {
    if (!app || !context) return;
    app.updateModelContext({ content: [{ type: 'text', text: context }] }).catch(() => undefined);
  }, [app, context]);

  // Each clip and video the steps link, played on the card (ADR-0061).
  const plays = usePlays(
    app,
    (making?.steps ?? []).flatMap((s) => [
      ...s.items.map((i) => i.open),
      ...(s.beats ?? []).map((b) => b.open),
      ...(s.render?.videos ?? []).map((v) => v.link),
    ]),
  );

  const done = async (step: MakeStep, beat?: number): Promise<Outcome | null> => {
    if (!app || !making) return NOT_YET;
    try {
      const args = { id: making.piece.id, step: step.step, ...(beat ? { beat } : {}) };
      const result = await callTool(app, withBrand({ name: 'piece_step', arguments: args }));
      if (result.isError) return { tone: 'error', text: textOf(result) };
      keepPlays(result);
      const fresh = makingOf(result.structuredContent);
      if (fresh) setMaking(fresh);
      return null;
    } catch (failed) {
      return { tone: 'error', text: `Could not reach CMOKit: ${(failed as Error).message}` };
    }
  };

  const act = async (
    action: Parameters<typeof MakeCard>[0]['act'] extends (a: infer A) => unknown ? A : never,
  ): Promise<Outcome | null> => {
    if (!app || !making) return NOT_YET;
    const id = making.piece.id;
    try {
      const call =
        'maker' in action
          ? { name: 'piece_maker', arguments: { id, maker: action.maker } }
          : 'post' in action
            ? {
                name: 'piece_post',
                arguments: { id, hook: action.post, ...(action.replace ? { replace: true } : {}) },
              }
            : 'caption' in action
              ? { name: 'piece_caption', arguments: { id, caption: action.caption } }
              : { name: 'piece_render', arguments: { id } };
      trace('click', {
        button:
          'post' in action
            ? 'post'
            : 'caption' in action
              ? 'caption'
              : 'maker' in action
                ? 'maker'
                : 'render',
        connected: true,
      });
      const result = await callTool(app, withBrand(call));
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
        const result = await callTool(
          app,
          withBrand({ name: 'boost_options', arguments: { piece: making.piece.id } }),
        );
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

  // While the brief waits for approval again, the card opens it in place.
  const [brief, setBrief] = useState<BriefShown | null>(null);
  const openBrief = async (): Promise<Outcome | null> => {
    if (!making) return NOT_YET;
    trace('click', { button: 'open-brief', connected: Boolean(app) });
    const answer = await openCard(app, { name: 'piece_show', arguments: { id: making.piece.id } });
    if ('failed' in answer) return answer.failed;
    const read = briefOf(answer.opened.structuredContent);
    if (!read) return { tone: 'error', text: textOf(answer.opened) };
    setBrief(read);
    return null;
  };

  if (brief) return cards.brief(app, brief);
  if (boosted) return <BoostLive app={app} initial={boosted} />;
  if (making?.paused) return <Paused making={making} openBrief={openBrief} />;
  return (
    <PlaysContext.Provider value={plays}>
      <MakeCard making={making} done={done} act={act} open={open} boost={boost} />
    </PlaysContext.Provider>
  );
}
