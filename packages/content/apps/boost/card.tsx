// The boost card (ADR-0049, ADR-0054): a spend for the person to approve, with exactly what runs and
// the most it can cost, and one Approve button; then the boost running, and its results. Approving is
// the person's alone: only this card calls the tool that spends (PAID-05).
import { useState } from 'react';
import { Badge } from '../ui/badge.tsx';
import { Button } from '../ui/button.tsx';
import { Notice } from '../ui/notice.tsx';
import {
  PLATFORMS,
  changes,
  details,
  money,
  numbers,
  terms,
  test,
  type Boost,
  type Shown,
} from './view.ts';

export type Outcome = { tone: 'info' | 'warning' | 'error'; text: string };

const STATES: Record<Boost['status'], { text: string; variant: 'accent' | 'quiet' | 'problem' }> = {
  proposed: { text: 'To approve', variant: 'quiet' },
  running: { text: 'Running', variant: 'accent' },
  paused: { text: 'Paused', variant: 'quiet' },
  stopped: { text: 'Stopped', variant: 'quiet' },
  expired: { text: 'Expired', variant: 'quiet' },
  failed: { text: 'Did not run', variant: 'problem' },
};

export function BoostCard({
  shown,
  approve,
}: {
  shown: Shown | null;
  /** Runs the proposed boost, or makes the change waiting on it, on its ad platform, and answers what to tell the person. */
  approve(boost: Boost): Promise<Outcome>;
}) {
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Outcome | null>(null);

  if (shown === null) return <Skeleton />;
  const list = 'boost' in shown ? [shown.boost] : shown.boosts;
  const platforms = [...new Set(list.map((b) => PLATFORMS[b.platform]))].join(' and ');
  const run = async (boost: Boost) => {
    setBusy(true);
    setNotice(await approve(boost));
    setBusy(false);
  };

  return (
    <div className="flex flex-col gap-3 p-3 sm:p-4">
      <header className="flex flex-col gap-0.5">
        <h2 className="m-0 font-display text-lg font-semibold tracking-tight">
          {'boost' in shown ? 'Boost' : 'Boosts'}
        </h2>
        {'boosts' in shown && (
          <p className="m-0 text-xs text-muted">
            {list.length}
            {platforms ? ` on ${platforms}` : ''}
          </p>
        )}
      </header>
      {notice && (
        <Notice tone={notice.tone} onDismiss={() => setNotice(null)}>
          {notice.text}
        </Notice>
      )}
      {list.length === 0 && <p className="m-0 text-sm text-muted">No boosts yet.</p>}
      {list.map((boost) => {
        const lines =
          boost.status === 'proposed'
            ? terms(boost)
            : [...numbers(boost), ...details(boost).slice(0, 2), ...test(boost)];
        return (
          <section
            key={boost.id}
            aria-label={`Boost ${boost.id}`}
            className="flex flex-col gap-2 rounded-md border border-line bg-surface px-3 py-2"
          >
            <div className="flex items-center gap-2">
              <a
                href={boost.post.link}
                target="_blank"
                rel="noreferrer"
                className="min-w-0 flex-1 truncate text-sm font-medium text-ink"
              >
                {boost.post.kind} on Instagram
              </a>
              <Badge variant={STATES[boost.status].variant}>{STATES[boost.status].text}</Badge>
            </div>
            <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
              {lines.map((line) => (
                <div key={line.label} className="contents">
                  <dt className="text-muted">{line.label}</dt>
                  <dd className="m-0 min-w-0 break-words">{line.value}</dd>
                </div>
              ))}
            </dl>
            {boost.status === 'running' && !boost.results && (
              <p className="m-0 text-xs text-muted">No results read yet.</p>
            )}
            {boost.results && (
              <p className="m-0 text-xs text-muted">
                {PLATFORMS[boost.platform]} shows it as{' '}
                {boost.results.delivery.toLowerCase().replace(/_/g, ' ')}.
              </p>
            )}
            {boost.failure && <p className="m-0 text-xs text-problem">{boost.failure}</p>}
            {boost.change && (
              <div className="flex flex-col gap-1.5">
                <dl
                  className="m-0 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm"
                  aria-label="Change to approve"
                >
                  {changes(boost).map((line) => (
                    <div key={line.label} className="contents">
                      <dt className="text-muted">{line.label}</dt>
                      <dd className="m-0 min-w-0 break-words">{line.value}</dd>
                    </div>
                  ))}
                </dl>
                <p className="m-0 text-xs text-muted">
                  Approving lets it spend up to{' '}
                  {money(boost.change.most, boost.ad_account.currency)} from {boost.ad_account.name}
                  . Anything changed needs a new approval.
                </p>
                <Button variant="primary" size="md" disabled={busy} onClick={() => run(boost)}>
                  {busy ? 'Changing…' : 'Approve change'}
                </Button>
              </div>
            )}
            {boost.status === 'proposed' && (
              <div className="flex flex-col gap-1.5">
                <p className="m-0 text-xs text-muted">
                  Approving spends up to {money(boost.most, boost.ad_account.currency)} from{' '}
                  {boost.ad_account.name}, and sets its spend limit. Anything changed needs a new
                  approval.
                </p>
                <Button variant="primary" size="md" disabled={busy} onClick={() => run(boost)}>
                  {busy ? 'Starting…' : 'Approve and run'}
                </Button>
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}

/** A skeleton in the card's shape while the boost loads, as Claude's guidelines prefer to a spinner. */
function Skeleton() {
  return (
    <div className="flex flex-col gap-3 p-3 sm:p-4" aria-busy="true" aria-label="Loading the boost">
      <div className="h-5 w-20 rounded bg-sunk" />
      <div className="h-32 rounded-md border border-line" />
    </div>
  );
}
