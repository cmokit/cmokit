// The messages card's connection to Claude, through the MCP Apps SDK (ADR-0049, ADR-0062). The host hands
// the card messages_show's result. Send calls message_send, a tool only this card calls, so a reply goes
// out only on the person's tap; Save keeps an edited reply through messages_show; Reply in Instagram opens
// the conversation there with the host's open-link.
import { type App } from '@modelcontextprotocol/ext-apps';
import { useApp, useHostStyles } from '@modelcontextprotocol/ext-apps/react';
import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '../theme.css';
import { replaced } from '../ui/fresh.ts';
import { Replaced } from '../ui/replaced.tsx';
import { keepBrand, withBrand } from '../ui/brand.ts';
import { callTool, keepTap } from '../ui/call.ts';
import {
  NOT_YET,
  openHost,
  textOf,
  type Outcome,
  type Result,
  shownNow,
  unread,
} from '../ui/host.ts';
import { trace, traceHost } from '../ui/trace.ts';
import { MessagesCard } from './card.tsx';
import { inboxOf, type Inbox, type Thread } from './view.ts';

function Root() {
  const [unreadable, setUnreadable] = useState<string | null>(null);
  const [gone, setGone] = useState(false);
  const [inbox, setInbox] = useState<Inbox | null>(null);
  const { app, error } = useApp({
    appInfo: { name: 'cmokit-messages', version: '0.1.0' },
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
          const read = inboxOf((result as Result).structuredContent);
          if (read) setInbox(read);
        });
      };
    },
  });
  useHostStyles(app, app?.getHostContext());
  useEffect(() => {
    if (!app) return;
    traceHost(app);
    trace('connected');
  }, [app]);

  if (error)
    return <p className="p-4 text-problem">The card could not reach Claude: {error.message}</p>;
  if (unreadable) return <p className="p-4 text-problem">{unreadable}</p>;
  if (gone) return <Replaced />;

  /** Calls one of the card's tools and answers the inbox it gives back, or what failed. */
  const ask = async (
    name: string,
    args: Record<string, unknown>,
  ): Promise<{ inbox: Inbox } | { failed: Outcome }> => {
    if (!app) return { failed: NOT_YET };
    trace('click', { button: name, connected: true });
    try {
      const result = await callTool(app, withBrand({ name, arguments: args }));
      if (result.isError) return { failed: { tone: 'error', text: textOf(result) } };
      const fresh = inboxOf(result.structuredContent);
      return fresh
        ? { inbox: fresh }
        : { failed: { tone: 'error', text: 'CMOKit answered without the inbox. Try again.' } };
    } catch (failed) {
      return {
        failed: { tone: 'error', text: `Could not reach CMOKit: ${(failed as Error).message}` },
      };
    }
  };

  return (
    <MessagesCard
      inbox={inbox}
      send={(thread: Thread) =>
        ask('message_send', {
          conversation: thread.id,
          text: thread.draft?.text ?? '',
          answers: thread.answers ?? '',
        })
      }
      save={(thread: Thread, text: string) =>
        ask('messages_show', { drafts: [{ conversation: thread.id, text }] })
      }
      open={(thread: Thread) => openHost(app, thread.link)}
    />
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
);
