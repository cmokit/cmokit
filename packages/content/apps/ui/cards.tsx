// The cards that open one another in their own frame (ui/opened.tsx), for every frame that shows one.
import { type ReactNode } from 'react';
import { BriefLive } from '../brief/live.tsx';
import { MakeLive } from '../make/live.tsx';
import { OpenedContext, type Opened } from './opened.tsx';

const opened: Opened = {
  brief: (app, shown) => <BriefLive app={app} initial={shown} />,
  make: (app, making) => <MakeLive app={app} initial={making} />,
};

export function Cards({ children }: { children: ReactNode }) {
  return <OpenedContext.Provider value={opened}>{children}</OpenedContext.Provider>;
}
