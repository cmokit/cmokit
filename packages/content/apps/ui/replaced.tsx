// An older copy of a card, higher in the chat (ADR-0049): Claude showed a newer copy of the same thing
// since, so this one says so and has no buttons, and nothing on it can be tapped by mistake.
import type { ReactNode } from 'react';

/** What an older copy of a card says. */
const REPLACED = 'Replaced by the newer card below.';

export function Replaced({
  title,
  about,
  badge,
}: {
  title?: string | undefined;
  about?: string | undefined;
  badge?: ReactNode;
}) {
  return (
    <section aria-label="Replaced" className="flex flex-col gap-2 p-3 sm:p-4">
      {title && (
        <header className="flex items-start gap-2">
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <h2 className="m-0 font-display text-lg font-semibold tracking-tight [overflow-wrap:anywhere]">
              {title}
            </h2>
            {about && <p className="m-0 text-xs text-muted">{about}</p>}
          </div>
          {badge}
        </header>
      )}
      <p className="m-0 text-sm text-muted">{REPLACED}</p>
    </section>
  );
}
