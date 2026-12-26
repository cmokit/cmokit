// A piece's upload page (ADR-0059): one card for each beat that needs a clip, and one for a Reel's
// voiceover, swiped or stepped through in any order, with where the person is and what is ready over
// them. Each beat's card has its one instruction and one button. A clip of any size up to the largest
// kept is sent to the server in parts so a long 4K clip goes through; the voiceover is recorded here
// with the script, read whole or on a teleprompter that practices before a take, or chosen as a file. Each file lands on the piece the moment it is sent, and the
// make card in Claude shows the beat ready. The card shown is kept in the page's link, so a link can
// open on a beat and a reload comes back to it. Edit the text changes a beat's on-screen text or the
// script, and saving it is the person's approval of that change. Ask Claude keeps the person's place and
// question on the piece for Claude to answer in the chat, and the page shows what changed when they come back to it.
import {
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type Ref,
} from 'react';
import type { UploadView } from '../../src/pages.ts';
import { Button, buttonVariants } from '../ui/button.tsx';
import { Notice } from '../ui/notice.tsx';
import { cn } from '../ui/cn.ts';
import {
  SPEED,
  advance,
  beatAt,
  clock,
  filled,
  pace,
  paced,
  speedOf,
  starts,
  timeLeft,
  widths,
  windows,
  type Paced,
  backFrom,
  nextFrom,
  beatStart,
  moveBy,
  takeTime,
  COUNTDOWN,
  SIZE,
  scaled,
  sizeOf,
  tapped,
} from './teleprompter.ts';
import { FAILED, outcome, recordingType } from './recording.ts';
import {
  beatsLower,
  firstRun,
  headOf,
  beatsFor,
  playStretch,
  retakeOf,
  rowOf,
  stretchOf,
  type Heard,
  type Player,
  type Stretch,
} from './retakes.ts';
import { fileSize } from '../../src/size.ts';
import { BeatNav, Frame, Strip, Tag } from '../ui/beat-row.tsx';
import { beatOf, onTo, playable, stepsOf, stripOf, swipedTo } from '../ui/beats.ts';

type Uploads = Pick<UploadView, 'piece' | 'beats' | 'voice' | 'left'>;
type Target = { beat: number } | { voice: true };

/** The type a file is sent as when the phone gives none, from its ending. */
const BY_ENDING: Record<string, string> = {
  mp4: 'video/mp4',
  m4v: 'video/mp4',
  mov: 'video/quicktime',
  webm: 'video/webm',
  m4a: 'audio/mp4',
  aac: 'audio/aac',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  weba: 'audio/webm',
};
/** How many times a part is sent before the upload stops. */
const TRIES = 3;

/** Why an upload stopped, as the person reads it. */
class Stopped extends Error {}

async function call<T>(path: string, init: RequestInit): Promise<T> {
  let answer: Response;
  try {
    answer = await fetch(path, { ...init, credentials: 'same-origin' });
  } catch {
    throw new Stopped('The connection dropped. Check your signal and choose the file again.');
  }
  const body = (await answer.json().catch(() => ({}))) as { error?: string };
  if (answer.status === 401)
    throw new Stopped(
      'You were signed out. Reload this page to sign in, then choose the file again.',
    );
  if (!answer.ok)
    throw new Stopped(body.error ?? 'Something went wrong on our side. Choose the file again.');
  return body as T;
}

/** Sends one file in parts, as the server asks, and answers what the piece now has. */
async function send(
  view: UploadView,
  target: Target,
  file: Blob,
  progress: (sent: number) => void,
  at?: number[],
  beats?: number[],
): Promise<Uploads> {
  const type =
    file.type || BY_ENDING[(file as File).name?.split('.').pop()?.toLowerCase() ?? ''] || '';
  const started = await call<{ key: string; upload: string; part: number }>('/upload/start', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      b: view.brand.slug,
      p: view.piece.id,
      ...target,
      type,
      size: file.size,
    }),
  });
  const named = { k: started.key, u: started.upload };
  try {
    const parts: { n: number; etag: string }[] = [];
    for (let n = 1, at = 0; at < file.size; n++, at += started.part) {
      const chunk = file.slice(at, at + started.part);
      const query = new URLSearchParams({ ...named, n: String(n) });
      for (let tried = 1; ; tried++) {
        try {
          parts.push(
            await call<{ n: number; etag: string }>(`/upload/part?${query}`, {
              method: 'PUT',
              body: chunk,
            }),
          );
          break;
        } catch (error) {
          if (tried >= TRIES) throw error;
        }
      }
      progress(Math.min(file.size, at + started.part));
    }
    const done = await call<{ uploads: Uploads }>('/upload/done', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        ...named,
        parts,
        ...(at ? { starts: at } : {}),
        ...(beats ? { beats } : {}),
      }),
    });
    return done.uploads;
  } catch (error) {
    // An upload left unfinished is dropped, so its parts are not kept.
    await fetch('/upload/abort', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(named),
      credentials: 'same-origin',
    }).catch(() => undefined);
    throw error;
  }
}

/** One file going up: how much is sent, or why it stopped. */
interface Sending {
  sent: number;
  total: number;
}

function useSender(view: UploadView, target: Target, landed: (uploads: Uploads) => void) {
  const [sending, setSending] = useState<Sending | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Leaving the page while a file goes up would stop it, so the browser asks first.
  useEffect(() => {
    if (!sending) return;
    const stay = (event: BeforeUnloadEvent) => event.preventDefault();
    addEventListener('beforeunload', stay);
    return () => removeEventListener('beforeunload', stay);
  }, [!!sending]);
  /**
   * Sends a file, with where each beat starts in it for a take read to the beats, and, for a take of
   * some beats, which they are; answers whether it landed.
   */
  const start = async (file: Blob, at?: number[], beats?: number[]): Promise<boolean> => {
    setError(null);
    const max = 'voice' in target ? view.maxVoice : view.maxClip;
    const refused =
      file.size > max
        ? `That file is ${fileSize(file.size)}; the most it takes is ${fileSize(max)}. Trim it on your phone and choose it again.`
        : file.size < 1
          ? 'That file is empty.'
          : null;
    if (refused) {
      setError(refused);
      return false;
    }
    setSending({ sent: 0, total: file.size });
    try {
      landed(
        await send(view, target, file, (sent) => setSending({ sent, total: file.size }), at, beats),
      );
      return true;
    } catch (stopped) {
      setError(
        stopped instanceof Stopped
          ? stopped.message
          : 'Something went wrong on this page. Reload it and choose the file again.',
      );
      return false;
    } finally {
      setSending(null);
    }
  };
  return { sending, error, start };
}

