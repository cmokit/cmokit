// The waitlist card's connection to Claude, through the MCP Apps SDK (ADR-0049). The host hands the card
// the waitlist tool's result; the card's changes call the server's own tools, which answer the waitlist
// again. Light or dark, colors and the body font follow the host's own style variables. The card shows the full list when Claude has it full
// screen, and asks for full screen from the "Open full list" click. A host that offers no full screen,
// or refuses, gets the full list in place instead.
import { type App, type McpUiHostContext } from '@modelcontextprotocol/ext-apps';
import { useApp, useHostStyles } from '@modelcontextprotocol/ext-apps/react';
import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '../theme.css';
import { replaced } from '../ui/fresh.ts';
import { Replaced } from '../ui/replaced.tsx';
import { keepBrand, withBrand } from '../ui/brand.ts';
import { shownNow, unread } from '../ui/host.ts';
import { callTool, keepTap } from '../ui/call.ts';
import { WaitlistCard, type Change, type Outcome } from './card.tsx';
import type { Person } from './list.ts';

type Result = {
  structuredContent?: { people?: Person[] };
  content?: { type: string; text?: string }[];
  isError?: boolean;
};

const peopleOf = (result: Result): Person[] | undefined => result.structuredContent?.people;
const textOf = (result: Result): string =>
  result.content?.find((c) => c.type === 'text')?.text ?? 'That did not work.';

function Root() {
  const [unreadable, setUnreadable] = useState<string | null>(null);
  const [gone, setGone] = useState(false);
  const [people, setPeople] = useState<Person[] | null>(null);
  const [context, setContext] = useState<McpUiHostContext | undefined>();
  const [inPlace, setInPlace] = useState(false);
  const { app, error } = useApp({
    appInfo: { name: 'cmokit-waitlist', version: '0.2.0' },
    capabilities: { availableDisplayModes: ['inline', 'fullscreen'] },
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
          const listed = peopleOf(result as Result);
          if (listed) setPeople(listed);
        });
      };
      created.addEventListener('hostcontextchanged', () => setContext(created.getHostContext()));
    },
  });
  // The host's theme, style variables and font (Claude's Anthropic Sans), kept current.
  useHostStyles(app, app?.getHostContext());
  useEffect(() => setContext(app?.getHostContext()), [app]);

  const fullscreen = context?.displayMode === 'fullscreen';
  // Claude grants full screen only from a recent click, so this runs straight from the button.
  const expand = async () => {
    if (app && context?.availableDisplayModes?.includes('fullscreen')) {
      const { mode } = await app.requestDisplayMode({ mode: 'fullscreen' });
      if (mode === 'fullscreen') return;
    }
    setInPlace(true);
  };
  const inset = fullscreen ? context?.safeAreaInsets : undefined;

  if (error)
    return <p className="p-4 text-problem">The card could not reach Claude: {error.message}</p>;
  if (unreadable) return <p className="p-4 text-problem">{unreadable}</p>;
  if (gone) return <Replaced />;

  const change = async (c: Change): Promise<Outcome> => {
    if (!app)
      return {
        tone: 'error',
        text: 'The card is not connected to Claude yet. Try again in a moment.',
      };
    const name = c.restore ? 'restored' : c.tool === 'waitlist_activate' ? 'activated' : 'declined';
    try {
      const result = (await callTool(
        app,
        withBrand({
          name: c.tool,
          arguments: c.restore ? { email: c.email, restore: true } : { email: c.email },
        }),
      )) as Result;
      if (result.isError) return { tone: 'error', text: textOf(result) };
      const listed = peopleOf(result);
      if (listed) setPeople(listed);
      if (name === 'activated')
        return {
          tone: 'info',
          text: `Activated ${c.email}. CMOKit sends no email yet, so tell them yourself.`,
        };
      if (name === 'declined')
        return {
          tone: 'warning',
          text: `Declined ${c.email}. Nothing was sent. Find them under Declined to restore them.`,
        };
      return { tone: 'info', text: `Restored ${c.email} to the waiting list.` };
    } catch (failed) {
      return { tone: 'error', text: `Could not reach CMOKit: ${(failed as Error).message}` };
    }
  };

  return (
    <div
      style={
        inset && {
          paddingTop: inset.top,
          paddingRight: inset.right,
          paddingBottom: inset.bottom,
          paddingLeft: inset.left,
        }
      }
    >
      <WaitlistCard
        people={people}
        change={change}
        view={fullscreen || inPlace ? 'full' : 'summary'}
        expand={expand}
      />
    </div>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
);
