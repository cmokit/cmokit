// The make card's connection to Claude, through the MCP Apps SDK (ADR-0049). The host hands the card
// piece_make's result; the card at work is make/live.tsx.
import { type App } from '@modelcontextprotocol/ext-apps';
import { useApp, useHostStyles } from '@modelcontextprotocol/ext-apps/react';
import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '../theme.css';
import { keepBrand } from '../ui/brand.ts';
import { keepTap } from '../ui/call.ts';
import { keepPlays } from '../ui/player.tsx';
import { type Result, shownNow, unread } from '../ui/host.ts';
import { MakeLive } from './live.tsx';
import { makingOf, type Making } from './view.ts';

function Root() {
  const [unreadable, setUnreadable] = useState<string | null>(null);
  const [making, setMaking] = useState<Making | null>(null);
  const { app, error } = useApp({
    appInfo: { name: 'cmokit-make', version: '0.1.0' },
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
          const read = makingOf((result as Result).structuredContent);
          if (read) setMaking(read);
        });
      };
    },
  });
  useHostStyles(app, app?.getHostContext());

  if (error)
    return <p className="p-4 text-problem">The card could not reach Claude: {error.message}</p>;
  if (unreadable) return <p className="p-4 text-problem">{unreadable}</p>;
  return <MakeLive app={app} initial={making} />;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
);