export function UploadPage({ view }: { view: UploadView }) {
  const [shown, setShown] = useState<Uploads>(view);
  const [at, setAt] = useState(view.at);
  const track = useRef<HTMLDivElement>(null);
  const cards = shown.beats.length + (shown.voice ? 1 : 0);
  const ready = (i: number) =>
    i < shown.beats.length ? !!shown.beats[i]!.how : !!shown.voice?.link;
  const done = cards > 0 && Array.from({ length: cards }, (_, i) => ready(i)).every(Boolean);
  const screen = shown.beats.some((b) => b.screen);

  // The page opens on the card its link names: the server rendered the first, so it moves there first thing.
  useLayoutEffect(() => {
    const el = track.current;
    if (el && view.at) el.scrollLeft = view.at * el.clientWidth;
  }, []);
  // Coming back from Claude, the page shows what changed there, such as a clip CMOKit recorded.
  useEffect(() => {
    const back = async () => {
      if (document.visibilityState !== 'visible') return;
      const now = await call<{ uploads: Uploads }>(
        `/upload/view?${new URLSearchParams({ b: view.brand.slug, p: view.piece.id })}`,
        { method: 'GET' },
      ).catch(() => null);
      if (now) setShown(now.uploads);
    };
    document.addEventListener('visibilitychange', back);
    return () => document.removeEventListener('visibilitychange', back);
  }, []);
  // The card shown is kept in the link, so a reload, or coming back from Claude, opens on it.
  useEffect(() => {
    const url = new URL(location.href);
    url.searchParams.delete('beat');
    url.searchParams.delete('step');
    if (at < shown.beats.length) url.searchParams.set('beat', String(shown.beats[at]!.beat));
    else if (shown.voice) url.searchParams.set('step', 'voice');
    history.replaceState(history.state, '', url);
  }, [at]);

  // The card an arrow or a tap is going to, until the row gets there.
  const going = useRef<number | null>(null);
  const go = (i: number) => {
    const el = track.current;
    if (!el || i < 0 || i >= cards) return;
    going.current = i;
    setAt(i);
    el.scrollTo({
      left: i * el.clientWidth,
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    });
  };
  const swiped = (ended = false) => {
    const el = track.current;
    if (!el?.clientWidth) return;
    const now = swipedTo(el.scrollLeft, el.clientWidth, cards, going.current, ended);
    going.current = now.going;
    setAt(now.at);
  };

  return (
    <>
      <div className="mb-4 flex flex-wrap items-baseline gap-x-1.5 text-sm text-muted">
        <span>{view.brand.name ?? view.brand.slug}</span>
        <span aria-hidden="true">·</span>
        <h1 className="m-0 text-sm font-normal [overflow-wrap:anywhere]">{shown.piece.title}</h1>
      </div>
      {done && (
        <Notice className="mb-4">
          All set. Go back to Claude to{' '}
          {shown.piece.kind === 'reel' ? 'make the Reel' : 'finish it'}.
        </Notice>
      )}
      {shown.beats.length === 0 && (
        <p className="mb-4 text-sm text-muted">
          Every beat of this piece is a card CMOKit makes, so it needs no clips from you.
        </p>
      )}

      {cards > 0 && (
        <>
          <div className="flex flex-col gap-3.5">
            <BeatNav
              at={at}
              count={cards}
              line={at < shown.beats.length ? beatOf(at, shown.beats.length) : 'Voiceover'}
              go={go}
            />
            <Strip
              thumbs={stripOf(
                Array.from({ length: cards }, (_, i) => ready(i)),
                at,
                !!shown.voice,
              )}
              go={go}
            />
          </div>

          <div
            ref={track}
            onScroll={() => swiped()}
            onScrollEnd={() => swiped(true)}
            className="-mx-4 mt-3 flex snap-x snap-mandatory overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {shown.beats.map((b, i) => (
              <BeatCard
                key={b.beat}
                view={view}
                beat={b}
                index={i}
                count={shown.beats.length}
                voice={!!shown.voice}
                go={go}
                first={i === 0 && screen && !done}
                hidden={i !== at}
                left={shown.left?.step === b.beat ? shown.left : null}
                landed={setShown}
              />
            ))}
            {shown.voice && (
              <Voice
                view={view}
                voice={shown.voice}
                hidden={at !== shown.beats.length}
                left={shown.left?.step === 'voice' ? shown.left : null}
                landed={setShown}
              />
            )}
          </div>
        </>
      )}

      <p className="mt-10 text-sm">
        <a href="/" className="text-accent underline decoration-1 underline-offset-[.18em]">
          Your account
        </a>
      </p>
    </>
  );
}

/** One card in the row: the width of the page, snapping into place, and out of reach while another is shown. */
function Card({
  label,
  hidden,
  children,
}: {
  label: string;
  hidden: boolean;
  children: ReactNode;
}) {
  return (
    <section
      aria-label={label}
      inert={hidden}
      className="w-full shrink-0 snap-center snap-always px-4"
    >
      {children}
    </section>
  );
}

type Left = UploadView['left'];

/**
 * Ask Claude: one box for what is on the person's mind, kept on the piece with the card they are on, so
 * Claude answers it in the chat and links back here. Once kept, the card says so until it is answered.
 */
function AskClaude({
  view,
  target,
  left,
  landed,
  shown,
  close,
}: {
  view: UploadView;
  target: Target;
  left: Left;
  landed: (uploads: Uploads) => void;
  /** Whether its box is open, where a row of links opens it; it shows its own link otherwise. */
  shown?: boolean;
  close?: () => void;
}) {
  const [opened, setOpen] = useState(false);
  const open = shown ?? opened;
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (left && !open) {
    return (
      <Notice className="mt-6">Saved. Go back to Claude, and it will pick up from here.</Notice>
    );
  }
  if (!open && shown !== undefined) return null;
  if (!open) {
    return (
      <p className="mt-6 text-sm">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="cursor-pointer text-accent underline decoration-1 underline-offset-[.18em]"
        >
          Ask Claude
        </button>
      </p>
    );
  }
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const saved = await call<{ uploads: Uploads }>('/upload/ask', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ b: view.brand.slug, p: view.piece.id, ...target, text }),
      });
      landed(saved.uploads);
      setOpen(false);
      close?.();
      setText('');
    } catch (stopped) {
      setError(
        stopped instanceof Stopped
          ? stopped.message
          : 'Something went wrong on this page. Reload it and try again.',
      );
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="mt-6">
      <label
        htmlFor={`ask-${'voice' in target ? 'voice' : target.beat}`}
        className="text-sm font-medium"
      >
        What's on your mind?
      </label>
      <textarea
        id={`ask-${'voice' in target ? 'voice' : target.beat}`}
        value={text}
        onChange={(event) => setText(event.currentTarget.value)}
        rows={3}
        maxLength={1000}
        className="mt-1.5 w-full rounded-md border border-line bg-surface px-3 py-2 text-base"
      />
      <Button
        variant="primary"
        size="md"
        className="mt-3 w-full"
        disabled={busy || !text.trim()}
        onClick={save}
      >
        Save and go to Claude
      </Button>
      {error && (
        <Notice tone="error" className="mt-3">
          {error}
        </Notice>
      )}
    </div>
  );
}

/**
 * Edit the text: a beat's on-screen text, or the voiceover's script, changed in place. Saving it is the
 * person's approval of that change, so the piece stays approved as it now reads.
 */
function EditText({
  view,
  target,
  text,
  landed,
  shown,
  close,
}: {
  view: UploadView;
  target: Target;
  text: string | null;
  landed: (uploads: Uploads) => void;
  /** Whether its box is open, where a row of links opens it; it shows its own link otherwise. */
  shown?: boolean;
  close?: () => void;
}) {
  const voice = 'voice' in target;
  const [opened, setOpen] = useState(false);
  const open = shown ?? opened;
  const [draft, setDraft] = useState(text ?? '');
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const id = `text-${'voice' in target ? 'voice' : target.beat}`;
  // Opened from a row of links, it starts from the text as it is now.
  const [was, setWas] = useState(shown);
  if (shown !== was) {
    setWas(shown);
    if (shown) {
      setDraft(text ?? '');
      setSaved(false);
    }
  }
  if (!open && shown !== undefined)
    return saved ? <p className="mt-3 text-center text-sm text-muted">Saved.</p> : null;
  if (!open) {
    return (
      <p className="mt-6 text-sm">
        <button
          type="button"
          onClick={() => {
            setDraft(text ?? '');
            setSaved(false);
            setOpen(true);
          }}
          className="cursor-pointer text-accent underline decoration-1 underline-offset-[.18em]"
        >
          {voice ? 'Edit the script' : 'Edit the text'}
        </button>
        {saved && <span className="text-muted"> Saved.</span>}
      </p>
    );
  }
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const done = await call<{ uploads: Uploads }>('/upload/text', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ b: view.brand.slug, p: view.piece.id, ...target, text: draft }),
      });
      landed(done.uploads);
      setSaved(true);
      setOpen(false);
      close?.();
    } catch (stopped) {
      setError(
        stopped instanceof Stopped
          ? stopped.message
          : 'Something went wrong on this page. Reload it and try again.',
      );
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="mt-6">
      <label htmlFor={id} className="text-sm font-medium">
        {voice ? 'Script' : 'Text on screen'}
      </label>
      <textarea
        id={id}
        value={draft}
        onChange={(event) => setDraft(event.currentTarget.value)}
        rows={voice ? 6 : 3}
        maxLength={voice ? 3000 : 300}
        className="mt-1.5 w-full rounded-md border border-line bg-surface px-3 py-2 text-base"
      />
      <div className="mt-3 flex gap-3">
        <Button
          variant="outline"
          size="md"
          className="flex-1"
          disabled={busy}
          onClick={() => {
            setOpen(false);
            close?.();
            setError(null);
          }}
        >
          Cancel
        </Button>
        <Button
          variant="primary"
          size="md"
          className="flex-1"
          disabled={busy || (voice && !draft.trim())}
          onClick={save}
        >
          Save
        </Button>
      </div>
      {error && (
        <Notice tone="error" className="mt-3">
          {error}
        </Notice>
      )}
    </div>
  );
}

