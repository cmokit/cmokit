// The make card (ADR-0049, CNT-17): where the person is, every step in order with its mark, and one
// step open at a time, with what to do and the values to copy or the page to open, and Done. The clips
// step lists each beat with how its clip is got and whether it is ready, and Got it on each beat still
// to get. Done and Got it are the person's taps: only this card calls the tool that marks them, and
// Done on the post step finds the post on the brand's Instagram and records it. The post found shows
// with its cover and a link to it, and Propose a boost, which opens the boost form (boost-form.tsx) and
// then the boost card, where only Approve spends. A Reel CMOKit
// makes (CNT-39) has who makes it at the top, switched in one tap, its clips uploaded, and a render step:
// Make it, each hook's video to save once it is ready, and the steps to finish it in Edits. A change to
// the video needs Claude's thinking, so the card says to ask in the chat: some hosts
// refuse a card's message, and a button that may do nothing is worse than none.
// A clip or video CMOKit keeps plays right on the card (ADR-0061), so the person sees it before they
// approve or post it.
import { useContext, useEffect, useState, type ReactNode } from 'react';
import { AskInChat } from '../ui/ask-in-chat.tsx';
import { Badge } from '../ui/badge.tsx';
import { Button } from '../ui/button.tsx';
import { CopyBlock } from '../ui/copy-block.tsx';
import { Notice } from '../ui/notice.tsx';
import { Player, PlaysContext } from '../ui/player.tsx';
import { BoostForm } from './boost-form.tsx';
import { about, firstShown, makerLine, markOf, onward, progress, readyOf, startLine, type MakeBeat, type MakeItem, type MakeRender, type MakeStep, type Making, type BoostOptions } from './view.ts';

export type Outcome = { tone: 'info' | 'warning' | 'error'; text: string };

