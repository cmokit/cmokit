// The plan card's connection to Claude, through the MCP Apps SDK (ADR-0049, CNT-34). The host hands the
// card plan_show's or experiment_show's result. Approve the week calls the server's card-only
// plan_approve, which starts the experiments and approves the briefs the card showed; Start calls
// experiments_start, which starts the one experiment shown. Each answers the plan as it now stands; the
// model never calls them. A change or a read is asked of Claude in the chat, as the card says.
import { type App } from '@modelcontextprotocol/ext-apps';
import { useEffect, useState } from 'react';
import { withBrand } from '../ui/brand.ts';
import { callTool } from '../ui/call.ts';
import { openHost, NOT_YET, textOf, type Result } from '../ui/host.ts';
import { PlaysContext, keepPlays, usePlays } from '../ui/player.tsx';
import { beatMedia } from '../brief/view.ts';
import { PlanCard, type Outcome } from './card.tsx';
import { approveArguments, planOf, startArguments, type Plan } from './view.ts';

/** The plan card at work, in its own frame or opened in another card's. */
export function PlanLive({ app, initial }: { app: App | null | undefined; initial: Plan | null }) {
  const [shown, setShown] = useState<Plan | null>(initial);
  useEffect(() => {
    if (initial) setShown(initial);
  }, [initial]);

  // Each beat's clip CMOKit keeps, played on the card (ADR-0061).
  const plays = usePlays(
    app,
    (shown?.pieces ?? []).flatMap((p) => (p.brief?.beats ?? []).map(beatMedia)),
  );

  const start = async (plan: Plan): Promise<Outcome | null> => {
    if (!app) return NOT_YET;
    try {
      const result = (await callTool(
        app,
        withBrand(
          plan.week
            ? { name: 'plan_approve', arguments: approveArguments(plan) }
            : { name: 'experiments_start', arguments: startArguments(plan) },
        ),
      )) as Result;
      if (result.isError) return { tone: 'error', text: textOf(result) };
      keepPlays(result);
      const fresh = planOf(result.structuredContent);
      if (fresh) setShown(fresh);
      return null;
    } catch (failed) {
      return { tone: 'error', text: `Could not reach CMOKit: ${(failed as Error).message}` };
    }
  };

  const open = (url: string) => openHost(app, url);

  return (
    <PlaysContext.Provider value={plays}>
      <PlanCard shown={shown} start={start} open={open} />
    </PlaysContext.Provider>
  );
}
