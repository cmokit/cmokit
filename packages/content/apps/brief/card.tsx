// The brief card (ADR-0049, CNT-34): a piece's brief as fields, for the person to approve or ask to
// change. Approve is the person's tap: only this card calls the tool that records the approval, and it
// approves the brief as the card shows it. Change sends Claude the person's words, and Claude saves a
// new brief, which the card shows again to approve. Make it sends Claude the person's ask for the make
// card, then reads Sent and stays off.
import { useState, type ReactNode } from 'react';
import { Badge } from '../ui/badge.tsx';
import { Button } from '../ui/button.tsx';
import { Label, Textarea } from '../ui/input.tsx';
import { MarkdownText } from '../ui/markdown.tsx';
import { Notice } from '../ui/notice.tsx';
import { SENT_LABEL, SENT_TEXT, useSent } from '../ui/sent.ts';
import {
  about, approvable, approval, beatHeading, beatMedia, changeMessage, facts, makeMessage, mediaLink, state, values,
  type BriefShown, type Fact,
} from './view.ts';

export type Outcome = { tone: 'info' | 'warning' | 'error'; text: string };

export function BriefCard({ shown, approve, ask, open }: {
  shown: BriefShown | null;
  /** Records the person's approval of the brief as shown, and answers what to tell them if it did not work. */
  approve(shown: BriefShown): Promise<Outcome | null>;
  /** Sends Claude a message in the person's words, as if they had typed it. */
  ask(text: string): Promise<Outcome | null>;
  /** Opens a link, as a beat's clip, and answers what to tell the person if it did not open. */
  open(url: string): Promise<Outcome | null>;
}) {
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Outcome | null>(null);
  const [changing, setChanging] = useState(false);
  const [change, setChange] = useState('');
  const sent = useSent();

  if (shown === null) return <Skeleton />;
  const { brief, beats, handoff } = shown;
  const badge = state(shown);

  const run = async (act: () => Promise<Outcome | null>, sent?: Outcome) => {
    setBusy(true);
    const outcome = await act();
    setBusy(false);
    setNotice(outcome ?? sent ?? null);
    return outcome;
  };

  const make = async () => {
    const failed = await run(() => ask(makeMessage(shown)), { tone: 'info', text: SENT_TEXT });
    if (!failed) sent.mark('make');
  };

  const send = async () => {
    if (!change.trim()) return;
    const failed = await run(() => ask(changeMessage(shown, change)), { tone: 'info', text: 'Sent to Claude. The new brief will come up to approve.' });
    if (!failed) {
      setChange('');
      setChanging(false);
    }
  };

  return (
    <div className="flex flex-col gap-3 p-3 sm:p-4">
      <header className="flex items-start gap-2">
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <h2 className="m-0 font-display text-lg font-semibold tracking-tight [overflow-wrap:anywhere]">{brief.title}</h2>
          <p className="m-0 text-xs text-muted">{about(shown)}</p>
        </div>
        <Badge variant={badge.variant}>{badge.text}</Badge>
      </header>
      {notice && <Notice tone={notice.tone} onDismiss={() => setNotice(null)}>{notice.text}</Notice>}
      <Facts lines={facts(shown)} label="The brief" />
      {handoff && handoff.hooks.length > 0 && (
        <Section title={handoff.hooks.length === 1 ? 'Hook' : 'Hooks'}>
          {handoff.hooks.map((hook, i) => (
            <div key={i} className="flex flex-col gap-0.5 text-sm">
              <p className="m-0 font-medium">{handoff.hooks.length > 1 ? `${i + 1}. ` : ''}{hook.text}</p>
              {hook.line && <p className="m-0 text-muted">Said: {hook.line}</p>}
              {hook.frame && <p className="m-0 text-muted">First frame: {hook.frame}</p>}
            </div>
          ))}
        </Section>
      )}
      {beats.length > 0 && (
        <Section title="Beats">
          {beats.map((beat) => {
            const media = beatMedia(beat);
            const link = mediaLink(media);
            return (
              <div key={beat.beat} className="flex flex-col gap-0.5 border-t border-line pt-2 text-sm first:border-t-0 first:pt-0">
                <p className="m-0 text-xs font-medium text-muted">{beatHeading(beat)}</p>
                {beat.need && <p className="m-0">{beat.need}</p>}
                {beat.text && <p className="m-0"><span className="text-muted">On screen: </span>{beat.text}</p>}
                {beat.line && <p className="m-0"><span className="text-muted">Said: </span>{beat.line}</p>}
                {media && !link && <p className="m-0 [overflow-wrap:anywhere]"><span className="text-muted">Use: </span>{media}</p>}
                {link && (
                  <p className="m-0 flex items-center gap-2"><span className="text-muted">Use: the clip</span>
                    <Button variant="outline" size="sm" onClick={async () => setNotice(await open(link))}>Open</Button></p>
                )}
              </div>
            );
          })}
        </Section>
      )}
      <Facts lines={values(shown)} label="To paste" />
      {brief.notes && (
        <Section title="Notes">
          <MarkdownText text={brief.notes} className="text-sm" />
        </Section>
      )}
      {approval(shown) && <p className="m-0 text-xs text-muted">{approval(shown)}</p>}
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
      {!changing && approvable(shown) && (
        <div className="flex gap-2">
          <Button variant="outline" size="md" disabled={busy} onClick={() => setChanging(true)}>Change</Button>
          <Button variant="primary" size="md" className="flex-1" disabled={busy} onClick={() => run(() => approve(shown))}>
            {busy ? 'Approving…' : 'Approve'}
          </Button>
        </div>
      )}
      {!changing && shown.piece.status === 'approved' && (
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

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="flex flex-col gap-2 rounded-md border border-line bg-surface px-3 py-2">
      <h3 className="m-0 text-sm font-semibold">{title}</h3>
      {children}
    </section>
  );
}

function Facts({ lines, label }: { lines: Fact[]; label: string }) {
  if (!lines.length) return null;
  return (
    <dl aria-label={label} className="m-0 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
      {lines.map((line) => (
        <div key={line.label} className="contents">
          <dt className="text-muted">{line.label}</dt>
          <dd className="m-0 [overflow-wrap:anywhere]">{line.value}</dd>
        </div>
      ))}
    </dl>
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
