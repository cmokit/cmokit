// The setup card's connection to Claude, through the MCP Apps SDK (ADR-0049). The host hands the card
// account_status's result. Connect asks account_status again for a fresh one-time link, as each works
// once and expires within minutes, and opens it with the host's open-link, which Claude confirms with
// the person. Disconnect opens the connection's page on the account page the same way, where the person
// disconnects it (ADR-0019): the card changes nothing itself. When the person comes back to the
// conversation, the card reads the status again.
import { type App } from '@modelcontextprotocol/ext-apps';
import { useApp, useHostStyles } from '@modelcontextprotocol/ext-apps/react';
import { StrictMode, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '../theme.css';
import { replaced } from '../ui/fresh.ts';
import { Replaced } from '../ui/replaced.tsx';
import { openLink } from '../ui/open.ts';
import { keepBrand, withBrand } from '../ui/brand.ts';
import { shownNow, unread } from '../ui/host.ts';
import { callTool, keepTap } from '../ui/call.ts';
import { SetupCard, type Outcome } from './card.tsx';
import { linkFor, type Row, type Status } from './rows.ts';

type Result = {
  structuredContent?: Status;
  content?: { type: string; text?: string }[];
  isError?: boolean;
};

const statusOf = (result: Result): Status | undefined =>
  result.structuredContent?.connections ? result.structuredContent : undefined;
const textOf = (result: Result): string =>
  result.content?.find((c) => c.type === 'text')?.text ?? 'That did not work.';

function Root() {
  const [unreadable, setUnreadable] = useState<string | null>(null);
  const [gone, setGone] = useState(false);
  const [status, setStatus] = useState<Status | null>(null);
  const opened = useRef(false);
  const { app, error } = useApp({
    appInfo: { name: 'cmokit-setup', version: '0.1.0' },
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
          const read = statusOf(result as Result);
          if (read) setStatus(read);
        });
      };
    },
  });
  useHostStyles(app, app?.getHostContext());

  const read = async (): Promise<Result> => {
    const result = (await callTool(
      app!,
      withBrand({ name: 'account_status', arguments: {} }),
    )) as Result;
    const fresh = statusOf(result);
    if (fresh) setStatus(fresh);
    return result;
  };
  // Back from connecting something: read the status again, once.
  useEffect(() => {
    const back = () => {
      if (!app || !opened.current || document.visibilityState !== 'visible') return;
      opened.current = false;
      read().catch(() => {});
    };
    document.addEventListener('visibilitychange', back);
    window.addEventListener('focus', back);
    return () => {
      document.removeEventListener('visibilitychange', back);
      window.removeEventListener('focus', back);
    };
  }, [app]);

  if (error)
    return <p className="p-4 text-problem">The card could not reach Claude: {error.message}</p>;
  if (unreadable) return <p className="p-4 text-problem">{unreadable}</p>;
  if (gone) return <Replaced />;

  const connect = async (row: Row): Promise<Outcome | null> => {
    if (!app)
      return {
        tone: 'error',
        text: 'The card is not connected to Claude yet. Try again in a moment.',
      };
    try {
      const result = await read();
      if (result.isError) return { tone: 'error', text: textOf(result) };
      const url = row.what && linkFor(statusOf(result) ?? {}, row.what);
      if (!url) return { tone: 'info', text: `${row.label} is connected now.` };
      opened.current = true;
      if (!(await openLink(app, url))) {
        opened.current = false;
        return {
          tone: 'error',
          text: `Claude did not open the link. Ask Claude for the ${row.label} link instead.`,
        };
      }
      return null;
    } catch (failed) {
      return { tone: 'error', text: `Could not reach CMOKit: ${(failed as Error).message}` };
    }
  };

  const disconnect = async (row: Row): Promise<Outcome | null> => {
    if (!app)
      return {
        tone: 'error',
        text: 'The card is not connected to Claude yet. Try again in a moment.',
      };
    if (!row.page) return { tone: 'info', text: `Ask Claude where to disconnect ${row.label}.` };
    opened.current = true;
    if (!(await openLink(app, row.page))) {
      opened.current = false;
      return {
        tone: 'error',
        text: `Claude did not open the link. Ask Claude for ${row.label}'s page instead.`,
      };
    }
    return null;
  };

  return <SetupCard status={status} connect={connect} disconnect={disconnect} />;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
);
