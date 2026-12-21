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
import { replaced } from '../ui/fresh.ts';
import { Replaced } from '../ui/replaced.tsx';
import { keepBrand } from '../ui/brand.ts';
import { keepTap } from '../ui/call.ts';
import { keepPlays } from '../ui/player.tsx';
import { type Result, shownNow, unread } from '../ui/host.ts';
import { PlanLive } from './live.tsx';
import { planOf, type Plan } from './view.ts';

function Root() {
  const [unreadable, setUnreadable] = useState<string | null>(null);
  const [gone, setGone] = useState(false);
  const [shown, setShown] = useState<Plan | null>(null);
  const { app, error } = useApp({
    appInfo: { name: 'cmokit-plan', version: '0.1.0' },
    capabilities: {},
    onAppCreated: (created: App) => {
      created.ontoolresult = (result) => {
        keepBrand(result);
        keepTap(result);
        // What the card shows as it stands now, not as it was when the host first handed it (ADR-0049).
        const handed = result;
        void shownNow(created, result).then((result) => {
          const failed = unread(result);
          setUnreadable(failed);
          if (failed) return;
          setGone(replaced(handed, result));
          keepPlays(result);
          const read = planOf((result as Result).structuredContent);
          if (read) setShown(read);
        });
      };
    },
  });
  useHostStyles(app, app?.getHostContext());

  if (error)
    return <p className="p-4 text-problem">The card could not reach Claude: {error.message}</p>;
  if (unreadable) return <p className="p-4 text-problem">{unreadable}</p>;
  if (gone) return <Replaced />;
  return <PlanLive app={app} initial={shown} />;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
);