/** How to screen record on an iPhone, opened in place from the row of links. */
function HowToRecord() {
  return (
    <section className="mt-3 text-sm" aria-label="How to record">
      <ol className="list-decimal space-y-1 pl-5 text-muted">
        <li>Swipe down from the top right corner to open Control Center.</li>
        <li>Tap Screen Recording, the dot in a circle, and wait for the countdown.</li>
        <li>Do the beat, then tap the red bar at the top and Stop. It is saved to Photos.</li>
      </ol>
      <p className="mt-2 text-muted">
        Not in Control Center? Touch and hold an empty space there, tap Add a Control, and add
        Screen Recording.
      </p>
    </section>
  );
}

/** A link in the row under a beat's button, which opens what it names below the row. */
function RowLink({
  open,
  onClick,
  children,
}: {
  open: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-expanded={open}
      onClick={onClick}
      className="cursor-pointer text-accent underline decoration-1 underline-offset-[.18em]"
    >
      {children}
    </button>
  );
}

/** The quiet row of links under a beat's button, a dot between each. */
function Row({ children }: { children: ReactNode[] }) {
  const links = children.filter(Boolean);
  return (
    <p className="mt-4 text-center text-sm text-muted">
      {links.map((link, i) => (
        <span key={i}>
          {i > 0 && <span aria-hidden="true"> · </span>}
          {link}
        </span>
      ))}
    </p>
  );
}

/**
 * One beat's card, as the person records it: a tag for how its clip is got, the frame with what it
 * shows in large type, the steps, and Upload the recording; once its clip is in, the clip in the frame,
 * what comes next and its button, and Record it again. How to record, Edit text and Ask Claude are one
 * quiet row of links, each opening below it.
 */
function BeatCard({
  view,
  beat,
  index,
  count,
  voice,
  go,
  first,
  hidden,
  left,
  landed,
}: {
  view: UploadView;
  beat: UploadView['beats'][number];
  /** Where the card is in the row, from 0, of how many beats, and whether the voiceover comes after. */
  index: number;
  count: number;
  voice: boolean;
  go: (to: number) => void;
  first: boolean;
  hidden: boolean;
  left: Left;
  landed: (uploads: Uploads) => void;
}) {
  const { sending, error, start } = useSender(view, { beat: beat.beat }, landed);
  // The clip just sent, to watch back; one sent before plays from its link.
  const [preview, setPreview] = useState<string | null>(null);
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview);
    },
    [preview],
  );
  const upload = async (file: File) => {
    if (await start(file)) setPreview(URL.createObjectURL(file));
  };
  const uploaded = !!beat.how || !!preview;
  const clip = preview ?? (beat.open ? playable(beat.open) : null);
  const next = onTo(index, count, voice);
  const button = sending ? (
    <Progress sending={sending} />
  ) : uploaded ? (
    next && (
      <Button variant="primary" size="md" className="w-full" onClick={() => go(index + 1)}>
        {next.button}
      </Button>
    )
  ) : (
    <Choose accept="video/*" onFile={upload} primary>
      Upload the recording
    </Choose>
  );
  return (
    <Card label={`Beat ${beat.beat}`} hidden={hidden}>
      <div className="flex flex-col gap-3.5">
        {uploaded ? (
          <Got need={beat.need} clip={clip} line={sending ? null : (next?.line ?? null)} />
        ) : (
          <ToGet beat={beat} first={first} />
        )}
        {button}
      </div>
      {error && (
        <Notice tone="error" className="mt-3">
          {error}
        </Notice>
      )}
      <BeatLinks
        view={view}
        beat={beat}
        left={left}
        landed={landed}
        again={
          uploaded &&
          !sending && (
            <Choose accept="video/*" onFile={upload} link>
              Record it again
            </Choose>
          )
        }
      />
    </Card>
  );
}

/** A beat still to record: Do Not Disturb on the first, how it is got, what it shows, and its steps. */
function ToGet({ beat, first }: { beat: UploadView['beats'][number]; first: boolean }) {
  const steps = stepsOf(beat.does, beat.screen);
  return (
    <>
      {first && (
        <p className="m-0 text-center text-sm font-medium">Turn on Do Not Disturb first.</p>
      )}
      {beat.screen && <Tag kind="screen" />}
      <Frame need={beat.need} big />
      {steps.length > 1 ? (
        <ol className="m-0 flex list-decimal flex-col gap-1.5 pl-[22px] leading-snug [overflow-wrap:anywhere]">
          {steps.map((step, i) => (
            <li key={i}>{step}</li>
          ))}
        </ol>
      ) : (
        steps[0] && <p className="m-0 leading-snug [overflow-wrap:anywhere]">{steps[0]}</p>
      )}
    </>
  );
}

/** A beat whose clip is in: Uploaded, the clip playing in the frame, and what comes next. */
function Got({ need, clip, line }: { need: string; clip: string | null; line: string | null }) {
  return (
    <>
      <Tag kind="ready" done="Uploaded" />
      <Frame need={need} big>
        {clip ? (
          <video
            src={clip}
            controls
            playsInline
            preload="metadata"
            aria-label={`Your clip of ${need}`}
            className="h-full w-full bg-ink object-contain"
          />
        ) : undefined}
      </Frame>
      {line && <p className="m-0 text-center">{line}</p>}
    </>
  );
}

/** The quiet row of links under a beat's button, and what each opens below it. */
function BeatLinks({
  view,
  beat,
  left,
  landed,
  again,
}: {
  view: UploadView;
  beat: UploadView['beats'][number];
  left: Left;
  landed: (uploads: Uploads) => void;
  /** Record it again, once the beat's clip is in. */
  again: ReactNode;
}) {
  const [panel, setPanel] = useState<'how' | 'edit' | 'ask' | null>(null);
  const toggle = (to: 'how' | 'edit' | 'ask') => setPanel(panel === to ? null : to);
  const close = () => setPanel(null);
  return (
    <>
      <Row>
        {[
          again,
          !again && beat.screen && (
            <RowLink key="how" open={panel === 'how'} onClick={() => toggle('how')}>
              How to record
            </RowLink>
          ),
          <RowLink key="edit" open={panel === 'edit'} onClick={() => toggle('edit')}>
            Edit text
          </RowLink>,
          !left && (
            <RowLink key="ask" open={panel === 'ask'} onClick={() => toggle('ask')}>
              Ask Claude
            </RowLink>
          ),
        ]}
      </Row>
      {panel === 'how' && <HowToRecord />}
      <EditText
        view={view}
        target={{ beat: beat.beat }}
        text={beat.text}
        landed={landed}
        shown={panel === 'edit'}
        close={close}
      />
      <AskClaude
        view={view}
        target={{ beat: beat.beat }}
        left={left}
        landed={landed}
        shown={panel === 'ask'}
        close={close}
      />
    </>
  );
}

