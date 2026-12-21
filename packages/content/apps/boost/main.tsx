// The boost card's connection to Claude, through the MCP Apps SDK (ADR-0049). The host hands the card
// boost_propose's, boost_change's or boost_results' result, and BoostLive does the rest.
import { type App } from '@modelcontextprotocol/ext-apps';
import { useApp, useHostStyles } from '@modelcontextprotocol/ext-apps/react';
import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '../theme.css';
import { replaced } from '../ui/fresh.ts';
import { Replaced } from '../ui/replaced.tsx';
import { keepBrand } from '../ui/brand.ts';
import { keepTap } from '../ui/call.ts';
import { type Result, shownNow, unread } from '../ui/host.ts';
import { BoostLive } from './live.tsx';
import { shownOf, type Shown } from './view.ts';

function Root() {
  const [unreadable, setUnreadable] = useState<string | null>(null);
  const [gone, setGone] = useState(false);
  const [shown, setShown] = useState<Shown | null>(null);
  const { app, error } = useApp({
    appInfo: { name: 'cmokit-boost', version: '0.1.0' },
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
          const read = shownOf((result as Result).structuredContent);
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
  return <BoostLive app={app} initial={shown} />;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
);
