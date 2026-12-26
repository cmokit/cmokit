// The make card (ADR-0049, CNT-17): the piece by its title, with a badge for where it stands, every step
// in order with its mark, and the open step under its own line in the list, with what to do and the values
// to copy or the page to open, and Done. The clips step shows one beat at a time (ADR-0078): what it
// shows in large type, how its clip is got and whether it is ready, and Got it or Upload it on a beat
// still to get, with arrows and a strip of every beat to go between them. Done and Got it are the person's taps: only
// this card calls the tool that marks them, and Done on the post step finds the post on the brand's
// Instagram and records it. The post found shows with its cover and a link to it, and Propose a boost,
// which opens the boost form (boost-form.tsx) and then the boost card, where only Approve spends.
// A Reel CMOKit makes (CNT-39) has who makes it at the top, switched in one tap, its clips uploaded, and
// a render step: while CMOKit makes the video the card says the person can leave and what comes next;
// once it is made, the post step plays each hook's video with Post to Instagram, Save video, Change and
// Finish in Edits. Change shows each beat's on-screen text and clip and the voiceover, each with the
// upload page's card that changes it, and Make it again once they changed. Post to Instagram shows the
// account, the caption, which the person can change, and the video, and only Post now posts it
// (ADR-0028). A clip or video CMOKit keeps plays right on the card (ADR-0061), so the person sees it
// before they approve or post it.
import { useContext, useEffect, useState, type ReactNode } from 'react';
import { AskInChat } from '../ui/ask-in-chat.tsx';
import { Badge } from '../ui/badge.tsx';
import { Button } from '../ui/button.tsx';
import { CopyBlock } from '../ui/copy-block.tsx';
import { Label, Textarea } from '../ui/input.tsx';
import { Notice } from '../ui/notice.tsx';
import { Player, PlaysContext } from '../ui/player.tsx';
import { BeatNav, Frame, Strip, Tag } from '../ui/beat-row.tsx';
import { firstToGet, nextToGet, stripOf } from '../ui/beats.ts';
import { BoostForm } from './boost-form.tsx';
import {
  about,
  testSaid,
  badgeOf,
  CAPTION_MAX,
  captionArgs,
  captionOf,
  firstShown,
  handleOf,
  makerLine,
  markOf,
  postsHere,
  readyOf,
  replacedLine,
  replaceSaid,
  stillUpSaid,
  renderOf,
  thenOf,
  WAITING,
  type MakeBeat,
  type MakeChange,
  type MakeItem,
  type MakeRender,
  type MakeStep,
  type Making,
  type BoostOptions,
} from './view.ts';

export type Outcome = { tone: 'info' | 'warning' | 'error'; text: string };

/** What the card shows: the steps, Change, or Post to Instagram for one hook's video. */
type View = { kind: 'steps' } | { kind: 'change' } | { kind: 'post'; hook: number };

