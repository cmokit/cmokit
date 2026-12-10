// The setup card (ADR-0019, ADR-0049, ADR-0054): each of the brand's connections, ready or missing,
// inline in the conversation with no scrolling of its own. A missing one has Connect, which opens its
// link outside Claude; a ready one has Disconnect, which opens its page on the account page, where the
// person disconnects it (ADR-0019).
import { useState } from 'react';
import { Badge } from '../ui/badge.tsx';
import { Button } from '../ui/button.tsx';
import { Notice } from '../ui/notice.tsx';
import { connectLabel, rows, type Row, type Status } from './rows.ts';

export type Outcome = { tone: 'info' | 'warning' | 'error'; text: string };

export function SetupCard({ status, connect, disconnect, reconnect, check }: {
  status: Status | null;
  /** Opens a missing row's link, and answers what to tell the person. */
  connect(row: Row): Promise<Outcome | null>;
  /** Opens a ready row's page, where it is disconnected, and answers what to tell the person. */
  disconnect(row: Row): Promise<Outcome | null>;
  /** Opens Instagram's page, where a connection made before it kept the Page is made again with messages. */
  reconnect(row: Row): Promise<Outcome | null>;
  /** Reads the status again, after Instagram's own switch for messages, and answers what to tell the person. */
  check(row: Row): Promise<Outcome | null>;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<Outcome | null>(null);

  if (status === null) return <Skeleton />;
  const list = rows(status);
  const run = async (row: Row, act: (row: Row) => Promise<Outcome | null>) => {
    setBusy(row.key);
    setNotice(await act(row));
    setBusy(null);
  };
  const ready = list.filter((r) => r.state === 'ready').length;

  return (
    <div className="flex flex-col gap-3 p-3 sm:p-4">
      <header className="flex flex-col gap-0.5">
        <h2 className="m-0 font-display text-lg font-semibold tracking-tight">Setup</h2>
        <p className="m-0 text-xs text-muted">{ready} of {list.length} connected</p>
      </header>
      {status.access === 'lapsed' && <Notice tone="error">The subscription has lapsed, so CMOKit's other tools stop until it is renewed.</Notice>}
      {notice && <Notice tone={notice.tone} onDismiss={() => setNotice(null)}>{notice.text}</Notice>}
      <ul aria-label="Connections" className="m-0 flex list-none flex-col divide-y divide-line rounded-md border border-line bg-surface p-0">
        {list.map((row) => (
          <li key={row.key} className="flex flex-col gap-1.5 px-3 py-2">
            <div className="flex items-center gap-2">
              <div className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-sm font-medium">{row.label}</span>
                <span className="truncate text-xs text-muted">
                  {row.state === 'ready' ? row.detail : row.about ?? (row.optional ? 'Optional' : 'Needed before anything else works')}
                </span>
              </div>
              <Badge variant={row.state === 'ready' ? 'accent' : row.optional ? 'quiet' : 'problem'}>{row.state === 'ready' ? 'Ready' : 'Missing'}</Badge>
              {row.state === 'missing' ? (
                <Button variant="primary" disabled={busy !== null} onClick={() => run(row, connect)}>
                  {busy === row.key ? 'Opening…' : connectLabel(row)}
                </Button>
              ) : row.messages?.state === 'reconnect' ? (
                <Button variant="primary" disabled={busy !== null} onClick={() => run(row, reconnect)}>
                  {busy === row.key ? 'Opening…' : `Reconnect ${row.label}`}
                </Button>
              ) : row.page ? (
                <Button variant="outline" disabled={busy !== null} onClick={() => run(row, disconnect)}>
                  {busy === row.key ? 'Opening…' : 'Disconnect'}
                </Button>
              ) : null}
            </div>
            {row.messages?.state === 'allow' && (
              <div role="group" aria-label="One switch for messages" className="flex flex-col gap-1.5 rounded-md bg-sunk px-3 py-2">
                <span className="text-xs font-medium">One switch for messages</span>
                <p className="m-0 text-xs text-muted"><Step text={row.messages.step} /></p>
                <Button variant="ghost" className="self-start" disabled={busy !== null} onClick={() => run(row, check)}>
                  {busy === row.key ? 'Checking…' : 'Check again'}
                </Button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Instagram's step, with the switch it names in bold, as the person looks for it there. */
function Step({ text }: { text: string }) {
  const at = text.lastIndexOf('Turn on ');
  if (at < 0) return <>{text}</>;
  const name = text.slice(at + 'Turn on '.length).replace(/\.$/, '');
  return <>{text.slice(0, at + 'Turn on '.length)}<strong className="font-medium text-ink">{name}</strong>.</>;
}

/** A skeleton in the card's shape while the status loads, as Claude's guidelines prefer to a spinner. */
function Skeleton() {
  return (
    <div className="flex flex-col gap-3 p-3 sm:p-4" aria-busy="true" aria-label="Loading the setup">
      <div className="h-5 w-20 rounded bg-sunk" />
      <div className="h-3 w-32 rounded bg-sunk" />
      <div className="flex flex-col divide-y divide-line rounded-md border border-line">
        {[0, 1, 2].map((i) => <div key={i} className="h-12" />)}
      </div>
    </div>
  );
}