/** A file input that looks like a button, or a link: on a phone it offers the camera roll, files and the camera. */
function Choose({
  accept,
  onFile,
  children,
  primary,
  link,
}: {
  accept: string;
  onFile: (file: File) => unknown;
  children: ReactNode;
  primary?: boolean;
  link?: boolean;
}) {
  return (
    // Relative, so the hidden input stays inside its card: placed against the page, a card out of view
    // would widen the page past the phone's screen, and the phone would zoom out to fit it.
    <label
      className={
        link
          ? 'relative cursor-pointer text-accent underline decoration-1 underline-offset-[.18em] focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-focus'
          : cn(
              buttonVariants({ variant: primary ? 'primary' : 'outline', size: 'md' }),
              'relative w-full',
            )
      }
    >
      {children}
      <input
        type="file"
        accept={accept}
        className="sr-only"
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = '';
          if (file) onFile(file);
        }}
      />
    </label>
  );
}

function Progress({ sending }: { sending: Sending }) {
  const share = sending.total ? Math.round((sending.sent / sending.total) * 100) : 0;
  return (
    <div role="status" aria-live="polite">
      <div
        className="h-2 overflow-hidden rounded-full bg-sunk"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={share}
      >
        <div
          className="h-full rounded-full bg-accent transition-[width]"
          style={{ width: `${share}%` }}
        />
      </div>
      <p className="mt-1.5 text-sm text-muted">
        Sending {fileSize(sending.sent)} of {fileSize(sending.total)}. Keep this page open.
      </p>
    </div>
  );
}

/**
 * Where the voiceover's card is: reading the whole script, practicing with the teleprompter (nothing is
 * recorded), done practicing, counting down to a take, or recording one while the teleprompter scrolls.
 */
type Phase = 'read' | 'practice' | 'practiced' | 'countdown' | 'recording';

/** What the teleprompter's controls do to it: go back, go on, start over, or go to a beat. */
interface Steer {
  back(): void;
  next(): void;
  restart(): void;
  /** Goes to a beat, by its number from 0; only a teleprompter read to the beats has them. */
  go?(beat: number): void;
}

/** The teleprompter's ink and paper, the same in light and dark so the band reads as a teleprompter's. */
const PROMPTER = 'bg-[#1f1c18] text-[#f2efe8]';
const FADE = 'bg-[#1f1c18]/70';

/**
 * A Reel's voiceover: read the whole script, practice it with the teleprompter, then record it while the
 * teleprompter scrolls, or choose a recording made elsewhere. Practice records nothing; a take starts
 * after a 3, 2, 1 countdown, at the speed practiced, and is listened back before it is saved.
 */
