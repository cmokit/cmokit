// The brief card (ADR-0049, CNT-34): a piece's brief as a storyboard, for the person to approve or ask
// to change. Approve is the person's tap: only this card calls the tool that records the approval, and it
// approves the brief as the card shows it. Once a brief has been approved, only what changed since waits
// again: Approve all approves it at once, or the person approves one change at a time. Approving a Reel
// CMOKit makes starts its video when everything it needs is in; otherwise Make it sends Claude the
// person's ask for the make card. Change sends Claude the person's words, and Claude saves a new brief,
// which the card shows again.
import { useState } from 'react';
import { Badge } from '../ui/badge.tsx';
import { Button } from '../ui/button.tsx';
import { Label, Textarea } from '../ui/input.tsx';
import { Notice } from '../ui/notice.tsx';
import { SENT_LABEL, SENT_TEXT, useSent } from '../ui/sent.ts';
import { Details, type Outcome } from './body.tsx';
import { BeatView, Caption, ChangesPanel, Flip, Making, StatusGrid, Storyboard, type Acts, type View } from './storyboard.tsx';
import { about, approvable, approval, changeMessage, makeMessage, making, state, waiting, type BriefShown } from './view.ts';

export type { Outcome } from './body.tsx';

export function BriefCard({ shown, approve, ask, open }: {
  shown: BriefShown | null;
  /**
   * Records the person's approval of the brief as shown, or of the changes with these ids since they last
   * approved it, and answers what to tell them if it did not work.
   */
  approve(shown: BriefShown, accept?: string[]): Promise<Outcome | null>;
  /** Sends Claude a message in the person's words, as if they had typed it. */
  ask(text: string): Promise<Outcome | null>;
  /** Opens a link, as a beat's clip, and answers what to tell the person if it did not open. */
  open(url: string): Promise<Outcome | null>;
}) {
  const [busy, setBusy] = useState(false);
  // What came of the last tap, and the spot on the card it came from, so it shows beside that button
  // and not off screen at the top of a long card.
  const [notice, setNotice] = useState<(Outcome & { at: string }) | null>(null);
  const [changing, setChanging] = useState(false);
  const [change, setChange] = useState('');
  const [view, setView] = useState<View>({ kind: 'board' });
  const sent = useSent();

  if (shown === null) return <Skeleton />;
  const { brief } = shown;
  const badge = state(shown);

  const run = async (at: string, act: () => Promise<Outcome | null>, sent?: Outcome) => {
    setBusy(true);
    setNotice(null);
    const outcome = await act();
    setBusy(false);
    const shown = outcome ?? sent;
    setNotice(shown ? { ...shown, at } : null);
    return outcome;
  };
  const told = (at: string) => (outcome: Outcome | null) => setNotice(outcome ? { ...outcome, at } : null);
  const said = (at: string) => notice?.at === at
    ? <Notice tone={notice.tone} onDismiss={() => setNotice(null)}>{notice.text}</Notice>
    : null;

  const make = async () => {
    const failed = await run('actions', () => ask(makeMessage(shown)), { tone: 'info', text: SENT_TEXT });
    if (!failed) sent.mark('make');
  };

  const send = async () => {
    if (!change.trim()) return;
    const failed = await run('actions', () => ask(changeMessage(shown, change)), { tone: 'info', text: 'Sent to Claude. The new brief will come up to approve.' });
    if (!failed) {
      setChange('');
      setChanging(false);
    }
  };

  const acts: Acts = {
    busy,
    accept: (ids, at) => {
      void run(at, () => approve(shown, ids)).then((failed) => { if (!failed && !ids) setView({ kind: 'board' }); });
    },
    said,
    change: (start) => { setChange(start); setChanging(true); },
    go: setView,
    open: (url) => { void open(url).then(told('top')); },
  };
  const left = waiting(shown);
  const shows: View = view.kind === 'flip' && left.length === 0 ? { kind: 'board' } : view;

  return (
    <div className="flex flex-col gap-3 p-3 sm:p-4">
      <header className="flex items-start gap-2">
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <h2 className="m-0 font-display text-lg font-semibold tracking-tight [overflow-wrap:anywhere]">{brief.title}</h2>
          <p className="m-0 text-xs text-muted">{about(shown)}</p>
        </div>
        <Badge variant={badge.variant}>{badge.text}</Badge>
      </header>
      {said('top')}
      {shows.kind === 'flip' && <Flip shown={shown} at={shows.at} acts={acts} />}
      {shows.kind === 'beat' && <BeatView shown={shown} beat={shows.beat} acts={acts} />}
      {shows.kind === 'board' && (
        <>
          <StatusGrid shown={shown} />
          {approvable(shown) && left.length > 0 && <ChangesPanel shown={shown} acts={acts} />}
          {making(shown) && <Making />}
          <Storyboard shown={shown} acts={acts} />
          <Caption shown={shown} />
          <Details shown={shown} open={open} told={told('details')} summary="The test, shots, values to paste and notes" />
          {said('details')}
        </>
      )}
      {approval(shown) && <p className="m-0 text-xs text-muted">{approval(shown)}</p>}
      {said('actions')}
      {changing && (
        <div className="flex flex-col gap-2">
          <Label htmlFor="change">What should change?</Label>
          <Textarea id="change" rows={3} value={change} onChange={(e) => setChange(e.target.value)} placeholder="A slower first beat, and no music" />
          <div className="flex gap-2">
            <Button variant="outline" size="md" disabled={busy} onClick={() => setChanging(false)}>Cancel</Button>
            <Button variant="primary" size="md" className="flex-1" disabled={busy || !change.trim()} onClick={send}>{busy ? 'Sending…' : 'Send to Claude'}</Button>
          </div>
        </div>
      )}
      {!changing && shows.kind === 'board' && approvable(shown) && left.length > 0 && (
        <Button variant="outline" size="md" disabled={busy} onClick={() => setChanging(true)}>Change something else</Button>
      )}
      {!changing && shows.kind === 'board' && approvable(shown) && left.length === 0 && (
        <div className="flex gap-2">
          <Button variant="outline" size="md" disabled={busy} onClick={() => setChanging(true)}>Change</Button>
          <Button variant="primary" size="md" className="flex-1" disabled={busy} onClick={() => run('actions', () => approve(shown))}>
            {busy ? 'Approving…' : 'Approve'}
          </Button>
        </div>
      )}
      {!changing && shows.kind === 'board' && shown.piece.status === 'approved' && making(shown) && (
        <Button variant="outline" size="md" disabled={busy} onClick={() => setChanging(true)}>Change</Button>
      )}
      {!changing && shows.kind === 'board' && shown.piece.status === 'approved' && !making(shown) && (
        <div className="flex gap-2">
          <Button variant="outline" size="md" disabled={busy} onClick={() => setChanging(true)}>Change</Button>
          <Button variant="primary" size="md" className="flex-1" disabled={busy || sent.has('make')} onClick={make}>
            {sent.has('make') ? SENT_LABEL : 'Make it'}
          </Button>
        </div>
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
