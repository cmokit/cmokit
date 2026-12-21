// The brief card (ADR-0049, CNT-34): one step, approving a piece's brief. In the chat it stays short: what
// changed and what stays approved, what Approve saves, and two buttons, Open and Approve. Open shows the
// whole storyboard full screen, each beat with what it says and what is on screen, the changed beats open
// and the rest folded, where each change can be approved on its own. Approve is the person's tap: only
// this card calls the tool that records the approval, and it approves the brief as the card shows it.
// Once the brief is approved, the card turns to the next step and says what follows: recording the
// voiceover when a spoken line changed, else the video. Change edits the brief's words in place
// (edit.tsx); an edit that would reopen an approved brief first says what waits again and what stays.
// A change that needs Claude's thinking, the card says to ask Claude in the chat, and the card shows the
// new brief when Claude saves it: some hosts refuse a card's message, and a button that may do nothing
// is worse than none.
import { useState, type ReactNode } from 'react';
import { Badge } from '../ui/badge.tsx';
import { Button } from '../ui/button.tsx';
import { Notice } from '../ui/notice.tsx';
import { Details, type Outcome } from './body.tsx';
import { CutSection } from './cut.tsx';
import { EditForm } from './edit.tsx';
import { Caption, Storyboard, type Acts } from './storyboard.tsx';
import {
  approveLabel,
  approveLine,
  reopening,
  summaryOf,
  toApprove,
  type Next,
} from './summary.ts';
import {
  about,
  approvable,
  approval,
  editable,
  state,
  waiting,
  type BriefShown,
  type editOf,
} from './view.ts';

export type { Outcome } from './body.tsx';

/** What the approved card shows: each step and whether it is done, and what comes next. */
export interface After {
  steps: { title: string; done: boolean }[];
  next: Next;
}

type EditChange = NonNullable<ReturnType<typeof editOf>>;

