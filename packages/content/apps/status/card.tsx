// The status card (ADR-0049, CNT-17): a to-do list of the brand's work in flight. Inline it fits its
// content, as Claude's guidelines ask: the count left, the one thing to do next with its steps and its
// button, and the next two things left. "Show more" opens the rest in place, below them, with a count of
// what is done; "Show less" folds it back. A button opens that step's own card in place, reads the
// status again, or opens a page outside Claude. A step that needs Claude's thinking has no button: it
// says what to ask Claude in the chat. Nothing on this card posts, spends or approves: those steps ask
// on their own cards.
import { useState } from 'react';
import { AskInChat } from '../ui/ask-in-chat.tsx';
import { Button } from '../ui/button.tsx';
import { Notice } from '../ui/notice.tsx';
import { counts, next, rest, type StatusAction, type StatusLine, type WorkStatus } from './view.ts';

export type Outcome = { tone: 'info' | 'warning' | 'error'; text: string };

/** How many things left show under the next one before "Show more". */
export const SHOWN = 2;

export function StatusCard({
  status,
  act,
}: {
  status: WorkStatus | null;
  /** Does what a button says: opens its card, reads the status again or opens its page. Answers what to tell the person. */
  act(action: StatusAction): Promise<Outcome | null>;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<Outcome | null>(null);
  const [open, setOpen] = useState(false);

  if (status === null) return <Skeleton />;

  const press = async (key: string, action: StatusAction) => {
    setBusy(key);
    const outcome = await act(action);
    setBusy(null);
    setNotice(outcome);
  };
  const total = counts(status);
  const first = next(status);
  const others = first ? rest(status, first.line) : [];
  const shown = open ? others : others.slice(0, SHOWN);
  const more = others.length - SHOWN;

  return (
    <div className="flex flex-col gap-3 p-3 sm:p-4">
      <header className="flex items-baseline justify-between gap-2">
        <h2 className="m-0 font-display text-lg font-semibold tracking-tight">To do</h2>
        <p className="m-0 text-xs text-muted">{total.left ? `${total.left} left` : 'All done'}</p>
      </header>
      {notice && (
        <Notice tone={notice.tone} onDismiss={() => setNotice(null)}>
          {notice.text}
        </Notice>
      )}
      {first ? <Next line={first.line} busy={busy} press={press} /> : <Empty />}
      {shown.length > 0 && (
        <ul aria-label="Also to do" className="m-0 flex list-none flex-col p-0">
          {shown.map((line, i) => (
            <li key={`${line.what}-${i}`} className="border-b border-line py-2.5 last:border-b-0">
              <Line line={line} id={`${i}`} busy={busy} press={press} />
            </li>
          ))}
        </ul>
      )}
      {open && total.done > 0 && <p className="m-0 text-xs text-muted">{total.done} done</p>}
      {more > 0 && (
        <button
          type="button"
          onClick={() => setOpen(!open)}
          className="cursor-pointer self-start border-0 bg-transparent p-0 py-1 text-sm font-medium text-accent hover:text-accent-strong"
        >
          {open ? 'Show less' : `Show ${more} more`}
        </button>
      )}
    </div>
  );
}

type Press = (key: string, action: StatusAction) => void;

/** What a button reads while it works. */
const working = (action: StatusAction) => (action.refresh ? 'Checking…' : 'Opening…');

/** The thing to do next, set apart: what it is, its piece, its steps, and its button across the card, or what to ask Claude. */
function Next({ line, busy, press }: { line: StatusLine; busy: string | null; press: Press }) {
  return (
    <section aria-label="Next" className="flex flex-col gap-3 rounded-lg bg-sunk p-3.5">
      <div className="flex flex-col gap-0.5">
        <p className="m-0 text-xs font-semibold uppercase tracking-wider text-muted">Next</p>
        <h3 className="m-0 font-display text-xl font-semibold tracking-tight [overflow-wrap:anywhere]">
          {line.what}
        </h3>
        {line.detail && (
          <p className="m-0 text-sm text-muted [overflow-wrap:anywhere]">{line.detail}</p>
        )}
      </div>
      {line.steps && line.steps.length > 1 && <Steps steps={line.steps} />}
      {line.action && (
        <Button
          variant="primary"
          size="md"
          disabled={busy !== null}
          onClick={() => press('next', line.action!)}
        >
          {busy === 'next' ? working(line.action) : line.action.label}
        </Button>
      )}
      {!line.action && line.chat && <AskInChat to={line.chat} />}
    </section>
  );
}

/** A piece's make steps in a row: each done one filled, the one to do now outlined. */
function Steps({ steps }: { steps: { label: string; done: boolean }[] }) {
  const now = steps.findIndex((s) => !s.done);
  return (
    <ol aria-label="Steps" className="m-0 flex list-none gap-1 p-0">
      {steps.map((step, i) => (
        <li
          key={step.label}
          aria-current={i === now ? 'step' : undefined}
          className="flex min-w-0 flex-1 flex-col gap-1.5"
        >
          <div
            className={`h-1.5 rounded-full ${step.done ? 'bg-accent' : 'bg-line'} ${i === now ? 'outline outline-2 outline-offset-2 outline-ink' : ''}`}
          />
          <span className={`truncate text-xs ${i === now ? 'font-semibold' : 'text-muted'}`}>
            {step.label}
            {step.done ? <span className="sr-only">, done</span> : null}
          </span>
        </li>
      ))}
    </ol>
  );
}

function Line({
  line,
  id,
  busy,
  press,
}: {
  line: StatusLine;
  id: string;
  busy: string | null;
  press: Press;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1">
          <p className="m-0 text-sm font-medium [overflow-wrap:anywhere]">{line.what}</p>
          {line.detail && (
            <p className="m-0 text-xs text-muted [overflow-wrap:anywhere]">{line.detail}</p>
          )}
        </div>
        {line.action && (
          <Button
            variant="outline"
            disabled={busy !== null}
            onClick={() => press(id, line.action!)}
          >
            {busy === id ? working(line.action) : line.action.label}
          </Button>
        )}
      </div>
      {!line.action && line.chat && <AskInChat to={line.chat} className="text-xs" />}
    </div>
  );
}

function Empty() {
  return (
    <p className="m-0 rounded-md border border-dashed border-line px-4 py-5 text-center text-sm text-muted">
      Nothing left to do.
    </p>
  );
}

/** A skeleton in the card's shape while the status loads, as Claude's guidelines prefer to a spinner. */
function Skeleton() {
  return (
    <div
      className="flex flex-col gap-3 p-3 sm:p-4"
      aria-busy="true"
      aria-label="Loading what is left to do"
    >
      <div className="h-5 w-24 rounded bg-sunk" />
      <div className="h-40 rounded-lg bg-sunk" />
    </div>
  );
}
