// The brief card's connection to Claude, through the MCP Apps SDK (ADR-0049, CNT-34). The host hands the
// card piece_show's result; the card at work is brief/live.tsx.
import { type App } from '@modelcontextprotocol/ext-apps';
import { useApp, useHostStyles } from '@modelcontextprotocol/ext-apps/react';
import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '../theme.css';
import { keepBrand } from '../ui/brand.ts';
import { keepTap } from '../ui/call.ts';
import { trace, traceHost } from '../ui/trace.ts';
import { keepPlays } from '../ui/player.tsx';
import { type Result, shownNow, unread } from '../ui/host.ts';
import { BriefLive } from './live.tsx';
import { briefOf, type BriefShown } from './view.ts';

function Root() {
  const [unreadable, setUnreadable] = useState<string | null>(null);
  const [shown, setShown] = useState<BriefShown | null>(null);
  const { app, error } = useApp({
    appInfo: { name: 'cmokit-brief', version: '0.1.0' },
    capabilities: {},
    onAppCreated: (created: App) => {
      created.ontoolresult = (result) => {
        keepBrand(result);
        keepTap(result);
        // What the card shows as it stands now, not as it was when the host first handed it (ADR-0049).
        void shownNow(created, result).then((result) => {
          const failed = unread(result);
          setUnreadable(failed);
          if (failed) return;
          keepPlays(result);
          const read = briefOf((result as Result).structuredContent);
          if (read) setShown(read);
        });
      };
    },
  });
  useHostStyles(app, app?.getHostContext());
  // The trace notes the host once the card is connected to it (ADR-0049).
  useEffect(() => {
    if (!app) return;
    traceHost(app);
    trace('connected');
  }, [app]);

  if (error)
    return <p className="p-4 text-problem">The card could not reach Claude: {error.message}</p>;
  if (unreadable) return <p className="p-4 text-problem">{unreadable}</p>;
  return <BriefLive app={app} initial={shown} />;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
);
