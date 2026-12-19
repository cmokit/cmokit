// The brief card (ADR-0049, CNT-34): a piece's brief as a storyboard, for the person to approve or ask
// to change. Approve is the person's tap: only this card calls the tool that records the approval, and it
// approves the brief as the card shows it. Once a brief has been approved, only what changed since waits
// again: Approve all approves it at once, or the person approves one change at a time. Once it is
// approved, the card turns into the make card, which starts with the video being made where CMOKit makes it.
// Change edits the brief's words in place (edit.tsx), saved as changes that wait for Approve. A change
// that needs Claude's thinking, the card says to ask Claude in the chat, and Claude saves a new brief,
// which the card shows again: some hosts refuse a card's message, and a button that may do nothing is
// worse than none.
import { useState } from 'react';
import { AskInChat } from '../ui/ask-in-chat.tsx';
import { Badge } from '../ui/badge.tsx';
import { Button } from '../ui/button.tsx';
import { Notice } from '../ui/notice.tsx';
import { Details, type Outcome } from './body.tsx';
import { CutSection } from './cut.tsx';
import { EditForm } from './edit.tsx';
import {
  BeatView,
  Caption,
  ChangesPanel,
  Flip,
  StatusGrid,
  Storyboard,
  type Acts,
  type View,
} from './storyboard.tsx';
import {
  about,
  approvable,
  approval,
  changeChat,
  editable,
  state,
  waiting,
  type BriefShown,
  type editOf,
} from './view.ts';

export type { Outcome } from './body.tsx';

export function BriefCard({
  shown,
  approve,
  edit,
  open,
}: {
  shown: BriefShown | null;
  /**
   * Records the person's approval of the brief as shown, or of the changes with these ids since they last
   * approved it, and answers what to tell them if it did not work.
   */
  approve(shown: BriefShown, accept?: string[]): Promise<Outcome | null>;
  /**
   * Saves the person's own edit of the brief's words, which then wait for their Approve as changes, and
   * answers what to tell them if it was not saved.
   */
  edit(shown: BriefShown, change: NonNullable<ReturnType<typeof editOf>>): Promise<Outcome | null>;
  /** Opens a link, as a beat's clip, and answers what to tell the person if it did not open. */
  open(url: string): Promise<Outcome | null>;
}) {
  const [busy, setBusy] = useState(false);
  // What came of the last tap, and the spot on the card it came from, so it shows beside that button
  // and not off screen at the top of a long card.
  const [notice, setNotice] = useState<(Outcome & { at: string }) | null>(null);
  const [view, setView] = useState<View>({ kind: 'board' });
  const [editing, setEditing] = useState(false);

  if (shown === null) return <Skeleton />;
  const { brief } = shown;
  const badge = editing ? { text: 'Editing', variant: 'quiet' as const } : state(shown);

  const run = async (at: string, act: () => Promise<Outcome | null>) => {
    setBusy(true);
    setNotice(null);
    const outcome = await act();
    setBusy(false);
    setNotice(outcome ? { ...outcome, at } : null);
    return outcome;
  };
  const told = (at: string) => (outcome: Outcome | null) =>
    setNotice(outcome ? { ...outcome, at } : null);
  const said = (at: string) =>
    notice?.at === at ? (
      <Notice tone={notice.tone} onDismiss={() => setNotice(null)}>
        {notice.text}
      </Notice>
    ) : null;

  const acts: Acts = {
    busy,
    accept: (ids, at) => {
      void run(at, () => approve(shown, ids)).then((failed) => {
        if (!failed && !ids) setView({ kind: 'board' });
      });
    },
    said,
    go: setView,
    open: (url) => {
      void open(url).then(told('top'));
    },
  };
  const left = waiting(shown);
  const shows: View = view.kind === 'flip' && left.length === 0 ? { kind: 'board' } : view;

  return (
    <div className="flex flex-col gap-3 p-3 sm:p-4">
      <header className="flex items-start gap-2">
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <h2 className="m-0 font-display text-lg font-semibold tracking-tight [overflow-wrap:anywhere]">
            {brief.title}
          </h2>
          <p className="m-0 text-xs text-muted">{about(shown)}</p>
        </div>
        <Badge variant={badge.variant}>{badge.text}</Badge>
      </header>
      {said('top')}
      {editing && (
        <EditForm
          shown={shown}
          busy={busy}
          said={said('edit')}
          cancel={() => {
            setNotice(null);
            setEditing(false);
          }}
          save={(change) => {
            void run('edit', () => edit(shown, change)).then((failed) => {
              if (!failed) {
                setEditing(false);
                setView({ kind: 'board' });
              }
            });
          }}
        />
      )}
      {!editing && shows.kind === 'flip' && <Flip shown={shown} at={shows.at} acts={acts} />}
      {!editing && shows.kind === 'beat' && (
        <BeatView shown={shown} beat={shows.beat} acts={acts} />
      )}
      {!editing && shows.kind === 'board' && (
        <>
          <StatusGrid shown={shown} />
          {approvable(shown) && left.length > 0 && <ChangesPanel shown={shown} acts={acts} />}
          <Storyboard shown={shown} acts={acts} />
          <Caption shown={shown} />
          <CutSection shown={shown} />
          <Details
            shown={shown}
            open={open}
            told={told('details')}
            summary="The test, shots, values to paste and notes"
          />
          {said('details')}
        </>
      )}
      {!editing && approval(shown) && <p className="m-0 text-xs text-muted">{approval(shown)}</p>}
      {said('actions')}
      {!editing && shows.kind === 'board' && approvable(shown) && left.length === 0 && (
        <Button
          variant="primary"
          size="md"
          disabled={busy}
          onClick={() => run('actions', () => approve(shown))}
        >
          {busy ? 'Approving…' : 'Approve'}
        </Button>
      )}
      {!editing && shows.kind === 'board' && editable(shown) && (
        <Button
          variant="outline"
          size="md"
          disabled={busy}
          onClick={() => {
            setNotice(null);
            setEditing(true);
          }}
        >
          Change
        </Button>
      )}
      {(approvable(shown) || shown.piece.status === 'approved') && (
        <AskInChat to={changeChat(shown)} />
      )}
    </div>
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
