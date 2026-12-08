// The plan card's connection to Claude, through the MCP Apps SDK (ADR-0049, CNT-34). The host hands the
// card plan_show's or experiment_show's result. Approve the week calls the server's card-only
// plan_approve, which starts the experiments and approves the briefs the card showed; Start calls
// experiments_start, which starts the one experiment shown. Each answers the plan as it now stands; the
// model never calls them. Change and Read send Claude a message in the person's words.
import { type App } from '@modelcontextprotocol/ext-apps';
import { useApp, useHostStyles } from '@modelcontextprotocol/ext-apps/react';
import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '../theme.css';
import { openLink } from '../ui/open.ts';
import { keepBrand, withBrand } from '../ui/brand.ts';
import { callTool, keepTap } from '../ui/call.ts';
import { PlaysContext, keepPlays, usePlays } from '../ui/player.tsx';
import { beatMedia } from '../brief/view.ts';
import { PlanCard, type Outcome } from './card.tsx';
import { approveArguments, planOf, startArguments, type Plan } from './view.ts';

type Result = { structuredContent?: unknown; content?: { type: string; text?: string }[]; isError?: boolean };

const textOf = (result: Result): string => result.content?.find((c) => c.type === 'text')?.text ?? 'That did not work.';
const NOT_YET: Outcome = { tone: 'error', text: 'The card is not connected to Claude yet. Try again in a moment.' };

function Root() {
  const [shown, setShown] = useState<Plan | null>(null);
  const { app, error } = useApp({
    appInfo: { name: 'cmokit-plan', version: '0.1.0' },
    capabilities: {},
    onAppCreated: (created: App) => {
      created.ontoolresult = (result) => {
        keepBrand(result);
        keepTap(result);
        keepPlays(result);
        const read = planOf((result as Result).structuredContent);
        if (read) setShown(read);
      };
    },
  });
  useHostStyles(app, app?.getHostContext());

  // Each beat's clip CMOKit keeps, played on the card (ADR-0061).
  const plays = usePlays(app, (shown?.pieces ?? []).flatMap((p) => (p.brief?.beats ?? []).map(beatMedia)));

  if (error) return <p className="p-4 text-problem">The card could not reach Claude: {error.message}</p>;

  const start = async (plan: Plan): Promise<Outcome | null> => {
    if (!app) return NOT_YET;
    try {
      const result = await callTool(app, withBrand(plan.week
        ? { name: 'plan_approve', arguments: approveArguments(plan) }
        : { name: 'experiments_start', arguments: startArguments(plan) })) as Result;
      if (result.isError) return { tone: 'error', text: textOf(result) };
      keepPlays(result);
      const fresh = planOf(result.structuredContent);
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

  return <PlaysContext.Provider value={plays}><PlanCard shown={shown} start={start} ask={ask} open={open} /></PlaysContext.Provider>;
}

createRoot(document.getElementById('root')!).render(<StrictMode><Root /></StrictMode>);
