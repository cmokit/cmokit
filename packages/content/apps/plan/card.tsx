// The plan card (ADR-0049, ADR-0056, CNT-34): a week's plan, or one experiment, with each experiment's
// design and, once it runs, the read of its win bar, and on a week's plan each piece's brief. Approve the
// week or Start is the person's tap: only this card calls the tools that start the experiments and
// approve the briefs, and they act on what the card shows. A change, or reading an experiment's results,
// needs Claude's thinking, so the card says to ask Claude in the chat: some hosts refuse a card's
// message, and a button that may do nothing is worse than none.
import { useState, type ReactNode } from 'react';
import { BriefBody } from '../brief/body.tsx';
import { AskInChat } from '../ui/ask-in-chat.tsx';
import { Badge } from '../ui/badge.tsx';
import { Button } from '../ui/button.tsx';
import { Notice } from '../ui/notice.tsx';
import {
  about,
  action,
  approveLine,
  changeChat,
  facts,
  heading,
  pieceLine,
  plainPieces,
  readChat,
  readOf,
  started,
  state,
  type ExperimentShown,
  type Fact,
  type Plan,
} from './view.ts';

export type Outcome = { tone: 'info' | 'warning' | 'error'; text: string };

export function PlanCard({
  shown,
  start,
  open,
}: {
  shown: Plan | null;
  /** Approves the week, or starts the experiment, as shown, and answers what to tell the person if it did not work. */
  start(shown: Plan): Promise<Outcome | null>;
  /** Opens a link, as a beat's clip, and answers what to tell the person if it did not open. */
  open(url: string): Promise<Outcome | null>;
}) {
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Outcome | null>(null);

  if (shown === null) return <Skeleton />;
  const button = action(shown);
  const others = plainPieces(shown);
  const note = started(shown);
  const approving = approveLine(shown);
  const piece = (p: Plan['pieces'][number]) => (
    <PieceRow key={p.id} piece={p} open={open} told={setNotice} />
  );

  const run = async (act: () => Promise<Outcome | null>) => {
    setBusy(true);
    const outcome = await act();
    setBusy(false);
    setNotice(outcome);
  };

  return (
    <div className="flex flex-col gap-3 p-3 sm:p-4">
      <header className="flex flex-col gap-0.5">
        <h2 className="m-0 font-display text-lg font-semibold tracking-tight [overflow-wrap:anywhere]">
          {heading(shown)}
        </h2>
        <p className="m-0 text-xs text-muted">{about(shown)}</p>
      </header>
      {notice && (
        <Notice tone={notice.tone} onDismiss={() => setNotice(null)}>
          {notice.text}
        </Notice>
      )}
      {shown.experiments.map((experiment) => (
        <ExperimentSection
          key={experiment.id}
          experiment={experiment}
          pieces={shown.pieces.filter((p) => p.experiment === experiment.id).map(piece)}
        />
      ))}
      {others.length > 0 && (
        <Section title={shown.experiments.length ? 'Other pieces' : 'Pieces'}>
          {others.map(piece)}
        </Section>
      )}
      {!shown.experiments.length && !shown.pieces.length && (
        <p className="m-0 text-sm text-muted">Nothing is planned for this week yet.</p>
      )}
      {note && <p className="m-0 text-xs text-muted">{note}</p>}
      {approving && <p className="m-0 text-sm">{approving}</p>}
      {button && (
        <>
          <Button
            variant="primary"
            size="md"
            disabled={busy}
            onClick={() => run(() => start(shown))}
          >
            {busy ? button.busy : button.label}
          </Button>
          <AskInChat to={changeChat(shown)} />
        </>
      )}
    </div>
  );
}

function ExperimentSection({
  experiment,
  pieces,
}: {
  experiment: ExperimentShown;
  pieces: ReactNode[];
}) {
  const badge = state(experiment);
  const result = readOf(experiment);
  return (
    <section
      aria-label={experiment.id}
      className="flex flex-col gap-2 rounded-md border border-line bg-surface px-3 py-2"
    >
      <div className="flex items-start gap-2">
        <h3 className="m-0 min-w-0 flex-1 text-sm font-semibold [overflow-wrap:anywhere]">
          {experiment.id}: {experiment.hypothesis}
        </h3>
        <Badge variant={badge.variant}>{badge.text}</Badge>
      </div>
      <Facts lines={facts(experiment)} label={`${experiment.id}'s design`} />
      {result && (
        <div className="flex flex-col gap-0.5 border-t border-line pt-2 text-sm">
          <p className="m-0">
            <span className="font-medium">{result.label}.</span> {result.why}
          </p>
          {result.pieces.map((line) => (
            <p key={line} className="m-0 text-muted [overflow-wrap:anywhere]">
              {line}
            </p>
          ))}
        </div>
      )}
      {pieces.length > 0 && (
        <div className="flex flex-col gap-0.5 border-t border-line pt-2">{pieces}</div>
      )}
      {experiment.due && <AskInChat to={readChat(experiment)} />}
    </section>
  );
}

/** A piece in a line; on a week's plan, a drafted piece opens to its brief, which Approve the week approves as shown. */
function PieceRow({
  piece,
  open,
  told,
}: {
  piece: Plan['pieces'][number];
  open(url: string): Promise<Outcome | null>;
  told(outcome: Outcome | null): void;
}) {
  if (!piece.brief)
    return <p className="m-0 text-sm [overflow-wrap:anywhere]">{pieceLine(piece)}</p>;
  return (
    <details className="group text-sm">
      <summary className="cursor-pointer [overflow-wrap:anywhere]">{pieceLine(piece)}</summary>
      <div className="mt-2 flex flex-col gap-2">
        <BriefBody shown={piece.brief} open={open} told={told} name={piece.id} />
      </div>
    </details>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section
      aria-label={title}
      className="flex flex-col gap-2 rounded-md border border-line bg-surface px-3 py-2"
    >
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

/** A skeleton in the card's shape while the plan loads, as Claude's guidelines prefer to a spinner. */
function Skeleton() {
  return (
    <div className="flex flex-col gap-3 p-3 sm:p-4" aria-busy="true" aria-label="Loading the plan">
      <div className="h-5 w-40 rounded bg-sunk" />
      <div className="h-48 rounded-md border border-line" />
    </div>
  );
}
