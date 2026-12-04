// The status card (ADR-0049, CNT-17): what is done and what is left on the brand's work in flight, in
// two views. Inline it fits its content with two buttons, as Claude's guidelines ask: the counts, the one
// thing to do next and its button, and "See everything". Full screen, every section with each thing done
// and each thing left, each left with its button. A button either sends Claude a message in the
// person's words, which brings up that step's own card, or opens a page outside Claude. Nothing on this
// card posts, spends or approves: those steps ask on their own cards.
import { useState } from 'react';
import { Badge } from '../ui/badge.tsx';
import { Button } from '../ui/button.tsx';
import { Notice } from '../ui/notice.tsx';
import { counts, next, type StatusAction, type StatusLine, type StatusSection, type WorkStatus } from './view.ts';

export type View = 'summary' | 'full';
export type Outcome = { tone: 'info' | 'warning' | 'error'; text: string };

export function StatusCard({ status, act, view, expand }: {
  status: WorkStatus | null;
  /** Does what a button says: sends its message to Claude or opens its page. Answers what to tell the person. */
  act(action: StatusAction): Promise<Outcome | null>;
  view: View;
  /** Opens everything. Called straight from the button's click, as Claude asks for full screen. */
  expand(): void;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<Outcome | null>(null);

  if (status === null) return <Skeleton />;

  const press = async (key: string, action: StatusAction) => {
    setBusy(key);
    setNotice(await act(action));
    setBusy(null);
  };
  const total = counts(status);
  const header = (
    <header className="flex flex-col gap-0.5">
      <h2 className="m-0 font-display text-lg font-semibold tracking-tight">Done and left</h2>
      <p className="m-0 text-xs text-muted">{total.done} done · {total.left} left</p>
    </header>
  );
  const banner = notice && <Notice tone={notice.tone} onDismiss={() => setNotice(null)}>{notice.text}</Notice>;

  if (view === 'full') {
    return (
      <div className="flex flex-col gap-4 p-3 sm:p-4">
        {header}
        {banner}
        {status.sections.length === 0 && <Empty />}
        {status.sections.map((section, s) => <Section key={section.title} section={section} id={`${s}`} busy={busy} press={press} />)}
      </div>
    );
  }

  const first = next(status);
  return (
    <div className="flex flex-col gap-3 p-3 sm:p-4">
      {header}
      {banner}
      {first ? (
        <section aria-label="Next" className="flex flex-col gap-2 rounded-md border border-line bg-surface px-3 py-3">
          <p className="m-0 text-xs text-muted">Next · {first.section.title}</p>
          <Line line={first.line} id="next" busy={busy} press={press} primary />
        </section>
      ) : <Empty />}
      {status.sections.length > 0 && <Button variant="outline" size="md" onClick={expand}>See everything</Button>}
    </div>
  );
}

type Press = (key: string, action: StatusAction) => void;

function Section({ section, id, busy, press }: { section: StatusSection; id: string; busy: string | null; press: Press }) {
  return (
    <section aria-label={section.title} className="flex flex-col gap-2">
      <div className="flex flex-col gap-0.5">
        <h3 className="m-0 text-base font-semibold">{section.title}</h3>
        {section.about && <p className="m-0 text-xs text-muted">{section.about}</p>}
      </div>
      {section.left.length > 0 && (
        <ul aria-label="Left" className="m-0 flex list-none flex-col gap-2 p-0">
          {section.left.map((line, i) => (
            <li key={`${line.what}-${i}`} className="rounded-md border border-line bg-surface px-3 py-2.5">
              <Line line={line} id={`${id}-${i}`} busy={busy} press={press} />
            </li>
          ))}
        </ul>
      )}
      {section.done.length > 0 && (
        <ul aria-label="Done" className="m-0 flex list-none flex-col gap-1 p-0">
          {section.done.map((line, i) => (
            <li key={`${line.what}-${i}`} className="flex items-start gap-2 text-sm text-muted">
              <Badge>Done</Badge>
              <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{line.what}{line.detail ? ` · ${line.detail}` : ''}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Line({ line, id, busy, press, primary }: { line: StatusLine; id: string; busy: string | null; press: Press; primary?: boolean }) {
  return (
    <div className="flex items-center gap-2">
      <div className="min-w-0 flex-1">
        <p className="m-0 text-sm font-medium [overflow-wrap:anywhere]">{line.what}</p>
        {line.detail && <p className="m-0 text-xs text-muted [overflow-wrap:anywhere]">{line.detail}</p>}
      </div>
      {line.action && (
        <Button variant={primary ? 'primary' : 'outline'} disabled={busy !== null} onClick={() => press(id, line.action!)}>
          {busy === id ? 'Sending…' : line.action.label}
        </Button>
      )}
    </div>
  );
}

function Empty() {
  return <p className="m-0 rounded-md border border-dashed border-line px-4 py-5 text-center text-sm text-muted">Nothing in flight.</p>;
}

/** A skeleton in the card's shape while the status loads, as Claude's guidelines prefer to a spinner. */
function Skeleton() {
  return (
    <div className="flex flex-col gap-3 p-3 sm:p-4" aria-busy="true" aria-label="Loading what is done and left">
      <div className="h-5 w-32 rounded bg-sunk" />
      <div className="h-24 rounded-md border border-line" />
    </div>
  );
}