function Voice({
  view,
  voice,
  hidden,
  left,
  landed,
}: {
  view: UploadView;
  voice: NonNullable<UploadView['voice']>;
  hidden: boolean;
  left: Left;
  landed: (uploads: Uploads) => void;
}) {
  const { sending, error, start } = useSender(view, { voice: true }, landed);
  // Whether this browser records, known only once the page runs, so the server's page matches the first render.
  const [records, setRecords] = useState(false);
  const [phase, setPhase] = useState<Phase>('read');
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<number>(SPEED.normal);
  // The text's size, kept from practice to the take.
  const [textSize, setTextSize] = useState<number>(SIZE.normal);
  // Practice counting down to play, 3, 2, 1, and whether it has played since it opened.
  const [starting, setStarting] = useState<number | null>(null);
  const [started, setStarted] = useState(false);
  // Each practice and each take starts the teleprompter from the top.
  const [round, setRound] = useState(0);
  const [count, setCount] = useState(3);
  const [seconds, setSeconds] = useState(0);
  // A take, with how long it ran and, read to the beats, when each beat's line came to the band.
  const [take, setTake] = useState<{
    blob: Blob;
    url: string;
    length: number;
    starts: number[] | null;
  } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  // Where the voiceover is put together beat by beat (ADR-0091): the beats this take records, none for all of it.
  const by = voice.byBeat;
  const [only, setOnly] = useState<number[] | null>(null);
  const retake = retakeOf(by?.heard, voice.beats, only, speedOf(speed) / 100);
  // One player for the list's beats, the end of the beat before as the person gets ready, and the take
  // then the beat after it: one element, so a phone lets it play once the person has tapped.
  const player = useRef<Player | null>(null);
  useEffect(() => () => player.current?.pause(), []);
  const [rolling, setRolling] = useState<number | null>(null);
  const [playingBeat, setPlayingBeat] = useState<number | null>(null);
  const [using, setUsing] = useState(false);
  const recorder = useRef<MediaRecorder | null>(null);
  // Whether the person stopped the take under way, rather than the microphone stopping it.
  const stopped = useRef(false);
  const mic = useRef<MediaStream | null>(null);
  // When the take started, and when each beat's line came to the band since, in seconds.
  const began = useRef(0);
  const marks = useRef<number[]>([]);
  // A take paused: since when, and how long its earlier pauses held it, in milliseconds.
  const [held, setHeld] = useState(false);
  const pausedAt = useRef<number | null>(null);
  const heldFor = useRef(0);
  const steer = useRef<Steer>(null);
  /** How long the take has run, leaving out its pauses, in seconds. */
  const taken = () => takeTime(performance.now(), began.current, heldFor.current, pausedAt.current);
  useEffect(
    () =>
      setRecords(typeof MediaRecorder !== 'undefined' && !!navigator.mediaDevices?.getUserMedia),
    [],
  );
  useEffect(
    () => () => {
      if (take) URL.revokeObjectURL(take.url);
    },
    [take],
  );
  useEffect(() => () => mic.current?.getTracks().forEach((t) => t.stop()), []);
  // Swiping to another card pauses a practice.
  useEffect(() => {
    if (!hidden) return;
    setPlaying(false);
    setStarting(null);
  }, [hidden]);

  const release = () => {
    mic.current?.getTracks().forEach((t) => t.stop());
    mic.current = null;
  };

  /** Plays a stretch of a recording on the one player, muted until it is to be heard. */
  const sound = (stretch: Stretch, muted = false) => {
    player.current = playStretch(player.current, stretch, muted, () => setPlayingBeat(null));
  };
  const quiet = () => {
    player.current?.pause();
    setPlayingBeat(null);
  };

  /** A beat on the list, played where the voiceover has it, or stopped. */
  const listen = (h: Heard) => {
    const stretch = stretchOf(h.play);
    if (playingBeat === h.beat || !stretch) return quiet();
    setPlayingBeat(h.beat);
    sound(stretch);
  };

  // Practice opens with the teleprompter at the start, still until the person presses Play: of the beats
  // to record, or of all of them.
  const practice = (which: number[] | null = only) => {
    setOnly(which);
    setRound((r) => r + 1);
    setPhase('practice');
    setPlaying(false);
    setStarting(null);
    setStarted(false);
  };

  // Play counts down 3, 2, 1 first, so the person is ready when the teleprompter moves.
  const play = () => setStarting(COUNTDOWN);
  useEffect(() => {
    if (starting === null) return undefined;
    const timer = setTimeout(() => {
      if (starting > 1) {
        setStarting(starting - 1);
      } else {
        setStarting(null);
        setStarted(true);
        setPlaying(true);
      }
    }, 1000);
    return () => clearTimeout(timer);
  }, [starting]);

  /** Asks for the microphone first, so the countdown starts only once the page can record. */
  const record = async () => {
    setProblem(null);
    // The end of the beat before, started muted inside the tap so a phone lets it play once the countdown starts.
    const roll = retake?.before ?? null;
    setRolling(roll?.beat ?? null);
    if (roll) sound(roll.stretch, true);
    try {
      mic.current = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      return setProblem(
        "This page can't use your microphone. Allow it in your browser's settings, or record in Voice Memos and choose the file.",
      );
    }
    setTake(null);
    setRound((r) => r + 1);
    setCount(COUNTDOWN);
    setPhase('countdown');
    // Heard from its start as the countdown starts; it ends before recording does.
    if (roll) sound(roll.stretch);
  };

  useEffect(() => {
    if (phase !== 'countdown') return;
    const timer = setInterval(() => setCount((c) => c - 1), 1000);
    return () => clearInterval(timer);
  }, [phase]);

  useEffect(() => {
    if (phase !== 'countdown' || count > 0 || !mic.current) return;
    const stream = mic.current;
    const type = recordingType((t) => MediaRecorder.isTypeSupported(t));
    const made = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
    const chunks: Blob[] = [];
    let failed = false;
    made.ondataavailable = (event) => {
      if (event.data.size) chunks.push(event.data);
    };
    made.onerror = () => {
      failed = true;
      if (made.state !== 'inactive') made.stop();
    };
    made.onstop = () => {
      release();
      const blob = new Blob(chunks, { type: made.mimeType || type || 'audio/mp4' });
      const { keep, problem } = outcome({ size: blob.size, failed, stopped: stopped.current });
      setProblem(problem);
      const length = taken();
      if (keep)
        setTake({
          blob,
          url: URL.createObjectURL(blob),
          length,
          starts: beats && marks.current.length === beats.length ? marks.current : null,
        });
      setPhase('practiced');
    };
    // The take is gathered whole when it stops, with no timeslice: WebKit drops a recording's end when it
    // stops while a timeslice's data is being fetched (https://bugs.webkit.org/show_bug.cgi?id=328266).
    stopped.current = false;
    player.current?.pause();
    made.start();
    began.current = performance.now();
    marks.current = [];
    pausedAt.current = null;
    heldFor.current = 0;
    setHeld(false);
    recorder.current = made;
    setSeconds(0);
    setPhase('recording');
  }, [phase, count]);

  useEffect(() => {
    if (phase !== 'recording') return;
    const timer = setInterval(
      () =>
        setSeconds(takeTime(performance.now(), began.current, heldFor.current, pausedAt.current)),
      250,
    );
    return () => clearInterval(timer);
  }, [phase]);

  const stop = () => {
    stopped.current = true;
    recorder.current?.stop();
  };

  // Pause holds the take and the teleprompter together; Resume carries both on from there.
  const hold = (on: boolean) => {
    const made = recorder.current;
    if (!made || made.state === 'inactive') return;
    if (on && made.state === 'recording') {
      made.pause();
      pausedAt.current = performance.now();
    } else if (!on && made.state === 'paused') {
      made.resume();
      if (pausedAt.current !== null) heldFor.current += performance.now() - pausedAt.current;
      pausedAt.current = null;
    }
    setSeconds(taken());
    setHeld(on);
  };

  const cancel = () => {
    release();
    setPhase('practiced');
  };

  const save = async () => {
    setProblem(null);
    // A recording that did not land stays, to save again.
    if (take && (await start(take.blob, take.starts ?? undefined, only ?? undefined))) {
      setTake(null);
      setOnly(null);
      setPhase('read');
    }
  };

  const prompting = phase !== 'read';
  const taking = phase === 'countdown' || phase === 'recording';
  // Where every beat has a spoken line and seconds, the teleprompter keeps to the beats, at the person's speed.
  const beats = beatsFor(voice.beats, only, speed);
  const turn = (on: boolean) => {
    setPlaying(false);
    setStarting(null);
    setStarted(false);
    if (on) {
      setRound((r) => r + 1);
      setPhase('practice');
    } else setPhase('read');
  };

  // What runs the teleprompter now, practice or a take, and what a tap on its text does to it.
  const running = (phase === 'recording' && !held) || (phase === 'practice' && playing);
  const tap = () => {
    const does = tapped({
      practicing: phase === 'practice',
      recording: phase === 'recording',
      counting: phase === 'countdown' || starting !== null,
      running,
    });
    if (does === 'pause') {
      if (phase === 'recording') hold(true);
      else setPlaying(false);
    } else if (does === 'play') {
      if (phase === 'recording') hold(false);
      else play();
    }
  };
  // Paused under way, rather than not yet started: the teleprompter says how to carry on.
  const stilled =
    (phase === 'practice' && started && !playing && starting === null) ||
    (phase === 'recording' && held);
  const counting = phase === 'countdown' ? count : starting;

  /** Takes another Reel's newer recording of the lines this one shares with it. */
  const takeNewer = async () => {
    setUsing(true);
    setProblem(null);
    try {
      const done = await call<{ uploads: Uploads }>('/upload/use', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ b: view.brand.slug, p: view.piece.id }),
      });
      landed(done.uploads);
    } catch (failure) {
      setProblem(failure instanceof Stopped ? failure.message : FAILED);
    } finally {
      setUsing(false);
    }
  };

  // A take the browser can't play back is not kept.
  const broken = () => {
    setTake(null);
    setProblem(FAILED);
  };

  const body = (): ReactNode => {
    if (sending) return <Progress sending={sending} />;
    if (take) {
      return (
        <>
          <h2 className="font-display text-lg leading-tight font-semibold tracking-tight">
            Play your recording
          </h2>
          <audio
            controls
            src={take.url}
            onError={broken}
            onEnded={() => {
              if (retake?.after) sound(retake.after.stretch);
            }}
            className="mt-3 w-full"
          />
          {take.starts && !retake && <Starts at={take.starts} length={take.length} />}
          {retake?.after && (
            <p className="mt-2 text-sm text-muted">
              {`Plays ${retake.named}, then on into beat ${retake.after.beat}${retake.after.from ? ` from ${retake.after.from}` : ''}, as the video will sound.`}
            </p>
          )}
          <div className="mt-4 space-y-3">
            <Button variant="primary" size="md" className="w-full" onClick={save}>
              {retake ? `Save ${retake.named}` : 'Save this recording'}
            </Button>
            <Button variant="ghost" size="md" className="w-full" onClick={record}>
              Record again
            </Button>
          </div>
        </>
      );
    }
    if (!voice.script) {
      return (
        <>
          <h2 className="font-display text-lg leading-tight font-semibold tracking-tight">
            Read it through
          </h2>
          <p className="mt-3 text-sm text-muted">
            The piece has no script yet. Ask Claude for the hand-off, then read it here.
          </p>
          <div className="mt-4">
            <Choose accept="audio/*" onFile={start}>
              Choose a recording
            </Choose>
          </div>
        </>
      );
    }
    if (phase === 'read' && by && voice.beats) {
      const head = headOf(by.heard, by.record);
      const run = firstRun(by.record);
      const own = by.heard.some((h) => h.state === 'recorded' || h.state === 'shared');
      return (
        <>
          <h2 className="font-display text-lg leading-tight font-semibold tracking-tight">
            {head.title}
          </h2>
          {head.line && <p className="mt-1 text-sm text-muted">{head.line}</p>}
          <ul className="mt-3 divide-y divide-line rounded-lg border border-line">
            {by.heard.map((h) => (
              <li key={h.beat} className="flex min-h-14 items-center gap-3 px-3 py-2">
                <button
                  type="button"
                  aria-label={
                    playingBeat === h.beat ? `Stop beat ${h.beat}` : `Play beat ${h.beat}`
                  }
                  disabled={!h.play}
                  onClick={() => listen(h)}
                  className="flex h-11 w-11 flex-none items-center justify-center rounded-full bg-sunk disabled:opacity-40"
                >
                  {playingBeat === h.beat ? PAUSE : PLAY}
                </button>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold">Beat {h.beat}</span>
                  <span
                    className={cn(
                      'block text-sm',
                      h.state === 'new' || h.state === 'changed' ? 'text-accent' : 'text-muted',
                    )}
                  >
                    {rowOf(h)}
                  </span>
                </span>
                {own &&
                  (h.state === 'new' || h.state === 'changed' ? (
                    <Button variant="primary" size="sm" onClick={() => practice([h.beat])}>
                      {`Record beat ${h.beat}`}
                    </Button>
                  ) : (
                    <Button variant="ghost" size="sm" onClick={() => practice([h.beat])}>
                      Redo
                    </Button>
                  ))}
              </li>
            ))}
          </ul>
          {!own && run.length > 0 && (
            <Button
              variant="primary"
              size="md"
              className="mt-4 w-full"
              onClick={() => practice(run)}
            >
              {`Record ${beatsLower(run)}`}
            </Button>
          )}
          {by.newer && (
            <Button
              variant="outline"
              size="md"
              className="mt-3 w-full"
              disabled={using}
              onClick={() => void takeNewer()}
            >
              {`Use the new recording from ${by.newer.title}`}
            </Button>
          )}
          <p className="mt-3 text-center text-sm">
            <button
              type="button"
              className="text-accent underline decoration-1 underline-offset-[.18em]"
              onClick={() => practice(null)}
            >
              Record the whole voiceover
            </button>
          </p>
        </>
      );
    }
    if (phase === 'read') {
      return (
        <>
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-display text-lg leading-tight font-semibold tracking-tight">
              Read it through
            </h2>
            <Switch on={false} onChange={turn} />
          </div>
          <blockquote className="mt-2 rounded-lg bg-sunk p-4 whitespace-pre-wrap">
            {voice.script}
          </blockquote>
          {voice.link && (
            <p className="mt-4 text-sm">
              <a
                href={voice.link}
                className="text-accent underline decoration-1 underline-offset-[.18em]"
              >
                Download your recording
              </a>
              {voice.at ? (
                <span className="text-muted">, saved {voice.at.slice(0, 10)}</span>
              ) : null}
            </p>
          )}
          <Button
            variant="primary"
            size="md"
            className="mt-4 w-full"
            onClick={() => practice(null)}
          >
            Practice
          </Button>
          <p className="mt-3 text-center text-sm">
            <Choose accept="audio/*" onFile={start} link>
              Choose a recording
            </Choose>
          </p>
        </>
      );
    }
    return (
      <>
        <div className="flex min-h-11 items-center justify-between gap-3">
          {phase === 'practice' ? (
            <span className="rounded-full bg-sunk px-3 py-1 text-sm font-medium">
              Practice, not recording
            </span>
          ) : phase === 'practiced' ? (
            <h2 className="font-display text-lg leading-tight font-semibold tracking-tight">
              Practice done
            </h2>
          ) : (
            <span className="inline-flex items-center gap-2 rounded-full bg-problem-bg px-3 py-1 text-sm font-semibold text-problem">
              <span
                className="h-2.5 w-2.5 animate-pulse rounded-full bg-problem"
                aria-hidden="true"
              />
              {phase === 'countdown'
                ? rolling !== null
                  ? `Playing the end of beat ${rolling}`
                  : 'Get ready'
                : `${held ? 'Paused' : 'Recording'} ${clock(seconds)}`}
            </span>
          )}
          {taking ? (
            <span className="text-sm text-muted">Speed {speed}%</span>
          ) : (
            <Switch on onChange={turn} />
          )}
        </div>
        {beats ? (
          <BeatPrompter
            key={`${taking ? 'take' : 'practice'}-${round}`}
            beats={beats}
            {...(retake ? { place: retake.place } : {})}
            running={running}
            recording={taking}
            count={counting}
            textSize={textSize}
            stilled={stilled}
            onTap={tap}
            onEnd={() => {
              if (phase === 'practice') setPhase('practiced');
            }}
            onBeat={(i) => {
              if (phase === 'recording' && i === marks.current.length) marks.current.push(taken());
            }}
            steer={steer}
          />
        ) : (
          <Prompter
            key={`${taking ? 'take' : 'practice'}-${round}`}
            script={voice.script}
            speed={speed}
            running={running}
            recording={taking}
            count={counting}
            textSize={textSize}
            stilled={stilled}
            onTap={tap}
            onEnd={() => {
              if (phase === 'practice') setPhase('practiced');
            }}
            steer={steer}
          />
        )}
        {phase === 'practice' && (
          <div className="mt-3 space-y-3">
            <div className="flex items-start justify-between px-1">
              <Control
                label="Start over"
                disabled={starting !== null}
                onClick={() => steer.current?.restart()}
              >
                {RESTART}
              </Control>
              <Control
                label="Back"
                disabled={starting !== null}
                onClick={() => steer.current?.back()}
              >
                {BACK}
              </Control>
              {starting !== null ? (
                <Control label="Cancel" main onClick={() => setStarting(null)}>
                  {CANCEL}
                </Control>
              ) : (
                <Control
                  label={playing ? 'Pause' : 'Play'}
                  main
                  onClick={() => (playing ? setPlaying(false) : play())}
                >
                  {playing ? PAUSE : PLAY}
                </Control>
              )}
              <Control
                label="Next"
                disabled={starting !== null}
                onClick={() => steer.current?.next()}
              >
                {NEXT}
              </Control>
            </div>
            <Slider
              name="Speed"
              value={speed}
              range={SPEED}
              fit={speedOf}
              low="Slower"
              high="Faster"
              onChange={setSpeed}
            />
            <Slider
              name="Text size"
              value={textSize}
              range={SIZE}
              fit={sizeOf}
              low="Smaller"
              high="Larger"
              onChange={setTextSize}
            />
          </div>
        )}
        {phase === 'practiced' && (
          <div className="mt-3 space-y-3">
            {records ? (
              <>
                {retake?.matched && (
                  <p className="text-center text-sm text-muted">
                    Record where you recorded the rest, so it sounds the same.
                  </p>
                )}
                <p className="text-center text-sm text-muted">
                  {retake
                    ? `It counts down 3, 2, 1, then follows ${retake.named}.`
                    : `Speed ${speed}%. It counts down 3, 2, 1, then ${beats ? 'follows the beats' : 'scrolls'}.`}
                </p>
                <Button variant="primary" size="md" className="w-full" onClick={record}>
                  <span className="h-2.5 w-2.5 rounded-full bg-on-accent" aria-hidden="true" />
                  {retake ? `Record ${retake.named}` : 'Record the voiceover'}
                </Button>
              </>
            ) : (
              <Choose accept="audio/*" onFile={start} primary>
                Choose a recording
              </Choose>
            )}
            <Button variant="ghost" size="md" className="w-full" onClick={() => practice()}>
              Practice again
            </Button>
          </div>
        )}
        {phase === 'recording' && (
          <div className="mt-3 flex items-start justify-center gap-10">
            <Control
              label={held ? 'Resume' : 'Pause'}
              main
              quiet={!held}
              onClick={() => hold(!held)}
            >
              {held ? PLAY : PAUSE}
            </Control>
            <Control label="Stop recording" main danger onClick={stop}>
              <span className="h-[18px] w-[18px] rounded-[3px] bg-problem-bg" aria-hidden="true" />
            </Control>
          </div>
        )}
        {phase === 'countdown' && rolling !== null && (
          <p className="mt-3 text-center text-sm text-muted">
            {`You hear the end of beat ${rolling} first, so beat ${rolling + 1} picks up where it left off. Recording starts when it stops.`}
          </p>
        )}
        {phase === 'countdown' && (
          <Button
            variant="danger"
            size="md"
            className="mt-3 w-full border-0 bg-problem text-problem-bg hover:bg-problem/90"
            onClick={cancel}
          >
            <span className="h-3 w-3 rounded-sm bg-problem-bg" aria-hidden="true" />
            Cancel
          </Button>
        )}
      </>
    );
  };

  return (
    <Card label="Voiceover" hidden={hidden}>
      {body()}
      {(problem ?? error) && (
        <Notice tone="error" className="mt-3">
          {problem ?? error}
        </Notice>
      )}
      {!prompting && !take && voice.script && (
        <EditText view={view} target={{ voice: true }} text={voice.script} landed={landed} />
      )}
      {!taking && <AskClaude view={view} target={{ voice: true }} left={left} landed={landed} />}
    </Card>
  );
}