export function MakeCard({
  making,
  done,
  act,
  open,
  boost,
}: {
  making: Making | null;
  /** Marks the step done on the piece, or on the clips step one beat's clip got, and answers what to tell the person if it did not work. */
  done(step: MakeStep, beat?: number): Promise<Outcome | null>;
  /**
   * Switches who makes the Reel, asks CMOKit to make its video, posts one hook's video to Instagram, or
   * saves the caption, and answers what to tell the person if it did not work.
   */
  act(
    action:
      | { maker: 'cmokit' | 'edits' }
      | { render: true }
      | { post: number; replace?: true }
      | { caption: string },
  ): Promise<Outcome | null>;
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
  const [view, setView] = useState<View>({ kind: 'steps' });
  // The boost form, once Propose a boost has read what it can offer.
  const [boosting, setBoosting] = useState<BoostOptions | null>(null);
  const [boostSaid, setBoostSaid] = useState<Outcome | null>(null);
  const id = making?.piece.id;
  // A new piece starts at its first step not done, and so does a step finishing on its own, as the video being made.
  const first = making ? firstShown(making) : 0;
  useEffect(() => {
    if (making) setShown(first);
  }, [id, first]);

  if (making === null) return <Skeleton />;
  const { steps } = making;
  const step = steps[Math.min(shown, steps.length - 1)];
  if (!step) return <p className="p-4 text-sm text-muted">This piece has no steps yet.</p>;
  const index = steps.indexOf(step);
  const last = index === steps.length - 1;
  const opens = async (url: string) => setNotice(await open(url));

  const markDone = async () => {
    setBusy(true);
    const outcome = await done(step);
    setBusy(false);
    setNotice(outcome);
    if (!outcome && !last) setShown(index + 1);
  };

  const gotIt = async (beat: number) => {
    setBusy(true);
    const outcome = await done(step, beat);
    setBusy(false);
    setNotice(outcome);
    return !outcome;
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
    const outcome = await act(action);
    setNotice(outcome);
    setBusy(false);
    return outcome;
  };

  const badge = badgeOf(making, view.kind === 'change');
  const header = (
    <header className="flex items-start gap-2">
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <h2 className="m-0 font-display text-lg font-semibold tracking-tight [overflow-wrap:anywhere]">
          {making.piece.title}
        </h2>
        <p className="m-0 text-xs text-muted">{about(making)}</p>
      </div>
      {badge && <Badge variant={badge === 'Editing' ? 'quiet' : 'accent'}>{badge}</Badge>}
    </header>
  );
  const said = notice && (
    <Notice tone={notice.tone} onDismiss={() => setNotice(null)}>
      {notice.text}
    </Notice>
  );
  const render = renderOf(making);

  if (view.kind === 'change' && making.change && render) {
    return (
      <div className="flex flex-col gap-3 p-3 sm:p-4">
        {header}
        {said}
        <Change
          change={making.change}
          render={render}
          does={steps.find((s) => s.render)?.does ?? ''}
          busy={busy}
          open={opens}
          make={() => {
            void run({ render: true }).then((failed) => {
              if (!failed) setView({ kind: 'steps' });
            });
          }}
          back={() => {
            setNotice(null);
            setView({ kind: 'steps' });
          }}
        />
      </div>
    );
  }
  const video = view.kind === 'post' ? render?.videos.find((v) => v.hook === view.hook) : undefined;
  if (view.kind === 'post' && video && making.instagram) {
    return (
      <div className="flex flex-col gap-3 p-3 sm:p-4">
        {header}
        <PostIt
          video={video}
          label={labelOf(render!, video)}
          instagram={making.instagram}
          caption={captionOf(making)}
          replace={replaceSaid(making)}
          busy={busy}
          said={said}
          save={async (text) => {
            const sent = captionArgs(making.piece.id, text);
            if ('missing' in sent) return { tone: 'warning', text: sent.missing };
            return run({ caption: sent.args.caption });
          }}
          post={() => {
            void run(
              making.replace ? { post: video.hook, replace: true } : { post: video.hook },
            ).then((failed) => {
              if (!failed) setView({ kind: 'steps' });
            });
          }}
          back={() => {
            setNotice(null);
            setView({ kind: 'steps' });
          }}
          open={opens}
        />
      </div>
    );
  }

  // The videos show on the post step until the Reel is posted, and on the render step once made.
  const here =
    (step.step === 'post' && postsHere(making)) ||
    (!!step.render && step.render.status === 'ready');
  const stillUp = stillUpSaid(making);
  return (
    <div className="flex flex-col gap-3 p-3 sm:p-4">
      {header}
      {making.maker && (
        <div className="flex items-center gap-2 rounded-md bg-sunk px-3 py-2">
          <p className="m-0 min-w-0 flex-1 text-sm">{makerLine(making.maker)}</p>
          <Button
            disabled={busy}
            onClick={() => run({ maker: making.maker === 'cmokit' ? 'edits' : 'cmokit' })}
          >
            {making.maker === 'cmokit' ? 'Make this one in Edits' : 'Have CMOKit make this one'}
          </Button>
        </div>
      )}
      <ol aria-label="Steps" className="m-0 flex list-none flex-col gap-0.5 p-0">
        {steps.map((s, i) => (
          <li key={s.step} className="flex flex-col gap-1">
            <button
              type="button"
              aria-current={i === index ? 'step' : undefined}
              aria-expanded={i === index}
              disabled={busy}
              onClick={() => go(i)}
              className={`flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm ${i === index ? 'bg-sunk font-medium' : 'hover:bg-sunk'}`}
            >
              <Mark mark={markOf(making, i)} />
              <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{s.title}</span>
              {s.beats && <span className="text-xs text-muted">{readyOf(s.beats)}</span>}
            </button>
            {i === index && (
              <section
                aria-label={s.title}
                className="flex flex-col gap-2 rounded-md border border-line bg-surface px-3 py-3"
              >
                <h3 className="sr-only">{s.title}</h3>
                {!here &&
                  (s.render?.status === 'failed' ? (
                    <Notice tone="error">{s.does}</Notice>
                  ) : (
                    <p className="m-0 text-sm">{s.does}</p>
                  ))}
                {said}
                {!here &&
                  s.items.map((item, k) => (
                    <Item key={`${item.label}-${k}`} item={item} open={opens} />
                  ))}
                {s.again && !here && <Again open={() => opens(s.again ?? '')} />}
                {s.beats && (
                  <Clips
                    key={making.piece.id}
                    beats={s.beats}
                    busy={busy}
                    got={gotIt}
                    open={opens}
                    upload={making.upload}
                  />
                )}
                {s.render && !here && (
                  <Render
                    render={s.render}
                    busy={busy}
                    then={thenOf(making)}
                    make={() => run({ render: true })}
                    open={opens}
                  />
                )}
                {here && render && (
                  <Videos
                    render={render}
                    making={making}
                    busy={busy}
                    open={opens}
                    post={(hook) => {
                      setNotice(null);
                      setView({ kind: 'post', hook });
                    }}
                    change={() => {
                      setNotice(null);
                      setView({ kind: 'change' });
                    }}
                    posted={s.step === 'post' ? markDone : undefined}
                  />
                )}
                {s.step === 'post' && stillUp && <StillUp said={stillUp} open={opens} />}
                {s.step === 'post' && s.done && making.piece.post && !here && (
                  <Posted
                    post={making.piece.post}
                    at={making.piece.posted}
                    line={replacedLine(making)}
                    open={opens}
                  >
                    {making.test && boosting === null && (
                      <TestNote test={making.test} kind={making.piece.kind} />
                    )}
                    {making.piece.kind !== 'story' &&
                      boosting === null &&
                      (!making.test || making.test.posted >= making.test.of) && (
                        <>
                          <div>
                            <Button disabled={busy} onClick={offerBoost}>
                              {busy
                                ? 'Checking…'
                                : making.test
                                  ? 'Propose the test'
                                  : 'Propose a boost'}
                            </Button>
                          </div>
                          {boostSaid && (
                            <Notice tone={boostSaid.tone} onDismiss={() => setBoostSaid(null)}>
                              {boostSaid.text}
                            </Notice>
                          )}
                        </>
                      )}
                    {boosting && !boosting.ready && (
                      <AskInChat to={boosting.chat} className="text-xs" />
                    )}
                  </Posted>
                )}
                {s.step === 'post' && s.done && making.piece.post && boosting?.ready && (
                  <BoostForm
                    options={boosting}
                    busy={busy}
                    propose={(args) => {
                      void proposeBoost(args);
                    }}
                    cancel={() => {
                      setBoosting(null);
                      setBoostSaid(null);
                    }}
                    said={
                      boostSaid && (
                        <Notice tone={boostSaid.tone} onDismiss={() => setBoostSaid(null)}>
                          {boostSaid.text}
                        </Notice>
                      )
                    }
                  />
                )}
                {s.step === 'post' && s.done && !making.piece.post && making.piece.posted && (
                  <p className="m-0 text-xs text-muted">
                    Recorded as posted on {day(making.piece.posted)}.
                  </p>
                )}
                {!s.done && !s.beats && !s.render && !here && (
                  <div className="flex gap-2">
                    {s.optional && (
                      <Button variant="outline" size="md" disabled={busy} onClick={markDone}>
                        Skip
                      </Button>
                    )}
                    <Button
                      variant="primary"
                      size="md"
                      className="flex-1"
                      disabled={busy}
                      onClick={markDone}
                    >
                      {busy ? 'Saving…' : s.step === 'post' ? "Done, it's posted" : 'Done'}
                    </Button>
                  </div>
                )}
              </section>
            )}
          </li>
        ))}
      </ol>
    </div>
  );
}

const day = (at: string) =>
  new Date(at).toLocaleDateString('en', { month: 'short', day: 'numeric' });

/** A paid test's piece, on its post step: its posts are boosted together, once all are posted (ADR-0090). */
function TestNote({
  test,
  kind,
}: {
  test: NonNullable<Making['test']>;
  kind: Making['piece']['kind'];
}) {
  const said = testSaid(test, kind);
  return (
    <div className="flex flex-col gap-1 rounded-md bg-sunk p-2.5 text-sm">
      <strong className="font-semibold">{said.title}</strong>
      <p className="m-0">{said.text}</p>
      {said.next && <p className="m-0 text-xs text-muted">{said.next}</p>}
    </div>
  );
}

/** The post CMOKit found on the brand's Instagram: its cover, when it went up, a link to it, and the boost. */
function Posted({
  post,
  at,
  line,
  open,
  children,
}: {
  post: { link: string; cover: string | null };
  at: string | null;
  /** In place of where it was found, once it replaced older Reels: when it went up and which. */
  line?: string | null;
  open(url: string): void;
  children?: ReactNode;
}) {
  // Instagram stops serving a cover's address after a while, and the card shows none then.
  const [cover, setCover] = useState(post.cover);
  return (
    <section
      aria-label="Your post"
      className="flex items-center gap-3 rounded-md border border-line bg-surface p-2"
    >
      {cover && (
        <img
          src={cover}
          alt=""
          onError={() => setCover(null)}
          className="h-20 w-[45px] shrink-0 rounded object-cover"
        />
      )}
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <p className="m-0 text-sm">
          {line ?? `Found on your Instagram${at ? `, posted ${day(at)}` : ''}.`}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => open(post.link)}>Open</Button>
        </div>
        {children}
      </div>
    </section>
  );
}