export function MakeCard({ making, done, act, open, boost }: {
  making: Making | null;
  /** Marks the step done on the piece, or on the clips step one beat's clip got, and answers what to tell the person if it did not work. */
  done(step: MakeStep, beat?: number): Promise<Outcome | null>;
  /** Switches who makes the Reel, or asks CMOKit to make its video, and answers what to tell the person if it did not work. */
  act(action: { maker: 'cmokit' | 'edits' } | { render: true }): Promise<Outcome | null>;
  /** Opens a page outside Claude, which Claude confirms with the person. */
  open(url: string): Promise<Outcome | null>;
  /**
   * The posted piece's boost: what the form can offer, and Propose, which opens the boost card in place;
   * each answers what to tell the person if it did not work.
   */
  boost: {
    options(): Promise<BoostOptions | Outcome>;
    propose(args: Record<string, unknown>): Promise<Outcome | null>;
  };
}) {
  const [shown, setShown] = useState(0);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Outcome | null>(null);
  // The boost form, once Propose a boost has read what it can offer.
  const [boosting, setBoosting] = useState<BoostOptions | null>(null);
  const [boostSaid, setBoostSaid] = useState<Outcome | null>(null);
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

  const gotIt = async (beat: number) => {
    setBusy(true);
    setNotice(await done(step, beat));
    setBusy(false);
  };

  const go = (to: number) => {
    setNotice(null);
    setShown(to);
  };

  const offerBoost = async () => {
    setBusy(true);
    setBoostSaid(null);
    const answer = await boost.options();
    setBusy(false);
    if ('tone' in answer) setBoostSaid(answer);
    else setBoosting(answer);
  };
  const proposeBoost = async (args: Record<string, unknown>) => {
    setBusy(true);
    setBoostSaid(null);
    const outcome = await boost.propose(args);
    setBusy(false);
    setBoostSaid(outcome);
  };

  const run = async (action: Parameters<typeof act>[0]) => {
    setBusy(true);
    setNotice(await act(action));
    setBusy(false);
  };

  return (
    <div className="flex flex-col gap-3 p-3 sm:p-4">
      <header className="flex flex-col gap-0.5">
        <h2 className="m-0 font-display text-lg font-semibold tracking-tight">Make and post</h2>
        <p className="m-0 text-xs text-muted">{about(making)} · {progress(steps)}</p>
      </header>
      {making.maker && (
        <div className="flex items-center gap-2 rounded-md bg-sunk px-3 py-2">
          <p className="m-0 min-w-0 flex-1 text-sm">{makerLine(making.maker)}</p>
          <Button disabled={busy} onClick={() => run({ maker: making.maker === 'cmokit' ? 'edits' : 'cmokit' })}>
            {making.maker === 'cmokit' ? 'Make this one in Edits' : 'Have CMOKit make this one'}
          </Button>
        </div>
      )}
      <p className="m-0 text-sm font-semibold">{startLine(making)}</p>
      <ol aria-label="Steps" className="m-0 flex list-none flex-col gap-0.5 p-0">
        {steps.map((s, i) => (
          <li key={s.step}>
            <button type="button" aria-current={i === index ? 'step' : undefined} disabled={busy} onClick={() => go(i)}
              className={`flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm ${i === index ? 'bg-sunk font-medium' : 'hover:bg-sunk'}`}>
              <Mark mark={markOf(making, i)} />
              <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{i + 1}. {s.title}</span>
              {s.beats && <span className="text-xs text-muted">{readyOf(s.beats)}</span>}
            </button>
          </li>
        ))}
      </ol>
      {notice && <Notice tone={notice.tone} onDismiss={() => setNotice(null)}>{notice.text}</Notice>}
      <section aria-label={`Step ${index + 1} of ${steps.length}`} className="flex flex-col gap-2 rounded-md border border-line bg-surface px-3 py-3">
        <div className="flex items-center gap-2">
          <p className="m-0 min-w-0 flex-1 text-xs text-muted">Step {index + 1} of {steps.length}</p>
          {step.done && <Badge variant="accent">Done</Badge>}
        </div>
        <h3 className="m-0 text-base font-semibold">{step.title}</h3>
        <p className="m-0 text-sm">{step.does}</p>
        {step.items.map((item, i) => <Item key={`${item.label}-${i}`} item={item} open={async (url) => setNotice(await open(url))} />)}
        {step.beats && (
          <ul aria-label="Clips" className="m-0 flex list-none flex-col gap-2 p-0">
            {step.beats.map((beat) => (
              <Clip key={beat.beat} beat={beat} busy={busy} got={() => gotIt(beat.beat)} open={async (url) => setNotice(await open(url))}
                upload={making.upload ? `${making.upload}&beat=${beat.beat}` : undefined} />
            ))}
          </ul>
        )}
        {step.render && (
          <Render render={step.render} busy={busy} make={() => run({ render: true })} open={async (url) => setNotice(await open(url))} />
        )}
      </section>
      {step.step === 'post' && step.done && making.piece.post && (
        <Posted post={making.piece.post} at={making.piece.posted} open={async (url) => setNotice(await open(url))}>
          {making.piece.kind !== 'story' && boosting === null && (
            <>
              <div><Button disabled={busy} onClick={offerBoost}>{busy ? 'Checking…' : 'Propose a boost'}</Button></div>
              {boostSaid && <Notice tone={boostSaid.tone} onDismiss={() => setBoostSaid(null)}>{boostSaid.text}</Notice>}
            </>
          )}
          {boosting && !boosting.ready && <AskInChat to={boosting.chat} className="text-xs" />}
        </Posted>
      )}
      {step.step === 'post' && step.done && making.piece.post && boosting?.ready && (
        <BoostForm options={boosting} busy={busy} propose={(args) => { void proposeBoost(args); }}
          cancel={() => { setBoosting(null); setBoostSaid(null); }}
          said={boostSaid && <Notice tone={boostSaid.tone} onDismiss={() => setBoostSaid(null)}>{boostSaid.text}</Notice>} />
      )}
      {step.step === 'post' && step.done && !making.piece.post && making.piece.posted && (
        <p className="m-0 text-xs text-muted">Recorded as posted on {day(making.piece.posted)}.</p>
      )}
      <div className="flex gap-2">
        <Button variant="outline" size="md" disabled={index === 0 || busy} onClick={() => go(index - 1)}>Back</Button>
        {step.done || step.beats || step.render
          ? <Button variant="primary" size="md" className="flex-1" disabled={last || busy || !onward(step)} onClick={() => go(index + 1)}>{last ? 'All done' : 'Next'}</Button>
          : (
            <>
              {step.optional && <Button variant="outline" size="md" disabled={busy} onClick={markDone}>Skip</Button>}
              <Button variant="primary" size="md" className="flex-1" disabled={busy} onClick={markDone}>{busy ? 'Saving…' : step.step === 'post' ? 'Done, it\'s posted' : 'Done'}</Button>
            </>
          )}
      </div>
    </div>
  );
}

const day = (at: string) => new Date(at).toLocaleDateString('en', { month: 'short', day: 'numeric' });

/** The post CMOKit found on the brand's Instagram: its cover, when it went up, a link to it, and the boost. */
function Posted({ post, at, open, children }: {
  post: { link: string; cover: string | null }; at: string | null; open(url: string): void; children?: ReactNode;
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
        </div>
        {children}
      </div>
    </section>
  );
}