const PLAY = (
  <svg aria-hidden="true" width="22" height="22" viewBox="0 0 20 20">
    <path d="M6 3.5v13l11-6.5z" fill="currentColor" />
  </svg>
);
const PAUSE = (
  <svg aria-hidden="true" width="22" height="22" viewBox="0 0 20 20">
    <rect x="4" y="3" width="4" height="14" rx="1" fill="currentColor" />
    <rect x="12" y="3" width="4" height="14" rx="1" fill="currentColor" />
  </svg>
);
const LINE_ICON = {
  width: 22,
  height: 22,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
} as const;
const RESTART = (
  <svg aria-hidden="true" {...LINE_ICON}>
    <path d="M3 12a9 9 0 1 0 3-6.7" />
    <path d="M3 4v5h5" />
  </svg>
);
const BACK = (
  <svg aria-hidden="true" {...LINE_ICON}>
    <path d="M6 5v14" />
    <path d="M19 5 9 12l10 7z" />
  </svg>
);
const NEXT = (
  <svg aria-hidden="true" {...LINE_ICON}>
    <path d="M18 5v14" />
    <path d="M5 5l10 7-10 7z" />
  </svg>
);
const CANCEL = (
  <svg aria-hidden="true" {...LINE_ICON}>
    <path d="M6 6l12 12M18 6 6 18" />
  </svg>
);