/** The Reels a post replaced that Instagram did not delete: that they are still up, and a button to each. */
function StillUp({
  said,
  open,
}: {
  said: NonNullable<ReturnType<typeof stillUpSaid>>;
  open: (url: string) => void;
}) {
  return (
    <div className="flex flex-col gap-2">
      <Notice tone="error">{said.text}</Notice>
      {said.open.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {said.open.map((o) => (
            <Button key={o.link} variant="outline" onClick={() => open(o.link)}>
              {o.label}
            </Button>
          ))}
        </div>
      )}
    </div>
  );
}

/** A step's mark in the list: done, the one to do now, or still to come. */
function Mark({ mark }: { mark: 'done' | 'next' | 'todo' }) {
  const label = { done: 'Done', next: 'Now', todo: 'To do' }[mark];
  const look = {
    done: 'bg-accent text-on-accent',
    next: 'border-2 border-accent',
    todo: 'border border-line',
  }[mark];
  return (
    <span
      role="img"
      aria-label={label}
      className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-xs ${look}`}
    >
      {mark === 'done' ? '✓' : ''}
    </span>
  );
}

/**
 * The clips step, one beat at a time: arrows and the strip go between beats, the tag says how its clip is
 * got or that it is ready, the frame shows what it shows in large type, or plays its clip where CMOKit
 * keeps one, and one button gets it: Upload it, or Got it, which goes on to the next beat still to get.
 */
function Clips({
  beats,
  busy,
  got,
  open,
  upload,
}: {
  beats: MakeBeat[];
  busy: boolean;
  /** Marks a beat's clip got, and answers whether it was. */
  got: (beat: number) => Promise<boolean>;
  open(url: string): void;
  upload?: string | undefined;
}) {
  const ready = beats.map((b) => b.ready);
  const [at, setAt] = useState(() => firstToGet(ready));
  // A clip CMOKit keeps plays here, and its Open saves it to the phone.
  const kept = useContext(PlaysContext);
  const shown = Math.min(at, beats.length - 1);
  const beat = beats[shown];
  if (!beat) return null;
  const link = beat.open;
  const change = beat.change;
  const plays = !!link && !!kept[link];
  const gotIt = async () => {
    if (await got(beat.beat)) setAt(nextToGet(ready.with(shown, true), shown));
  };
  return (
    <section
      aria-label={`Beat ${beat.beat}`}
      className="flex flex-col gap-3 rounded-md border border-line p-3"
    >
      <BeatNav at={shown} count={beats.length} go={setAt} />
      <Strip thumbs={stripOf(ready, shown)} go={setAt} />
      {beat.ready ? <Tag kind="ready" /> : beat.how === 'screen' && <Tag kind="screen" />}
      {plays && link ? (
        <div className="self-center">
          <Player link={link} label={beat.need} open={open} big />
        </div>
      ) : (
        <Frame need={beat.need} />
      )}
      {beat.upload && upload && !beat.ready && (
        <Button variant="primary" size="md" onClick={() => open(`${upload}&beat=${beat.beat}`)}>
          Upload it
        </Button>
      )}
      {!beat.ready && !beat.upload && (
        <Button variant="primary" size="md" disabled={busy} onClick={() => void gotIt()}>
          Got it
        </Button>
      )}
      {link && (
        <Button size="md" onClick={() => open(link)}>
          {plays ? 'Save video' : 'Open'}
        </Button>
      )}
      {beat.ready && change && (
        <Button size="md" onClick={() => open(change)}>
          Upload a new one
        </Button>
      )}
      <p className="m-0 text-center text-sm text-muted">{beat.does}</p>
    </section>
  );
}

/** Record again, on the voiceover step once it is recorded: the upload page's voiceover card. */
function Again({ open }: { open: () => void }) {
  return (
    <div>
      <Button onClick={open}>Record again</Button>
    </div>
  );
}

/**
 * The render step: Make it while there is no video, or Make it again once the clips, text or voice
 * changed or it failed, after the button that redoes the clip or voiceover that failed it; while it
 * is being made, that the person can leave and what comes next; once it
 * is made, nothing more, as the post step shows the video.
 */
function Render({
  render,
  busy,
  then,
  make,
  open,
}: {
  render: MakeRender;
  busy: boolean;
  then: string[];
  make(): void;
  open: (url: string) => void;
}) {
  if (render.status === 'queued' || render.status === 'rendering') {
    return (
      <div className="flex flex-col gap-2">
        <div
          role="progressbar"
          aria-label="Making the video"
          className="h-1.5 overflow-hidden rounded-full bg-sunk"
        >
          <div className="h-full w-1/3 animate-pulse rounded-full bg-accent" />
        </div>
        <p role="status" className="m-0 text-sm text-muted">
          {WAITING}
        </p>
        {then.length > 0 && (
          <div className="flex flex-col gap-1">
            <p className="m-0 text-xs font-medium text-muted">Then:</p>
            <ul aria-label="Then" className="m-0 flex flex-col gap-0.5 pl-5 text-sm">
              {then.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </div>
        )}
      </div>
    );
  }
  if (render.status === 'ready') return null;
  const again = (
    <Button variant="primary" size="md" disabled={busy || !render.can} onClick={make}>
      {render.status === 'none' ? 'Make it' : 'Make it again'}
    </Button>
  );
  // A clip or the voiceover that could not be read is redone first, on its own card.
  const { redo } = render;
  if (!redo) return again;
  return (
    <div className="flex flex-col gap-2">
      <Button size="md" disabled={busy} onClick={() => open(redo.open)}>
        {redo.label}
      </Button>
      {again}
    </div>
  );
}

/** A video's name on the card: its hook's text, after the hook's number when there are several. */
const labelOf = (render: MakeRender, video: MakeRender['videos'][number]) =>
  `${render.videos.length > 1 ? `Hook ${video.hook}: ` : ''}${video.text ?? 'Your Reel'}`;

/**
 * The post step of a Reel CMOKit made: each hook's video playing, with Post to Instagram once Instagram
 * is connected, and Save video; then Change, and Finish in Edits with its steps, what to paste, and
 * Done once it is posted from Edits. While a post is under way it says so in place of Post to Instagram.
 */
function Videos({
  render,
  making,
  busy,
  open,
  post,
  change,
  posted,
}: {
  render: MakeRender;
  making: Making;
  busy: boolean;
  open(url: string): void;
  post(hook: number): void;
  change(): void;
  /** Done once it is posted from Edits, on the post step only. */
  posted?: (() => void) | undefined;
}) {
  const [edits, setEdits] = useState(false);
  const plays = useContext(PlaysContext);
  const sending = making.posting?.status === 'queued' || making.posting?.status === 'posting';
  // On a posted Reel, the new video replaces the one on Instagram, unless a running boost uses it.
  const replace = replaceSaid(making);
  return (
    <div className="flex flex-col gap-3">
      {replace?.boosted && <Notice tone="error">{replace.boosted}</Notice>}
      {making.posting?.status === 'failed' && (
        <Notice tone="error">
          {making.posting.error ?? 'Something went wrong while posting it.'}
        </Notice>
      )}
      {replace && !replace.boosted && <p className="m-0 text-sm text-muted">{replace.line}</p>}
      <ul aria-label="Videos" className="m-0 flex list-none flex-col gap-2 p-0">
        {render.videos.map((video) => {
          const label = labelOf(render, video);
          return (
            <li
              key={video.hook}
              aria-label={label}
              className="flex flex-col gap-2 rounded-md border border-line px-3 py-2"
            >
              {plays[video.link] ? (
                <Player link={video.link} label={label} big open={open} />
              ) : (
                <p className="m-0 text-sm [overflow-wrap:anywhere]">{label}</p>
              )}
              {sending && making.posting?.hook === video.hook && (
                <p role="status" className="m-0 text-sm text-muted">
                  Posting it now…
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                {making.instagram && !sending && postsHere(making) && !replace?.boosted && (
                  <Button variant="primary" disabled={busy} onClick={() => post(video.hook)}>
                    {replace ? 'Replace on Instagram' : 'Post to Instagram'}
                  </Button>
                )}
                <Button onClick={() => open(video.link)}>Save video</Button>
              </div>
            </li>
          );
        })}
      </ul>
      <div className="flex flex-wrap gap-2">
        {making.change && postsHere(making) && (
          <Button variant="outline" disabled={busy || sending} onClick={change}>
            Change
          </Button>
        )}
        <Button variant="outline" aria-expanded={edits} onClick={() => setEdits(!edits)}>
          Finish in Edits
        </Button>
      </div>
      {edits && (
        <div className="flex flex-col gap-2">
          <ol aria-label="Finish in Edits" className="m-0 flex flex-col gap-1 pl-5 text-sm">
            {render.edits.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ol>
          {render.items.map((item, i) => (
            <Item key={`${item.label}-${i}`} item={item} open={open} />
          ))}
          {posted && postsHere(making) && making.piece.status !== 'posted' && (
            <Button variant="primary" size="md" disabled={busy || sending} onClick={posted}>
              {busy ? 'Saving…' : "Done, it's posted"}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * Change, on a Reel CMOKit made: each beat's on-screen text and clip, and the voiceover, each with the
 * upload page's card that changes it; once any changed since the video was made, or it failed, Make it
 * again; and Back to the steps.
 */
function Change({
  change,
  render,
  does,
  busy,
  open,
  make,
  back,
}: {
  change: MakeChange;
  render: MakeRender;
  does: string;
  busy: boolean;
  open(url: string): void;
  make(): void;
  back(): void;
}) {
  const plays = useContext(PlaysContext);
  return (
    <div className="flex flex-col gap-3">
      <section aria-label="Clips" className="flex flex-col gap-2">
        <h3 className="m-0 text-sm font-semibold">Clips</h3>
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {change.beats.map((beat) => (
            <li
              key={beat.beat}
              aria-label={`Beat ${beat.beat}`}
              className="flex flex-col gap-2 rounded-md border border-line px-3 py-2"
            >
              {beat.text !== null && (
                <div className="flex items-center gap-2">
                  <p className="m-0 min-w-0 flex-1 text-sm [overflow-wrap:anywhere]">
                    <span className="text-muted">{beat.beat} · On screen: </span>
                    {beat.text}
                  </p>
                  {beat.change && <Button onClick={() => open(beat.change!)}>Change</Button>}
                </div>
              )}
              {beat.clip && (
                <div className="flex flex-col gap-2">
                  {plays[beat.clip] && (
                    <Player link={beat.clip} label={`Beat ${beat.beat}`} open={open} />
                  )}
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm text-muted">{beat.beat} ·</span>
                    {!plays[beat.clip] && (
                      <Button onClick={() => open(beat.clip!)}>Open the clip</Button>
                    )}
                    {beat.change && (
                      <Button onClick={() => open(beat.change!)}>Upload a new one</Button>
                    )}
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      </section>
      {change.voice && (
        <section aria-label="Said over it" className="flex flex-col gap-2">
          <h3 className="m-0 text-sm font-semibold">Said over it</h3>
          <div className="flex flex-wrap gap-2">
            {change.voice.link && (
              <Button onClick={() => open(change.voice!.link!)}>Play your recording</Button>
            )}
            {change.voice.change && (
              <Button onClick={() => open(change.voice!.change!)}>Record again</Button>
            )}
          </div>
        </section>
      )}
      {(render.status === 'stale' || render.status === 'failed') && (
        <>
          <p className="m-0 text-sm">{does}</p>
          <Button variant="primary" size="md" disabled={busy || !render.can} onClick={make}>
            Make it again
          </Button>
        </>
      )}
      <Button variant="outline" size="md" disabled={busy} onClick={back}>
        Back
      </Button>
    </div>
  );
}

/**
 * Post to Instagram: the video, the caption, which Change edits in place, the account it posts to and
 * that anyone can see it, and Post now, the person's tap that posts it (ADR-0028); Back returns.
 */
function PostIt({
  video,
  label,
  instagram,
  caption,
  replace,
  busy,
  said,
  save,
  post,
  back,
  open,
}: {
  video: MakeRender['videos'][number];
  label: string;
  instagram: string;
  caption: string | null;
  /** On a posted Reel, what Replace now does and what the Reels it replaces lose; null to post it. */
  replace: ReturnType<typeof replaceSaid>;
  busy: boolean;
  said: ReactNode;
  save(text: string): Promise<Outcome | null>;
  post(): void;
  back(): void;
  open(url: string): void;
}) {
  const plays = useContext(PlaysContext);
  const [editing, setEditing] = useState<string | null>(null);
  return (
    <section
      aria-label={replace ? 'Replace on Instagram' : 'Post to Instagram'}
      className="flex flex-col gap-3"
    >
      <h3 className="m-0 text-base font-semibold">
        {replace ? 'Replace on Instagram' : 'Post to Instagram'}
      </h3>
      {plays[video.link] ? (
        <Player link={video.link} label={label} open={open} />
      ) : (
        <p className="m-0 text-sm [overflow-wrap:anywhere]">{label}</p>
      )}
      <Caption
        caption={caption}
        editable={!replace}
        busy={busy}
        editing={editing}
        setEditing={setEditing}
        save={save}
      />
      {replace ? (
        <div className="flex flex-col gap-1 rounded-md border border-line p-2.5 text-sm">
          <p className="m-0">{replace.does}</p>
          <ul className="m-0 flex flex-col gap-1 pl-5">
            {replace.loses.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="m-0 text-sm">Posts to {handleOf(instagram)} now, where anyone can see it.</p>
      )}
      <p className="m-0 text-xs text-muted">
        Posts the video as made. To add Instagram's music, use Finish in Edits.
      </p>
      {said}
      <Button
        variant="primary"
        size="md"
        disabled={busy || editing !== null || !caption}
        onClick={post}
      >
        {replace ? 'Replace now' : 'Post now'}
      </Button>
      <Button variant="outline" size="md" disabled={busy} onClick={back}>
        Back
      </Button>
    </section>
  );
}

/** The caption Post to Instagram posts with: shown, with Change where it can be changed, or edited in place. */
function Caption({
  caption,
  editable,
  busy,
  editing,
  setEditing,
  save,
}: {
  caption: string | null;
  /** Whether Change shows: not on a replace, which posts the caption approved. */
  editable: boolean;
  busy: boolean;
  /** The caption as edited, or null while it is shown. */
  editing: string | null;
  setEditing: (text: string | null) => void;
  save: (text: string) => Promise<Outcome | null>;
}) {
  const [told, setTold] = useState<Outcome | null>(null);
  return editing === null ? (
    <div className="flex flex-col gap-1">
      <p className="m-0 text-xs font-medium text-muted">Caption</p>
      <div className="flex items-start gap-2">
        <p className="m-0 min-w-0 flex-1 whitespace-pre-wrap text-sm [overflow-wrap:anywhere]">
          {caption ?? ''}
        </p>
        {editable && (
          <Button
            disabled={busy}
            onClick={() => {
              setTold(null);
              setEditing(caption ?? '');
            }}
          >
            Change
          </Button>
        )}
      </div>
    </div>
  ) : (
    <form
      aria-label="Change the caption"
      className="flex flex-col gap-1.5"
      onSubmit={(event) => {
        event.preventDefault();
        void save(editing).then((failed) => {
          setTold(failed);
          if (!failed) setEditing(null);
        });
      }}
    >
      <Label htmlFor="post-caption" className="text-xs font-medium text-muted">
        Caption
      </Label>
      <Textarea
        id="post-caption"
        value={editing}
        rows={5}
        maxLength={CAPTION_MAX}
        disabled={busy}
        onChange={(event) => setEditing(event.currentTarget.value)}
      />
      {told && (
        <Notice tone={told.tone} onDismiss={() => setTold(null)}>
          {told.text}
        </Notice>
      )}
      <div className="flex gap-2">
        <Button type="submit" variant="primary" className="flex-1" disabled={busy}>
          {busy ? 'Saving…' : 'Save'}
        </Button>
        <Button
          variant="outline"
          className="flex-1"
          disabled={busy}
          onClick={() => {
            setTold(null);
            setEditing(null);
          }}
        >
          Cancel
        </Button>
      </div>
    </form>
  );
}

function Item({ item, open }: { item: MakeItem; open(url: string): void }) {
  // A page to open with nothing to read beside it is the button itself, named by its label.
  if (item.open && item.copy === undefined && item.text === undefined) {
    return (
      <Button variant="outline" size="md" onClick={() => open(item.open!)}>
        {item.label}
      </Button>
    );
  }
  if (item.copy !== undefined) {
    return (
      <div className="flex flex-col gap-1">
        <p className="m-0 text-xs font-medium text-muted">
          {item.label}
          {item.text ? ` · ${item.text}` : ''}
        </p>
        <CopyBlock text={item.copy} whole />
      </div>
    );
  }
  return (
    <div className="flex items-center gap-2 text-sm">
      <p className="m-0 min-w-0 flex-1 [overflow-wrap:anywhere]">
        <span className="text-muted">{item.label}: </span>
        {item.text}
      </p>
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
