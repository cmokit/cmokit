// The make card (ADR-0049, CNT-17): the steps to make and post an approved piece, one at a time, each
// with what to do and the values to copy or the page to open, and Done. Done is the person's tap: only
// this card calls the tool that marks a step done, and Done on the post step finds the post on the
// brand's Instagram and records it. The post found shows with its cover, a link to it and a button
// that asks Claude to propose its boost.
import { useEffect, useState } from 'react';
import { Badge } from '../ui/badge.tsx';
import { Button } from '../ui/button.tsx';
import { CopyBlock } from '../ui/copy-block.tsx';
import { Notice } from '../ui/notice.tsx';
import { about, firstShown, progress, type MakeItem, type MakeStep, type Making } from './view.ts';

export type Outcome = { tone: 'info' | 'warning' | 'error'; text: string };

export function MakeCard({ making, done, open, ask }: {
  making: Making | null;
  /** Marks the step done on the piece, and answers what to tell the person if it did not work. */
  done(step: MakeStep): Promise<Outcome | null>;
  /** Opens a page outside Claude, which Claude confirms with the person. */
  open(url: string): Promise<Outcome | null>;
  /** Sends Claude a message in the person's words, as if they had typed it. */
  ask(text: string): Promise<Outcome | null>;
}) {
  const [shown, setShown] = useState(0);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Outcome | null>(null);
  const id = making?.piece.id;
  // A new piece starts at its first step not done.
  useEffect(() => {
    if (making) setShown(firstShown(making));
  }, [id]);

  if (making === null) return <Skeleton />;
  const { steps } = making;
  const step = steps[Math.min(shown, steps.length - 1)];
  if (!step) return <p className="p-4 text-sm text-muted">This piece has no steps yet.</p>;
  const index = steps.indexOf(step);
  const last = index === steps.length - 1;

  const markDone = async () => {
    setBusy(true);
    const outcome = await done(step);
    setBusy(false);
    setNotice(outcome);
    if (!outcome && !last) setShown(index + 1);
  };

  return (
    <div className="flex flex-col gap-3 p-3 sm:p-4">
      <header className="flex flex-col gap-0.5">
        <h2 className="m-0 font-display text-lg font-semibold tracking-tight">Make and post</h2>
        <p className="m-0 text-xs text-muted">{about(making)} · {progress(steps)}</p>
      </header>
      {notice && <Notice tone={notice.tone} onDismiss={() => setNotice(null)}>{notice.text}</Notice>}
      <section aria-label={`Step ${index + 1} of ${steps.length}`} className="flex flex-col gap-2 rounded-md border border-line bg-surface px-3 py-3">
        <div className="flex items-center gap-2">
          <p className="m-0 min-w-0 flex-1 text-xs text-muted">Step {index + 1} of {steps.length}</p>
          {step.done && <Badge variant="accent">Done</Badge>}
        </div>
        <h3 className="m-0 text-base font-semibold">{step.title}</h3>
        <p className="m-0 text-sm">{step.does}</p>
        {step.items.map((item, i) => <Item key={`${item.label}-${i}`} item={item} open={async (url) => setNotice(await open(url))} />)}
      </section>
      {step.step === 'post' && step.done && making.piece.post && (
        <Posted post={making.piece.post} at={making.piece.posted} boost={making.piece.kind !== 'story'}
          open={async (url) => setNotice(await open(url))} ask={async () => setNotice(await ask(`Propose the boost for ${making.piece.id}.`))} />
      )}
      {step.step === 'post' && step.done && !making.piece.post && making.piece.posted && (
        <p className="m-0 text-xs text-muted">Recorded as posted on {day(making.piece.posted)}.</p>
      )}
      <div className="flex gap-2">
        <Button variant="outline" size="md" disabled={index === 0 || busy} onClick={() => { setNotice(null); setShown(index - 1); }}>Back</Button>
        {step.done
          ? <Button variant="primary" size="md" className="flex-1" disabled={last} onClick={() => { setNotice(null); setShown(index + 1); }}>{last ? 'All done' : 'Next'}</Button>
          : <Button variant="primary" size="md" className="flex-1" disabled={busy} onClick={markDone}>{busy ? 'Saving…' : step.step === 'post' ? 'Done, it\'s posted' : 'Done'}</Button>}
      </div>
    </div>
  );
}

const day = (at: string) => new Date(at).toLocaleDateString('en', { month: 'short', day: 'numeric' });

/** The post CMOKit found on the brand's Instagram: its cover, when it went up, a link to it, and the boost. */
function Posted({ post, at, boost, open, ask }: {
  post: { link: string; cover: string | null }; at: string | null; boost: boolean; open(url: string): void; ask(): void;
}) {
  // Instagram stops serving a cover's address after a while, and the card shows none then.
  const [cover, setCover] = useState(post.cover);
  return (
    <section aria-label="Your post" className="flex items-center gap-3 rounded-md border border-line bg-surface p-2">
      {cover && <img src={cover} alt="" onError={() => setCover(null)} className="h-20 w-[45px] shrink-0 rounded object-cover" />}
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <p className="m-0 text-sm">Found on your Instagram{at ? `, posted ${day(at)}` : ''}.</p>
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => open(post.link)}>Open</Button>
          {boost && <Button onClick={ask}>Propose a boost</Button>}
        </div>
      </div>
    </section>
  );
}

function Item({ item, open }: { item: MakeItem; open(url: string): void }) {
  if (item.copy !== undefined) {
    return (
      <div className="flex flex-col gap-1">
        <p className="m-0 text-xs font-medium text-muted">{item.label}{item.text ? ` · ${item.text}` : ''}</p>
        <CopyBlock text={item.copy} />
      </div>
    );
  }
  return (
    <div className="flex items-center gap-2 text-sm">
      <p className="m-0 min-w-0 flex-1 [overflow-wrap:anywhere]"><span className="text-muted">{item.label}: </span>{item.text}</p>
      {item.open && <Button onClick={() => open(item.open!)}>Open</Button>}
    </div>
  );
}

/** A skeleton in the card's shape while the steps load, as Claude's guidelines prefer to a spinner. */
function Skeleton() {
  return (
    <div className="flex flex-col gap-3 p-3 sm:p-4" aria-busy="true" aria-label="Loading the steps">
      <div className="h-5 w-32 rounded bg-sunk" />
      <div className="h-40 rounded-md border border-line" />
    </div>
  );
}