export function BriefCard({
  shown,
  approve,
  edit,
  open,
  full,
  expand,
  close,
  after,
  onNext,
}: {
  shown: BriefShown | null;
  /**
   * Records the person's approval of the brief as shown, or of the changes with these ids since they last
   * approved it, and answers what to tell them if it did not work.
   */
  approve: (shown: BriefShown, accept?: string[]) => Promise<Outcome | null>;
  /**
   * Saves the person's own edit of the brief's words, which then wait for their Approve as changes, and
   * answers what to tell them if it was not saved.
   */
  edit: (shown: BriefShown, change: EditChange) => Promise<Outcome | null>;
  /** Opens a link, as a beat's clip, and answers what to tell the person if it did not open. */
  open: (url: string) => Promise<Outcome | null>;
  /** Whether the card shows the whole storyboard: full screen, or in place where the host has none. */
  full: boolean;
  expand: () => void;
  close: () => void;
  /** Once the brief is approved: the steps and what comes next, or null while they load. */
  after: After | null;
  /** Takes the next step once approved, and answers what to tell the person if it did not work. */
  onNext: (next: Next) => Promise<Outcome | null>;
}) {
  const [busy, setBusy] = useState(false);
  // What came of the last tap, and the spot on the card it came from, so it shows beside that button.
  const [notice, setNotice] = useState<(Outcome & { at: string }) | null>(null);
  const [editing, setEditing] = useState(false);
  // An edit that would reopen the approved brief, held while the card says what that means.
  const [held, setHeld] = useState<EditChange | null>(null);
  const [unfolded, setUnfolded] = useState<number[]>([]);

  if (shown === null) return <Skeleton />;
  const left = waiting(shown);
  const pending = approvable(shown);
  const done = !pending && (shown.piece.status === 'approved' || shown.piece.status === 'posted');
  const count = toApprove(shown);
  const badge = editing
    ? { text: 'Editing', variant: 'quiet' as const }
    : count
      ? { text: count, variant: 'quiet' as const }
      : state(shown);

  const run = async (at: string, act: () => Promise<Outcome | null>) => {
    setBusy(true);
    setNotice(null);
    const outcome = await act();
    setBusy(false);
    setNotice(outcome ? { ...outcome, at } : null);
    return outcome;
  };
  const told = (outcome: Outcome | null) => setNotice(outcome ? { ...outcome, at: 'top' } : null);
  const said = (at: string) =>
    notice?.at === at ? (
      <Notice tone={notice.tone} onDismiss={() => setNotice(null)}>
        {notice.text}
      </Notice>
    ) : null;
  const acts: Acts = {
    busy,
    accept: (ids, at) => void run(at, () => approve(shown, ids)),
    said,
    open: (url) => void open(url).then(told),
  };
  const saveEdit = (change: EditChange) =>
    void run('edit', () => edit(shown, change)).then((failed) => {
      if (!failed) {
        setHeld(null);
        setEditing(false);
      }
    });

  const header = (
    <header className="flex items-start gap-2">
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <h2 className="m-0 font-display text-lg font-semibold tracking-tight [overflow-wrap:anywhere]">
          {shown.brief.title}
        </h2>
        <p className="m-0 text-xs text-muted">{about(shown)}</p>
      </div>
      <Badge variant={badge.variant}>{badge.text}</Badge>
    </header>
  );
  const line = approveLine(shown);
  const approveButton = pending && (
    <Button
      variant="primary"
      size="md"
      className="flex-1"
      disabled={busy}
      onClick={() => acts.accept(undefined, 'approve')}
    >
      {busy ? 'Approving…' : approveLabel(shown)}
    </Button>
  );

  // Editing, and the warning before an edit reopens an approved brief.
  if (editing) {
    const warning = held ? reopening(shown, held) : null;
    return (
      <Frame>
        {header}
        {warning && held ? (
          <section
            aria-label="Before you save"
            className="flex flex-col gap-2 rounded-md border border-accent p-3 text-sm"
          >
            <p className="m-0 font-semibold">This sends the brief back for approval.</p>
            <p className="m-0 text-muted">
              {warning.waits}
              {warning.redo && <> {warning.redo}</>}
            </p>
            {said('edit')}
            <div className="flex gap-2">
              <Button variant="outline" size="md" className="flex-1" onClick={() => setHeld(null)}>
                Keep editing
              </Button>
              <Button
                variant="primary"
                size="md"
                className="flex-1"
                disabled={busy}
                onClick={() => saveEdit(held)}
              >
                {busy ? 'Saving…' : 'Save the change'}
              </Button>
            </div>
          </section>
        ) : (
          <EditForm
            shown={shown}
            busy={busy}
            said={said('edit')}
            cancel={() => {
              setNotice(null);
              setEditing(false);
            }}
            save={(change) => (reopening(shown, change) ? setHeld(change) : saveEdit(change))}
          />
        )}
      </Frame>
    );
  }

  // Approved: the card turns to the next step and says what follows.
  if (done && !full) {
    return (
      <Frame>
        {header}
        {after ? (
          <>
            <ol aria-label="Steps" className="m-0 flex list-none flex-col gap-1.5 p-0 text-sm">
              {after.steps.map((s) => (
                <li key={s.title} className="flex items-center gap-2">
                  <Dot done={s.done} />
                  {s.title}
                </li>
              ))}
            </ol>
            <p className="m-0 text-[13px] text-muted">{after.next.note}</p>
            {said('next')}
            <div className="flex gap-2">
              <Button variant="outline" size="md" className="flex-1" onClick={expand}>
                Open
              </Button>
              <Button
                variant="primary"
                size="md"
                className="flex-1"
                disabled={busy}
                onClick={() => void run('next', () => onNext(after.next))}
              >
                {after.next.label}
              </Button>
            </div>
          </>
        ) : (
          <div
            aria-busy="true"
            aria-label="Loading the steps"
            className="h-24 rounded-md bg-sunk"
          />
        )}
        {approval(shown) && <p className="m-0 text-xs text-muted">{approval(shown)}</p>}
      </Frame>
    );
  }

  // In the chat: what changed, what Approve saves, and Open and Approve.
  if (!full) {
    const summary = summaryOf(shown);
    const example = left.find((c) => c.beat !== null)?.beat ?? shown.beats[0]?.beat ?? 1;
    return (
      <Frame>
        {header}
        {said('top')}
        <p className="m-0 rounded-md bg-sunk px-3 py-2.5 text-sm">
          {summary ? (
            <>
              <strong className="font-semibold">{summary.lead}</strong>
              {summary.rest && <> {summary.rest}</>}
            </>
          ) : (
            'Open it to read each beat before you approve.'
          )}
        </p>
        {line && <p className="m-0 text-[13px] text-muted">{line}</p>}
        {pending && (
          <p className="m-0 text-[13px] text-muted">
            Still revising? Tell me what to change in the chat, like "make beat {example} shorter".
            The card updates and waits for your Approve.
          </p>
        )}
        {said('approve')}
        <div className="flex gap-2">
          <Button variant="outline" size="md" className="flex-1" onClick={expand}>
            Open
          </Button>
          {approveButton}
        </div>
      </Frame>
    );
  }

  // Full screen: the whole storyboard, with Approve at the foot.
  return (
    <div className="flex min-h-full flex-col">
      <div className="flex items-center gap-2 border-b border-line px-3 py-2 sm:px-4">
        <h2 className="m-0 flex-1 font-display text-base font-semibold [overflow-wrap:anywhere]">
          {shown.brief.title}
        </h2>
        <Button variant="outline" size="icon" aria-label="Close" onClick={close}>
          ×
        </Button>
      </div>
      <div className="flex flex-1 flex-col gap-3 p-3 sm:p-4">
        {said('top')}
        {left.length > 0 && (
          <p className="m-0 rounded-md bg-sunk px-3 py-2.5 text-sm">
            <strong className="font-semibold">
              {left.length} {left.length === 1 ? 'change' : 'changes'}.
            </strong>{' '}
            The rest stays as you approved it.
          </p>
        )}
        <Storyboard
          shown={shown}
          acts={acts}
          unfolded={unfolded}
          unfold={(first) => setUnfolded((u) => [...u, first])}
        />
        {left.length > 0 && (
          <p className="m-0 text-[13px] text-muted">
            Tap an unchanged beat to read it. The caption and the cover follow below.
          </p>
        )}
        <Caption shown={shown} />
        <CutSection shown={shown} />
        <Details shown={shown} open={open} told={told} />
        {editable(shown) && (
          <Button
            variant="outline"
            size="md"
            onClick={() => {
              setNotice(null);
              setEditing(true);
            }}
          >
            Change
          </Button>
        )}
      </div>
      {pending && (
        <div className="sticky bottom-0 flex flex-col gap-2 border-t border-line bg-surface p-3 sm:p-4">
          {line && <p className="m-0 text-[13px] text-muted">{line}</p>}
          <p className="m-0 text-[13px] text-muted">
            Still revising? Close this and tell me in the chat. Changes show here before you
            approve.
          </p>
          {said('approve')}
          {approveButton}
        </div>
      )}
    </div>
  );
}

function Frame({ children }: { children: ReactNode }) {
  return <div className="flex flex-col gap-3 p-3 sm:p-4">{children}</div>;
}

/** A step's mark: a filled tick when done, a ring while it waits. */
function Dot({ done }: { done: boolean }) {
  return done ? (
    <span
      aria-label="Done"
      className="flex h-[18px] w-[18px] flex-none items-center justify-center rounded-full bg-accent text-[11px] text-on-accent"
    >
      ✓
    </span>
  ) : (
    <span
      aria-label="To do"
      className="h-[18px] w-[18px] flex-none rounded-full border-[1.5px] border-muted"
    />
  );
}

/** A skeleton in the card's shape while the brief loads, as Claude's guidelines prefer to a spinner. */
function Skeleton() {
  return (
    <div className="flex flex-col gap-3 p-3 sm:p-4" aria-busy="true" aria-label="Loading the brief">
      <div className="h-5 w-40 rounded bg-sunk" />
      <div className="h-48 rounded-md border border-line" />
    </div>
  );
}
