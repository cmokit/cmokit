// The brand card (ADR-0023, ADR-0049, CNT-34): a proposed change to the brand context, shown as what it
// takes out and puts in, for the person to approve or ask to change. Approve is the person's tap: only
// this card calls the tool that saves the change as a new version.
import { useState } from 'react';
import { Badge } from '../ui/badge.tsx';
import { Button } from '../ui/button.tsx';
import { Label, Textarea } from '../ui/input.tsx';
import { Notice } from '../ui/notice.tsx';
import { changeMessage, offerChanges, sectionChanges, targetingChanges, type BrandProposed } from './view.ts';

export type Outcome = { tone: 'info' | 'warning' | 'error'; text: string };

const OFFER_CHANGE = { added: 'Added', removed: 'Removed', changed: 'Changed' } as const;

export function BrandCard({ proposed, approve, ask }: {
  proposed: BrandProposed | null;
  /** Saves the proposed change, and answers what to tell the person if it did not work. */
  approve(proposed: BrandProposed): Promise<Outcome | null>;
  /** Sends Claude a message in the person's words, as if they had typed it. */
  ask(text: string): Promise<Outcome | null>;
}) {
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Outcome | null>(null);
  const [changing, setChanging] = useState(false);
  const [change, setChange] = useState('');

  if (proposed === null) return <Skeleton />;
  const { proposal } = proposed;
  const sections = sectionChanges(proposed);
  const offers = offerChanges(proposed);
  const targeting = targetingChanges(proposed);

  const run = async (act: () => Promise<Outcome | null>, sent?: Outcome) => {
    setBusy(true);
    const outcome = await act();
    setBusy(false);
    setNotice(outcome ?? sent ?? null);
    return outcome;
  };

  const send = async () => {
    if (!change.trim()) return;
    const failed = await run(() => ask(changeMessage(change)), { tone: 'info', text: 'Sent to Claude. The new change will come up to approve.' });
    if (!failed) {
      setChange('');
      setChanging(false);
    }
  };

  return (
    <div className="flex flex-col gap-3 p-3 sm:p-4">
      <header className="flex items-start gap-2">
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <h2 className="m-0 font-display text-lg font-semibold tracking-tight">Brand context change</h2>
          <p className="m-0 text-sm">{proposal.reason}</p>
          {proposal.restored_from !== null && <p className="m-0 text-xs text-muted">Restores version {proposal.restored_from} exactly.</p>}
        </div>
        <Badge variant={proposal.saved === null ? 'quiet' : 'accent'}>{proposal.saved === null ? 'To approve' : `Version ${proposal.saved}`}</Badge>
      </header>
      {notice && <Notice tone={notice.tone} onDismiss={() => setNotice(null)}>{notice.text}</Notice>}
      {sections.map(({ section, label, parts }) => (
        <section key={section} aria-label={label} className="flex flex-col gap-1.5 rounded-md border border-line bg-surface px-3 py-2">
          <h3 className="m-0 text-sm font-semibold">{label}</h3>
          <p className="m-0 whitespace-pre-wrap text-sm [overflow-wrap:anywhere]">
            {parts.map((part, i) => part.change === 'same'
              ? <span key={i}>{part.text}</span>
              : part.change === 'added'
                ? <ins key={i} className="rounded-sm bg-accent/15 no-underline">{part.text}</ins>
                : <del key={i} className="text-muted line-through">{part.text}</del>)}
          </p>
        </section>
      ))}
      {offers.length > 0 && (
        <section aria-label="Offers" className="flex flex-col gap-1 rounded-md border border-line bg-surface px-3 py-2">
          <h3 className="m-0 text-sm font-semibold">Offers</h3>
          {offers.map((o) => <p key={o.id} className="m-0 text-sm"><span className="text-muted">{OFFER_CHANGE[o.change]}: </span>{o.name}</p>)}
        </section>
      )}
      {targeting.length > 0 && (
        <section aria-label="Ad targeting" className="flex flex-col gap-1 rounded-md border border-line bg-surface px-3 py-2">
          <h3 className="m-0 text-sm font-semibold">Ad targeting</h3>
          {targeting.map((t) => (
            <div key={t.label} className="text-sm">
              <p className="m-0 font-medium">{t.label}</p>
              <p className="m-0 text-muted line-through">{t.before}</p>
              <p className="m-0">{t.after}</p>
            </div>
          ))}
        </section>
      )}
      {proposal.saved !== null && <p className="m-0 text-xs text-muted">Saved as version {proposal.saved}. Claude writes from it from now on.</p>}
      {proposal.saved === null && changing && (
        <div className="flex flex-col gap-2">
          <Label htmlFor="change">What should change?</Label>
          <Textarea id="change" rows={3} value={change} onChange={(e) => setChange(e.target.value)} placeholder="Keep the old voice line" />
          <div className="flex gap-2">
            <Button variant="outline" size="md" disabled={busy} onClick={() => setChanging(false)}>Cancel</Button>
            <Button variant="primary" size="md" className="flex-1" disabled={busy || !change.trim()} onClick={send}>{busy ? 'Sending…' : 'Send to Claude'}</Button>
          </div>
        </div>
      )}
      {proposal.saved === null && !changing && (
        <div className="flex gap-2">
          <Button variant="outline" size="md" disabled={busy} onClick={() => setChanging(true)}>Change</Button>
          <Button variant="primary" size="md" className="flex-1" disabled={busy} onClick={() => run(() => approve(proposed))}>
            {busy ? 'Saving…' : 'Approve'}
          </Button>
        </div>
      )}
    </div>
  );
}

/** A skeleton in the card's shape while the change loads, as Claude's guidelines prefer to a spinner. */
function Skeleton() {
  return (
    <div className="flex flex-col gap-3 p-3 sm:p-4" aria-busy="true" aria-label="Loading the change">
      <div className="h-5 w-48 rounded bg-sunk" />
      <div className="h-40 rounded-md border border-line" />
    </div>
  );
}