/**
 * One of the teleprompter's controls: a round button with its icon, and its name under it. The main one,
 * Play or Pause, is larger and filled; Stop recording is red.
 */
function Control({
  label,
  main,
  quiet,
  danger,
  disabled,
  onClick,
  children,
}: {
  label: string;
  main?: boolean;
  quiet?: boolean;
  danger?: boolean;
  /** Shown but not working, as the other controls are while practice counts down. */
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="flex min-w-16 cursor-pointer flex-col items-center gap-0.5 text-xs text-muted disabled:cursor-default disabled:opacity-40"
    >
      <span
        aria-hidden="true"
        className={cn(
          'flex items-center justify-center rounded-full',
          main ? 'h-15 w-15' : 'h-11 w-11 bg-sunk text-ink',
          main && !quiet && !danger && 'bg-accent text-on-accent hover:bg-accent-strong',
          main && quiet && 'bg-sunk text-ink',
          danger && 'bg-problem text-problem-bg hover:bg-problem/90',
        )}
      >
        {children}
      </span>
      {label}
    </button>
  );
}

/**
 * One of the teleprompter's sliders, in percent: its speed, as a share of the planned pace, from slower
 * to faster, or its text's size, from smaller to larger.
 */
function Slider({
  name,
  value,
  range,
  fit,
  low,
  high,
  onChange,
}: {
  name: string;
  value: number;
  range: { least: number; most: number; step: number };
  /** Where the slider stands for what was asked. */
  fit: (asked: number) => number;
  low: string;
  high: string;
  onChange: (value: number) => void;
}) {
  return (
    <label className="flex flex-1 flex-col gap-0.5">
      <span className="flex justify-between text-sm">
        <span className="font-medium">{name}</span>
        <span className="text-muted">{value}%</span>
      </span>
      <input
        type="range"
        min={range.least}
        max={range.most}
        step={range.step}
        value={value}
        aria-valuetext={`${value}%`}
        onChange={(event) => onChange(fit(Number(event.currentTarget.value)))}
        className="h-8 w-full cursor-pointer accent-accent"
      />
      <span aria-hidden="true" className="flex justify-between text-xs text-muted">
        <span>{low}</span>
        <span>{high}</span>
      </span>
    </label>
  );
}

/**
 * What lies over the teleprompter's text: a tap anywhere on it to pause or play; and, over it, the
 * count down to playing or recording, or, paused under way, how to carry on.
 */
function Face({
  count,
  stilled,
  running,
  onTap,
}: {
  count: number | null;
  stilled: boolean;
  running: boolean;
  onTap: (() => void) | undefined;
}) {
  return (
    <>
      {onTap && (
        <button
          type="button"
          aria-label={running ? 'Tap the text to pause' : 'Tap the text to play'}
          onClick={onTap}
          className="absolute inset-0 cursor-pointer"
        />
      )}
      {count !== null && count > 0 ? (
        <div
          aria-live="assertive"
          className={cn(
            'pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-1',
            FADE,
          )}
        >
          <span className="font-display text-7xl leading-none font-semibold">{count}</span>
          <span className="font-sans text-[15px] font-medium">Starting in {count}</span>
        </div>
      ) : (
        stilled && (
          <span className="pointer-events-none absolute top-1/2 left-1/2 flex -translate-x-1/2 -translate-y-1/2 items-center gap-2 rounded-full bg-[#f2efe8] px-4 py-2 font-sans text-[15px] font-semibold whitespace-nowrap text-[#1f1c18]">
            {PLAY}
            Paused. Tap to play.
          </span>
        )
      )}
    </>
  );
}

/** Under the teleprompter while it runs: that a tap on the text pauses it. */
const Hint = ({ running }: { running: boolean }) =>
  running ? (
    <p className="m-0 mt-1 text-center text-[13px] text-muted">Tap the text to pause</p>
  ) : null;

/** Where each beat starts in a take read to the beats, under its player: a bar of the beats, each with its number and time. */
function Starts({ at, length }: { at: number[]; length: number }) {
  const shown = starts(at, length);
  return (
    <div className="mt-3 flex flex-col gap-1">
      <span className="text-[13px] font-medium text-muted">Where each beat starts</span>
      <div aria-hidden="true" className="flex gap-[3px]">
        {shown.map((s) => (
          <span
            key={s.beat}
            className={cn('h-[22px] rounded', s.beat % 2 ? 'bg-accent' : 'bg-accent/75')}
            style={{ flex: `${s.share} 1 0` }}
          />
        ))}
      </div>
      <ol className="m-0 flex list-none gap-[3px] p-0 text-xs leading-tight text-muted">
        {shown.map((s) => (
          <li key={s.beat} className="min-w-0" style={{ flex: `${s.share} 1 0` }}>
            <span className="sr-only">Beat </span>
            {s.beat}
            <br />
            <span className="sr-only"> starts at </span>
            {clock(s.at)}
          </li>
        ))}
      </ol>
    </div>
  );
}

