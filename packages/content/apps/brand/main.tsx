// The brand card's connection to Claude, through the MCP Apps SDK (ADR-0049, CNT-34). The host hands the
// card brand_change's result. Approve calls the server's card-only tool, which saves the change as a new
// version of the brand context, and answers the change as saved; the model never calls it. A different
// change is asked of Claude in the chat, as the card says.
import { type App } from '@modelcontextprotocol/ext-apps';
import { useApp, useHostStyles } from '@modelcontextprotocol/ext-apps/react';
import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '../theme.css';
import { replaced } from '../ui/fresh.ts';
import { Replaced } from '../ui/replaced.tsx';
import { keepBrand, withBrand } from '../ui/brand.ts';
import { shownNow, unread } from '../ui/host.ts';
import { callTool, keepTap, type Result } from '../ui/call.ts';
import { BrandCard, type Outcome } from './card.tsx';
import { proposedOf, type BrandProposed } from './view.ts';

const textOf = (result: Result): string =>
  result.content?.find((c) => c.type === 'text')?.text ?? 'That did not work.';
const NOT_YET: Outcome = {
  tone: 'error',
  text: 'The card is not connected to Claude yet. Try again in a moment.',
};

function Root() {
  const [unreadable, setUnreadable] = useState<string | null>(null);
  const [gone, setGone] = useState(false);
  const [proposed, setProposed] = useState<BrandProposed | null>(null);
  const { app, error } = useApp({
    appInfo: { name: 'cmokit-brand', version: '0.1.0' },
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
          const read = proposedOf(result.structuredContent);
          if (read) setProposed(read);
        });
      };
    },
  });
  useHostStyles(app, app?.getHostContext());

  if (error)
    return <p className="p-4 text-problem">The card could not reach Claude: {error.message}</p>;
  if (unreadable) return <p className="p-4 text-problem">{unreadable}</p>;
  if (gone) return <Replaced />;

  const approve = async (change: BrandProposed): Promise<Outcome | null> => {
    if (!app) return NOT_YET;
    try {
      const result = await callTool(
        app,
        withBrand({ name: 'brand_approve', arguments: { id: change.proposal.id } }),
      );
      if (result.isError) return { tone: 'error', text: textOf(result) };
      const fresh = proposedOf(result.structuredContent);
      if (fresh) setProposed(fresh);
      return null;
    } catch (failed) {
      return { tone: 'error', text: `Could not reach CMOKit: ${(failed as Error).message}` };
    }
  };

  return <BrandCard proposed={proposed} approve={approve} />;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
);
