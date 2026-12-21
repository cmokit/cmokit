// The make card while the brief waits for approval again (ADR-0049, CNT-17): a change to an approved brief
// pauses making and posting it. The card is never blank: it says why it stopped, lists the steps still to
// come, and opens the brief, the one thing that unblocks it.
import { useState } from 'react';
import { Badge } from '../ui/badge.tsx';
import { Button } from '../ui/button.tsx';
import { Notice } from '../ui/notice.tsx';
import { about, pausedSteps, type Making } from './view.ts';
import type { Outcome } from './card.tsx';

export function Paused({
  making,
  openBrief,
}: {
  making: Making;
  /** Opens the brief in this card, and answers what to tell the person if it did not open. */
  openBrief: () => Promise<Outcome | null>;
}) {
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<Outcome | null>(null);
  return (
    <div className="flex flex-col gap-3 p-3 sm:p-4">
      <header className="flex items-start gap-2">
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <h2 className="m-0 font-display text-lg font-semibold tracking-tight [overflow-wrap:anywhere]">
            {making.piece.title}
          </h2>
          <p className="m-0 text-xs text-muted">{about(making)}</p>
        </div>
        <Badge variant="quiet">Paused</Badge>
      </header>
      <ol aria-label="Steps" className="m-0 flex list-none flex-col gap-1.5 p-0 text-sm">
        {pausedSteps(making).map((s) => (
          <li key={s.title} className="flex items-center gap-2">
            <span
              aria-label={s.paused ? 'Paused' : s.done ? 'Done' : 'To do'}
              className={`flex h-[18px] w-[18px] flex-none items-center justify-center rounded-full text-[11px] ${
                s.paused
                  ? 'border-[1.5px] border-dashed border-muted'
                  : s.done
                    ? 'bg-accent text-on-accent'
                    : 'border-[1.5px] border-muted'
              }`}
            >
              {s.done && !s.paused ? '✓' : ''}
            </span>
            {s.title}
          </li>
        ))}
      </ol>
      <p className="m-0 text-[13px] text-muted">
        Paused: the brief changed. Approve the changes to continue. Your clips and voiceover are
        kept.
      </p>
      {said && (
        <Notice tone={said.tone} onDismiss={() => setSaid(null)}>
          {said.text}
        </Notice>
      )}
      <Button
        variant="primary"
        size="md"
        disabled={busy}
        onClick={() => {
          setBusy(true);
          setSaid(null);
          void (async () => {
            const outcome = await openBrief();
            setBusy(false);
            setSaid(outcome);
          })();
        }}
      >
        Open the brief
      </Button>
    </div>
  );
}
