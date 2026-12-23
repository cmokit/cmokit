// A card that turns into another in its own frame: the brief card into the make card once the brief is
// approved, and the make card back into the brief card while the brief waits for approval again. Each
// asks for the other through this context, not by importing it, so neither card's module imports the
// other's (ADR-0049); ui/cards.tsx is the one module that knows both.
import { type App } from '@modelcontextprotocol/ext-apps';
import { createContext, useContext, type ReactNode } from 'react';
import { type BriefShown } from '../brief/view.ts';
import { type Making } from '../make/view.ts';

/** The cards one card can open in its place, each at work in this frame. */
export interface Opened {
  brief: (app: App | null | undefined, shown: BriefShown) => ReactNode;
  make: (app: App | null | undefined, making: Making) => ReactNode;
}

export const OpenedContext = createContext<Opened | null>(null);

/** The cards this card can open in its place. Every frame that shows a card is inside <Cards>. */
export function useOpened(): Opened {
  const opened = useContext(OpenedContext);
  if (!opened) throw new Error('A card can open another only inside <Cards>.');
  return opened;
}
