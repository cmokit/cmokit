// The boost card at work (ADR-0049). Approve calls the server's card-only tool, which runs the boost, or the
// change waiting on it, on Meta and answers it as it now stands; the model never calls it (PAID-05).
import { type App } from '@modelcontextprotocol/ext-apps';
import { useEffect, useState } from 'react';
import { withBrand } from '../ui/brand.ts';
import { callTool } from '../ui/call.ts';
import { textOf } from '../ui/host.ts';
import { BoostCard, type Outcome } from './card.tsx';
import { shownOf, type Boost, type Shown } from './view.ts';

/** The boost card at work, in its own frame or opened in another card's. */
export function BoostLive({
  app,
  initial,
}: {
  app: App | null | undefined;
  initial: Shown | null;
}) {
  const [shown, setShown] = useState<Shown | null>(initial);
  useEffect(() => {
    if (initial) setShown(initial);
  }, [initial]);

  const approve = async (boost: Boost): Promise<Outcome> => {
    if (!app)
      return {
        tone: 'error',
        text: 'The card is not connected to Claude yet. Try again in a moment.',
      };
    try {
      const result = await callTool(
        app,
        withBrand({ name: 'boost_approve', arguments: { id: boost.id } }),
      );
      const fresh = shownOf(result.structuredContent);
      if (fresh) setShown(fresh);
      if (result.isError) return { tone: 'error', text: textOf(result) };
      const now =
        fresh && 'boost' in fresh
          ? fresh.boost
          : fresh && 'test' in fresh
            ? fresh.test.boosts[0]
            : undefined;
      if (boost.change)
        return {
          tone: 'info',
          text: `Changed. The boost is ${now?.status ?? 'running'} on Meta with the new terms.`,
        };
      return now?.status === 'running'
        ? {
            tone: 'info',
            text: now.test
              ? 'Approved. The test is running on Meta, which reviews each ad before it delivers.'
              : 'Approved. The boost is running on Meta, which reviews the ad before it delivers.',
          }
        : { tone: 'error', text: now?.failure ?? 'The boost did not start.' };
    } catch (failed) {
      return { tone: 'error', text: `Could not reach CMOKit: ${(failed as Error).message}` };
    }
  };

  return <BoostCard shown={shown} approve={approve} />;
}