/** The Teleprompter switch: off reads the whole script, on shows it a few lines at a time. */
function Switch({ on, onChange }: { on: boolean; onChange: (on: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={() => onChange(!on)}
      className={cn(
        'flex min-h-11 cursor-pointer items-center gap-2 text-sm',
        on ? 'text-ink' : 'text-muted',
      )}
    >
      Teleprompter
      <span
        aria-hidden="true"
        className={cn(
          'flex h-[26px] w-11 items-center rounded-full p-[3px]',
          on ? 'justify-end bg-accent' : 'border border-muted bg-sunk',
        )}
      >
        <span
          className={cn(
            'h-5 w-5 rounded-full',
            on ? 'bg-on-accent' : 'border border-muted bg-surface',
          )}
        />
      </span>
    </button>
  );
}

/**
 * The script beat by beat, kept to the beats' seconds: each beat's line comes to the band as its beat
 * starts, the one before dimmed above and the next dimmed below, with a bar under it for the time left
 * in the beat, and under the teleprompter, the beats as segments of a bar filling as they are read. It
 * pauses with practice, and ends as the last beat does.
 */
export function BeatPrompter({
  beats,
  running,
  recording,
  count,
  textSize = SIZE.normal,
  stilled = false,
  onTap,
  onEnd,
  onBeat,
  steer,
  place = { first: 1, of: beats.length, from: 0 },
}: {
  beats: Paced[];
  /**
   * Where these beats sit in the Reel, for a take of some of them: the first one's number, how many
   * the Reel has, and when the first starts in it, in seconds.
   */
  place?: { first: number; of: number; from: number };
  running: boolean;
  recording: boolean;
  count: number | null;
  /** The text's size, in percent of its usual size. */
  textSize?: number;
  /** Paused under way, so it says how to carry on. */
  stilled?: boolean;
  /** A tap on the text: pauses or plays. */
  onTap?: () => void;
  onEnd: () => void;
  /** Told each beat's number from 0 as its line comes to the band, the first as it starts. */
  onBeat?: (beat: number) => void;
  /** Takes the controls that move the teleprompter: back, next, start over and a beat. */
  steer?: Ref<Steer>;
}) {
  const [at, setAt] = useState(0);
  const now = useRef(0);
  const ended = useRef(onEnd);
  ended.current = onEnd;
  const total = paced(beats);
  const seek = (to: number) => {
    now.current = Math.min(total, Math.max(0, to));
    setAt(now.current);
    if (now.current >= total) ended.current();
  };
  useImperativeHandle(steer, () => ({
    back: () => seek(backFrom(beats, now.current)),
    next: () => seek(nextFrom(beats, now.current)),
    restart: () => seek(0),
    go: (beat) => seek(beatStart(beats, beat)),
  }));
  useEffect(() => {
    if (!running) return;
    let last = performance.now();
    let frame = 0;
    const step = (time: number) => {
      now.current = Math.min(total, now.current + (time - last) / 1000);
      last = time;
      setAt(now.current);
      if (now.current >= total) return ended.current();
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [running, total]);
  const i = beatAt(beats, at);
  const beat = beats[i]!;
  const told = useRef(onBeat);
  told.current = onBeat;
  // Each beat's line, as it comes to the band while the teleprompter runs.
  useEffect(() => {
    if (running) told.current?.(i);
  }, [i, running]);
  const share = widths(beats);
  const fill = filled(beats, at);
  const dim = 'text-[#f2efe8]/30';
  return (
    <>
      <div className="mt-2 flex justify-between text-sm">
        <span className="font-semibold">
          Beat {place.first + i} of {place.of}
        </span>
        <span className="text-muted">
          {clock(place.from + beat.from)} to {clock(place.from + beat.to)}
        </span>
      </div>
      {/*
        The line to say now is always shown whole: its band grows to hold every line of it, and the
        teleprompter grows with it, so a long line is never cut off, however little time its beat has.
        The lines before and after it are only a guide, dimmed, and keep to the room that is left.
      */}
      <div
        className={cn(
          'relative mt-2 flex min-h-[min(26rem,55svh)] flex-col overflow-hidden rounded-lg font-display leading-snug font-semibold',
          PROMPTER,
          recording && 'ring-2 ring-problem',
          stilled && 'text-[#f2efe8]/45',
        )}
        style={{ fontSize: `${scaled(1.5, textSize)}rem` }}
      >
        <div
          aria-hidden="true"
          className={cn(
            'flex h-[7.5rem] flex-none flex-col justify-end overflow-hidden px-5 pb-3.5',
            dim,
          )}
        >
          {i > 0 && <p className="m-0 [overflow-wrap:anywhere]">{beats[i - 1]!.line}</p>}
        </div>
        <div
          aria-live="polite"
          data-band
          className="relative flex min-h-[9.25rem] flex-none flex-col justify-center border-y border-[#f2efe8]/25 px-5 py-3"
        >
          <p className="m-0 [overflow-wrap:anywhere]">{beat.line}</p>
          <span
            aria-hidden="true"
            className="absolute top-1/2 left-1.5 -translate-y-1/2 border-y-[9px] border-l-[9px] border-y-transparent border-l-[#86c2a9]"
          />
          <span
            aria-hidden="true"
            className="absolute bottom-[-1px] left-0 h-[3px] bg-[#86c2a9]"
            style={{ width: `${timeLeft(beats, i, at) * 100}%` }}
          />
        </div>
        <div
          aria-hidden="true"
          className={cn('min-h-12 flex-1 basis-0 overflow-hidden px-5 pt-3.5', dim)}
        >
          {i < beats.length - 1 && (
            <p className="m-0 [overflow-wrap:anywhere]">{beats[i + 1]!.line}</p>
          )}
        </div>
        <Face count={count} stilled={stilled} running={running} onTap={onTap} />
      </div>
      <Hint running={running && !!onTap} />
      <div className="mt-1 flex gap-[3px]">
        {windows(beats).map((_, k) => {
          const bar = (
            <span className="block h-1.5 overflow-hidden rounded-full bg-sunk">
              <span className="block h-full bg-accent" style={{ width: `${fill[k]! * 100}%` }} />
            </span>
          );
          // While practicing, a tap on a beat in the bar goes to it.
          return recording ? (
            <span key={k} aria-hidden="true" className="py-2" style={{ flex: `${share[k]} 1 0` }}>
              {bar}
            </span>
          ) : (
            <button
              key={k}
              type="button"
              aria-label={`Go to beat ${k + 1}`}
              onClick={() => seek(beatStart(beats, k))}
              className="cursor-pointer py-2"
              style={{ flex: `${share[k]} 1 0` }}
            >
              {bar}
            </button>
          );
        })}
      </div>
      <div className="flex justify-between text-[13px] text-muted">
        <span>{clock(at)}</span>
        <span>{clock(total)}</span>
      </div>
    </>
  );
}

/**
 * The script a few lines at a time, scrolling through a band at the chosen speed. Lines outside the band
 * are dimmed; the last line reaches the band as the last word is read, and the scroll stops there.
 */
function Prompter({
  script,
  speed,
  running,
  recording,
  count,
  textSize = SIZE.normal,
  stilled = false,
  onTap,
  onEnd,
  steer,
}: {
  script: string;
  speed: number;
  running: boolean;
  recording: boolean;
  count: number | null;
  /** The text's size, in percent of its usual size. */
  textSize?: number;
  /** Paused under way, so it says how to carry on. */
  stilled?: boolean;
  /** A tap on the text: pauses or plays. */
  onTap?: () => void;
  onEnd: () => void;
  /** Takes the controls that move the script: back or on a line, and start over. */
  steer?: Ref<Steer>;
}) {
  const text = useRef<HTMLDivElement>(null);
  const band = useRef<HTMLDivElement>(null);
  const at = useRef(0);
  const ended = useRef(onEnd);
  ended.current = onEnd;
  // The text starts with its first line in the band, so it moves until its last line is there.
  const reach = () =>
    text.current && band.current
      ? Math.max(0, text.current.offsetHeight - band.current.offsetTop - band.current.offsetHeight)
      : 0;
  const line = () =>
    text.current ? parseFloat(getComputedStyle(text.current).lineHeight) || 0 : 0;
  const place = (to: number) => {
    const distance = reach();
    at.current = moveBy(to, 0, distance);
    if (text.current) text.current.style.transform = `translateY(${-at.current}px)`;
    if (distance > 0 && at.current >= distance) ended.current();
  };
  useImperativeHandle(steer, () => ({
    back: () => place(at.current - line()),
    next: () => place(at.current + line()),
    restart: () => place(0),
  }));
  useEffect(() => {
    const el = text.current;
    const b = band.current;
    if (!running || !el || !b) return;
    let last = performance.now();
    let frame = 0;
    const step = (now: number) => {
      // Measured each frame, as the text's size can change while it runs.
      const distance = Math.max(0, el.offsetHeight - b.offsetTop - b.offsetHeight);
      const perSecond = pace(script, speed, distance);
      at.current = advance(at.current, perSecond, (now - last) / 1000, distance);
      last = now;
      el.style.transform = `translateY(${-at.current}px)`;
      if (at.current >= distance) return ended.current();
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [running, speed, script]);
  return (
    <>
      <div
        className={cn(
          'relative mt-2 h-[min(26rem,55svh)] overflow-hidden rounded-lg',
          PROMPTER,
          recording && 'ring-2 ring-problem',
          stilled && 'text-[#f2efe8]/45',
        )}
      >
        <div
          ref={text}
          className="px-5 pt-[6.5rem] font-display leading-normal font-semibold whitespace-pre-wrap [overflow-wrap:anywhere]"
          style={{ fontSize: `${scaled(1.625, textSize)}rem` }}
        >
          {script}
        </div>
        <div aria-hidden="true" className={cn('absolute inset-x-0 top-0 h-24', FADE)} />
        <div
          ref={band}
          aria-hidden="true"
          className="absolute inset-x-0 top-24 h-24 border-y border-[#f2efe8]/25"
        />
        <div aria-hidden="true" className={cn('absolute inset-x-0 top-48 bottom-0', FADE)} />
        <span
          aria-hidden="true"
          className="absolute top-[8.4rem] left-1.5 border-y-[9px] border-l-[9px] border-y-transparent border-l-[#86c2a9]"
        />
        <Face count={count} stilled={stilled} running={running} onTap={onTap} />
      </div>
      <Hint running={running && !!onTap} />
    </>
  );
}
