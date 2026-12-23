// The status card's connection to Claude, through the MCP Apps SDK (ADR-0049). The host hands the card
// work_status's result. A button that opens a step's card opens it in this frame, by the tool that shows
// it; Check again reads the status again by work_status, on CMOKit itself; a button that opens a page
// opens it outside Claude by the host's open-link, which Claude confirms. No button sends Claude a
// message, as some hosts refuse one. The card stays inline and shows the rest of its list in place.
import { type App } from '@modelcontextprotocol/ext-apps';
import { useApp, useHostStyles } from '@modelcontextprotocol/ext-apps/react';
import { StrictMode, useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import '../theme.css';
import { replaced } from '../ui/fresh.ts';
import { Cards } from '../ui/cards.tsx';
import { Replaced } from '../ui/replaced.tsx';
import { keepBrand } from '../ui/brand.ts';
import { keepTap } from '../ui/call.ts';
import { openCard, openHost, NOT_YET, textOf, type Result, shownNow, unread } from '../ui/host.ts';
import { BoostLive } from '../boost/live.tsx';
import { shownOf } from '../boost/view.ts';
import { BriefLive } from '../brief/live.tsx';
import { briefOf } from '../brief/view.ts';
import { MakeLive } from '../make/live.tsx';
import { makingOf } from '../make/view.ts';
import { PlanLive } from '../plan/live.tsx';
import { planOf } from '../plan/view.ts';
import { StatusCard, type Outcome } from './card.tsx';
import { statusOf, type StatusAction, type WorkStatus } from './view.ts';

/** The step's own card for the answer of the tool that shows it, at work in this frame; null if it reads as none. */
function cardFor(app: App, name: string, result: Result): ReactNode | null {
  const data = result.structuredContent;
  if (name === 'piece_show') {
    const read = briefOf(data);
    return read ? <BriefLive app={app} initial={read} /> : null;
  }
  if (name === 'piece_make') {
    const read = makingOf(data);
    return read ? <MakeLive app={app} initial={read} /> : null;
  }
  if (name === 'boost_results') {
    const read = shownOf(data);
    return read ? <BoostLive app={app} initial={read} /> : null;
  }
  if (name === 'experiment_show') {
    const read = planOf(data);
    return read ? <PlanLive app={app} initial={read} /> : null;
  }
  return null;
}

function Root() {
  const [unreadable, setUnreadable] = useState<string | null>(null);
  const [gone, setGone] = useState(false);
  const [status, setStatus] = useState<WorkStatus | null>(null);
  const [opened, setOpened] = useState<ReactNode | null>(null);
  const { app, error } = useApp({
    appInfo: { name: 'cmokit-status', version: '0.1.0' },
    capabilities: { availableDisplayModes: ['inline'] },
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
          const read = statusOf((result as Result).structuredContent);
          if (read) setStatus(read);
        });
      };
    },
  });
  useHostStyles(app, app?.getHostContext());

  if (error)
    return <p className="p-4 text-problem">The card could not reach Claude: {error.message}</p>;
  if (unreadable) return <p className="p-4 text-problem">{unreadable}</p>;
  if (gone) return <Replaced />;
  if (opened) return opened;

  const act = async (action: StatusAction): Promise<Outcome | null> => {
    if (!app) return NOT_YET;
    if (action.show) {
      const answer = await openCard(app, action.show);
      if ('failed' in answer) return answer.failed;
      const card = cardFor(app, action.show.name, answer.opened);
      if (!card) return { tone: 'error', text: textOf(answer.opened) };
      setOpened(card);
      return null;
    }
    if (action.refresh) {
      const answer = await openCard(app, {
        name: 'work_status',
        arguments: status?.experiment ? { experiment: status.experiment } : {},
      });
      if ('failed' in answer) return answer.failed;
      const read = statusOf(answer.opened.structuredContent);
      if (!read) return { tone: 'error', text: textOf(answer.opened) };
      setStatus(read);
      return null;
    }
    if (action.open) return openHost(app, action.open);
    return null;
  };

  return <StatusCard status={status} act={act} />;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Cards>
      <Root />
    </Cards>
  </StrictMode>,
);
