// The make card's connection to Claude, through the MCP Apps SDK (ADR-0049). The host hands the card
// piece_make's result. Done, and Got it on a beat of the clips step, call the server's card-only tool,
// which marks the step (or the beat's clip) done on the piece,
// and on the post step finds the post on the brand's Instagram and records it, and answers the steps
// as they now stand; the model never calls it. Open opens a page outside Claude by the host's
// open-link, which Claude confirms. Each clip and video the steps link plays on the card itself, by
// links the card-only media tool signs. Propose a boost sends Claude a message in the person's words, so
// the boost card comes up, and the boost still waits for their Approve there. The switch at the top
// calls piece_maker and Make it calls piece_render; while the video is being made, the card reads
// piece_make every few seconds until it is ready.
import { type App } from '@modelcontextprotocol/ext-apps';
import { useApp, useHostStyles } from '@modelcontextprotocol/ext-apps/react';
import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '../theme.css';
import { openLink } from '../ui/open.ts';
import { keepBrand, withBrand } from '../ui/brand.ts';
import { callTool, keepTap } from '../ui/call.ts';
import { PlaysContext, keepPlays, usePlays } from '../ui/player.tsx';
import { MakeCard, type Outcome } from './card.tsx';
import { makingOf, rendering, type MakeStep, type Making } from './view.ts';

type Result = { structuredContent?: unknown; content?: { type: string; text?: string }[]; isError?: boolean };

const textOf = (result: Result): string => result.content?.find((c) => c.type === 'text')?.text ?? 'That did not work.';
const NOT_YET: Outcome = { tone: 'error', text: 'The card is not connected to Claude yet. Try again in a moment.' };
/** How often the card looks again while a video is being made. */
const POLL_MS = 5000;

function Root() {
  const [making, setMaking] = useState<Making | null>(null);
  const { app, error } = useApp({
    appInfo: { name: 'cmokit-make', version: '0.1.0' },
    capabilities: {},
    onAppCreated: (created: App) => {
      created.ontoolresult = (result) => {
        keepBrand(result);
        keepTap(result);
        keepPlays(result);
        const read = makingOf((result as Result).structuredContent);
        if (read) setMaking(read);
      };
    },
  });
  useHostStyles(app, app?.getHostContext());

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

  if (error) return <p className="p-4 text-problem">The card could not reach Claude: {error.message}</p>;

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

  const open = async (url: string): Promise<Outcome | null> => {
    if (!app) return NOT_YET;
    return await openLink(app, url) ? null : { tone: 'error', text: 'Claude did not open the link.' };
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

  return <PlaysContext.Provider value={plays}><MakeCard making={making} done={done} act={act} open={open} ask={ask} /></PlaysContext.Provider>;
}

createRoot(document.getElementById('root')!).render(<StrictMode><Root /></StrictMode>);