/** A step's mark in the list: done, the one to do now, or still to come. */
function Mark({ mark }: { mark: 'done' | 'next' | 'todo' }) {
  const label = { done: 'Done', next: 'Now', todo: 'To do' }[mark];
  const look = { done: 'bg-accent text-on-accent', next: 'border-2 border-accent', todo: 'border border-line' }[mark];
  return (
    <span role="img" aria-label={label} className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-xs ${look}`}>
      {mark === 'done' ? '✓' : ''}
    </span>
  );
}

/** One beat on the clips step: what it shows, how its clip is got, Open where there is one, and Ready or Got it. */
function Clip({ beat, busy, got, open, upload }: { beat: MakeBeat; busy: boolean; got(): void; open(url: string): void; upload?: string }) {
  // A clip CMOKit keeps plays here, and its Open saves it to the phone.
  const kept = useContext(PlaysContext);
  const plays = !!beat.open && !!kept[beat.open];
  return (
    <li aria-label={`Beat ${beat.beat}`} className="flex flex-col gap-1.5 rounded-md border border-line px-3 py-2">
      <div className="flex items-center gap-2">
        <p className="m-0 min-w-0 flex-1 text-xs font-medium text-muted">Beat {beat.beat}</p>
        {beat.ready ? <Badge variant="accent">Ready</Badge> : <Badge>To get</Badge>}
      </div>
      {plays ? <Player link={beat.open!} label={beat.need} open={open} /> : <p className="m-0 text-sm [overflow-wrap:anywhere]">{beat.need}</p>}
      <p className="m-0 text-xs text-muted">{beat.does}</p>
      {(beat.open || !beat.ready) && (
        <div className="flex flex-wrap gap-2">
          {beat.open && <Button onClick={() => open(beat.open!)}>{plays ? 'Save video' : 'Open'}</Button>}
          {beat.upload && upload && <Button variant="primary" onClick={() => open(upload)}>Upload it</Button>}
          {!beat.ready && !beat.upload && <Button variant="primary" disabled={busy} onClick={got}>Got it</Button>}
        </div>
      )}
    </li>
  );
}

/**
 * The render step: Make it while there is no video, or a new one is needed; that it is being made; or
 * each hook's video to save, what to ask Claude to change it, and the steps to finish it in Edits.
 */
function Render({ render, busy, make, open }: {
  render: MakeRender; busy: boolean; make(): void; open(url: string): void;
}) {
  const [edits, setEdits] = useState(false);
  const plays = useContext(PlaysContext);
  if (render.status === 'queued' || render.status === 'rendering') {
    return <p role="status" className="m-0 text-sm text-muted">Making it now…</p>;
  }
  if (render.status !== 'ready') {
    return (
      <Button variant="primary" size="md" disabled={busy || !render.can} onClick={make}>
        {render.status === 'none' ? 'Make it' : 'Make it again'}
      </Button>
    );
  }
  return (
    <div className="flex flex-col gap-3">
      <ul aria-label="Videos" className="m-0 flex list-none flex-col gap-2 p-0">
        {render.videos.map((video) => {
          const label = `${render.videos.length > 1 ? `Hook ${video.hook}: ` : ''}${video.text ?? 'Your Reel'}`;
          return (
            <li key={video.hook} aria-label={label} className="flex flex-col gap-2 rounded-md border border-line px-3 py-2">
              {plays[video.link]
                ? <Player link={video.link} label={label} big open={open} />
                : <p className="m-0 text-sm [overflow-wrap:anywhere]">{label}</p>}
              <Button onClick={() => open(video.link)}>Save video</Button>
            </li>
          );
        })}
      </ul>
      <AskInChat to="change this video" />
      <Button variant="outline" aria-expanded={edits} onClick={() => setEdits(!edits)}>Finish in Edits</Button>
      {edits && (
        <ol aria-label="Finish in Edits" className="m-0 flex flex-col gap-1 pl-5 text-sm">
          {render.edits.map((line) => <li key={line}>{line}</li>)}
        </ol>
      )}
    </div>
  );
}

function Item({ item, open }: { item: MakeItem; open(url: string): void }) {
  if (item.copy !== undefined) {
    return (
      <div className="flex flex-col gap-1">
        <p className="m-0 text-xs font-medium text-muted">{item.label}{item.text ? ` · ${item.text}` : ''}</p>
        <CopyBlock text={item.copy} whole />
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
