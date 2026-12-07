// A piece's upload page (ADR-0059): one card for each beat that needs a clip, and one for a Reel's
// voiceover, swiped or stepped through in any order, with where the person is and what is ready over
// them. Each beat's card has its one instruction and one button. A clip of any size up to the largest
// kept is sent to the server in parts so a long 4K clip goes through; the voiceover is recorded here
// from the script or chosen as a file. Each file lands on the piece the moment it is sent, and the
// make card in Claude shows the beat ready. The card shown is kept in the page's link, so a link can
// open on a beat and a reload comes back to it. Edit the text changes a beat's on-screen text or the
// script, and saving it is the person's approval of that change. Ask Claude keeps the person's place and
// question on the piece for Claude to answer in the chat, and the page shows what changed when they come back to it.
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { UploadView } from '../../src/pages.ts';
import { Button, buttonVariants } from '../ui/button.tsx';
import { Notice } from '../ui/notice.tsx';
import { cn } from '../ui/cn.ts';

type Uploads = Pick<UploadView, 'piece' | 'beats' | 'voice' | 'left'>;
type Target = { beat: number } | { voice: true };

/** The type a file is sent as when the phone gives none, from its ending. */
const BY_ENDING: Record<string, string> = {
  mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm',
  m4a: 'audio/mp4', aac: 'audio/aac', mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', weba: 'audio/webm',
};
/** The recordings a browser can make, best first: a phone's own, then the rest. */
const RECORDINGS = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm', 'audio/ogg'];
/** How many times a part is sent before the upload stops. */
const TRIES = 3;

const size = (bytes: number): string => bytes >= 1024 ** 3 ? `${(bytes / 1024 ** 3).toFixed(1)} GB` : `${Math.max(1, Math.round(bytes / 1024 ** 2))} MB`;

/** Why an upload stopped, as the person reads it. */
class Stopped extends Error {}

async function call<T>(path: string, init: RequestInit): Promise<T> {
  let answer: Response;
  try {
    answer = await fetch(path, { ...init, credentials: 'same-origin' });
  } catch {
    throw new Stopped('The connection dropped. Check your signal and choose the file again.');
  }
  const body = await answer.json().catch(() => ({})) as { error?: string };
  if (answer.status === 401) throw new Stopped('You were signed out. Reload this page to sign in, then choose the file again.');
  if (!answer.ok) throw new Stopped(body.error ?? 'Something went wrong on our side. Choose the file again.');
  return body as T;
}

/** Sends one file in parts, as the server asks, and answers what the piece now has. */
async function send(view: UploadView, target: Target, file: Blob, progress: (sent: number) => void): Promise<Uploads> {
  const type = file.type || BY_ENDING[(file as File).name?.split('.').pop()?.toLowerCase() ?? ''] || '';
  const started = await call<{ key: string; upload: string; part: number }>('/upload/start', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ b: view.brand.slug, p: view.piece.id, ...target, type, size: file.size }),
  });
  const named = { k: started.key, u: started.upload };
  try {
    const parts: { n: number; etag: string }[] = [];
    for (let n = 1, at = 0; at < file.size; n++, at += started.part) {
      const chunk = file.slice(at, at + started.part);
      const query = new URLSearchParams({ ...named, n: String(n) });
      for (let tried = 1; ; tried++) {
        try {
          parts.push(await call<{ n: number; etag: string }>(`/upload/part?${query}`, { method: 'PUT', body: chunk }));
          break;
        } catch (error) {
          if (tried >= TRIES) throw error;
        }
      }
      progress(Math.min(file.size, at + started.part));
    }
    const done = await call<{ uploads: Uploads }>('/upload/done', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...named, parts }),
    });
    return done.uploads;
  } catch (error) {
    // An upload left unfinished is dropped, so its parts are not kept.
    await fetch('/upload/abort', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(named), credentials: 'same-origin' }).catch(() => undefined);
    throw error;
  }
}

/** One file going up: how much is sent, or why it stopped. */
interface Sending { sent: number; total: number }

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
  /** Sends a file, and answers whether it landed. */
  const start = async (file: Blob): Promise<boolean> => {
    setError(null);
    const max = 'voice' in target ? view.maxVoice : view.maxClip;
    const refused = file.size > max ? `That file is ${size(file.size)}; the most it takes is ${size(max)}. Trim it on your phone and choose it again.`
      : file.size < 1 ? 'That file is empty.' : null;
    if (refused) {
      setError(refused);
      return false;
    }
    setSending({ sent: 0, total: file.size });
    try {
      landed(await send(view, target, file, (sent) => setSending({ sent, total: file.size })));
      return true;
    } catch (stopped) {
      setError(stopped instanceof Stopped ? stopped.message : 'Something went wrong on this page. Reload it and choose the file again.');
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
  const ready = (i: number) => i < shown.beats.length ? !!shown.beats[i]!.how : !!shown.voice?.link;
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
      const now = await call<{ uploads: Uploads }>(`/upload/view?${new URLSearchParams({ b: view.brand.slug, p: view.piece.id })}`, { method: 'GET' }).catch(() => null);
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

  const go = (i: number) => {
    const el = track.current;
    if (!el || i < 0 || i >= cards) return;
    setAt(i);
    el.scrollTo({ left: i * el.clientWidth, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  };
  const swiped = () => {
    const el = track.current;
    if (el?.clientWidth) setAt(Math.min(cards - 1, Math.max(0, Math.round(el.scrollLeft / el.clientWidth))));
  };

  return (
    <>
      <p className="mb-1 text-sm text-muted">{view.brand.name ?? view.brand.slug}</p>
      <h1 className="mb-4 font-display text-[1.625rem] leading-tight font-semibold tracking-tight text-balance">{shown.piece.title}</h1>
      {done && <Notice className="mb-4">All set. Go back to Claude to {shown.piece.kind === 'reel' ? 'make the Reel' : 'finish it'}.</Notice>}
      {shown.beats.length === 0 && <p className="mb-4 text-sm text-muted">Every beat of this piece is a card CMOKit makes, so it needs no clips from you.</p>}

      {cards > 0 && (
        <>
          <p className="text-sm font-medium">{at < shown.beats.length ? `Beat ${at + 1} of ${shown.beats.length}` : 'Voiceover'}</p>
          <ol aria-label="Steps" className="m-0 mt-1 flex list-none gap-1 p-0">
            {Array.from({ length: cards }, (_, i) => {
              const name = i < shown.beats.length ? `Beat ${i + 1}` : 'Voiceover';
              return (
                <li key={name} className="flex-1">
                  <button type="button" onClick={() => go(i)} aria-current={i === at ? 'step' : undefined}
                    aria-label={`${name}${ready(i) ? ', ready' : ''}`} className="block w-full cursor-pointer py-2.5">
                    <span className={cn('block h-1.5 rounded-full', ready(i) ? 'bg-accent' : 'bg-sunk', i === at && 'outline-2 outline-offset-2 outline-ink')} />
                  </button>
                </li>
              );
            })}
          </ol>

          <div ref={track} onScroll={swiped}
            className="-mx-4 mt-3 flex snap-x snap-mandatory overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {shown.beats.map((b, i) => (
              <BeatCard key={b.beat} view={view} beat={b} first={i === 0 && screen && !done} hidden={i !== at} left={shown.left?.step === b.beat ? shown.left : null} landed={setShown} />
            ))}
            {shown.voice && <Voice view={view} voice={shown.voice} hidden={at !== shown.beats.length} left={shown.left?.step === 'voice' ? shown.left : null} landed={setShown} />}
          </div>

          <div className="mt-6 flex gap-3">
            <Button variant="outline" size="md" className="flex-1" disabled={at === 0} onClick={() => go(at - 1)}>Back</Button>
            <Button variant="outline" size="md" className="flex-1" disabled={at >= cards - 1} onClick={() => go(at + 1)}>Next</Button>
          </div>
        </>
      )}

      <p className="mt-10 text-sm"><a href="/" className="text-accent underline decoration-1 underline-offset-[.18em]">Your account</a></p>
    </>
  );
}

/** One card in the row: the width of the page, snapping into place, and out of reach while another is shown. */
function Card({ label, hidden, children }: { label: string; hidden: boolean; children: ReactNode }) {
  return (
    <section aria-label={label} inert={hidden} className="w-full shrink-0 snap-center snap-always px-4">
      {children}
    </section>
  );
}

type Left = UploadView['left'];

/**
 * Ask Claude: one box for what is on the person's mind, kept on the piece with the card they are on, so
 * Claude answers it in the chat and links back here. Once kept, the card says so until it is answered.
 */
function AskClaude({ view, target, left, landed }: { view: UploadView; target: Target; left: Left; landed: (uploads: Uploads) => void }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (left && !open) {
    return <Notice className="mt-6">Saved. Go back to Claude, and it will pick up from here.</Notice>;
  }
  if (!open) {
    return (
      <p className="mt-6 text-sm">
        <button type="button" onClick={() => setOpen(true)} className="cursor-pointer text-accent underline decoration-1 underline-offset-[.18em]">Ask Claude</button>
      </p>
    );
  }
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const saved = await call<{ uploads: Uploads }>('/upload/ask', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ b: view.brand.slug, p: view.piece.id, ...target, text }),
      });
      landed(saved.uploads);
      setOpen(false);
      setText('');
    } catch (stopped) {
      setError(stopped instanceof Stopped ? stopped.message : 'Something went wrong on this page. Reload it and try again.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="mt-6">
      <label htmlFor={`ask-${'voice' in target ? 'voice' : target.beat}`} className="text-sm font-medium">What's on your mind?</label>
      <textarea id={`ask-${'voice' in target ? 'voice' : target.beat}`} value={text} onChange={(event) => setText(event.currentTarget.value)} rows={3} maxLength={1000}
        className="mt-1.5 w-full rounded-md border border-line bg-surface px-3 py-2 text-base" />
      <Button variant="primary" size="md" className="mt-3 w-full" disabled={busy || !text.trim()} onClick={save}>Save and go to Claude</Button>
      {error && <Notice tone="error" className="mt-3">{error}</Notice>}
    </div>
  );
}

/**
 * Edit the text: a beat's on-screen text, or the voiceover's script, changed in place. Saving it is the
 * person's approval of that change, so the piece stays approved as it now reads.
 */
function EditText({ view, target, text, landed }: { view: UploadView; target: Target; text: string | null; landed: (uploads: Uploads) => void }) {
  const voice = 'voice' in target;
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(text ?? '');
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const id = `text-${'voice' in target ? 'voice' : target.beat}`;
  if (!open) {
    return (
      <p className="mt-6 text-sm">
        <button type="button" onClick={() => { setDraft(text ?? ''); setSaved(false); setOpen(true); }}
          className="cursor-pointer text-accent underline decoration-1 underline-offset-[.18em]">{voice ? 'Edit the script' : 'Edit the text'}</button>
        {saved && <span className="text-muted"> Saved.</span>}
      </p>
    );
  }
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const done = await call<{ uploads: Uploads }>('/upload/text', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ b: view.brand.slug, p: view.piece.id, ...target, text: draft }),
      });
      landed(done.uploads);
      setSaved(true);
      setOpen(false);
    } catch (stopped) {
      setError(stopped instanceof Stopped ? stopped.message : 'Something went wrong on this page. Reload it and try again.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="mt-6">
      <label htmlFor={id} className="text-sm font-medium">{voice ? 'Script' : 'Text on screen'}</label>
      <textarea id={id} value={draft} onChange={(event) => setDraft(event.currentTarget.value)} rows={voice ? 6 : 3} maxLength={voice ? 3000 : 300}
        className="mt-1.5 w-full rounded-md border border-line bg-surface px-3 py-2 text-base" />
      <div className="mt-3 flex gap-3">
        <Button variant="outline" size="md" className="flex-1" disabled={busy} onClick={() => { setOpen(false); setError(null); }}>Cancel</Button>
        <Button variant="primary" size="md" className="flex-1" disabled={busy || (voice && !draft.trim())} onClick={save}>Save</Button>
      </div>
      {error && <Notice tone="error" className="mt-3">{error}</Notice>}
    </div>
  );
}

/** How to screen record on an iPhone, opened in place. */
function HowToRecord() {
  return (
    <details className="mt-4 text-sm">
      <summary className="cursor-pointer text-accent underline decoration-1 underline-offset-[.18em]">How do I screen record?</summary>
      <ol className="mt-2 list-decimal space-y-1 pl-5 text-muted">
        <li>Swipe down from the top right corner to open Control Center.</li>
        <li>Tap Screen Recording, the dot in a circle, and wait for the countdown.</li>
        <li>Do the beat, then tap the red bar at the top and Stop. It is saved to Photos.</li>
      </ol>
      <p className="mt-2 text-muted">Not in Control Center? Touch and hold an empty space there, tap Add a Control, and add Screen Recording.</p>
    </details>
  );
}

function BeatCard({ view, beat, first, hidden, left, landed }: {
  view: UploadView; beat: UploadView['beats'][number]; first: boolean; hidden: boolean; left: Left; landed: (uploads: Uploads) => void;
}) {
  const { sending, error, start } = useSender(view, { beat: beat.beat }, landed);
  // The clip just sent, to watch back; one sent before shows as a link to it.
  const [preview, setPreview] = useState<string | null>(null);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
  const upload = async (file: File) => {
    if (await start(file)) setPreview(URL.createObjectURL(file));
  };
  return (
    <Card label={`Beat ${beat.beat}`} hidden={hidden}>
      {first && <p className="mb-3 text-sm font-medium">Turn on Do Not Disturb first.</p>}
      <h2 className="font-display text-lg leading-tight font-semibold tracking-tight [overflow-wrap:anywhere] first-letter:uppercase">{beat.need}</h2>
      <p className="mt-2 whitespace-pre-line [overflow-wrap:anywhere]">{beat.does}</p>
      {preview && !sending && <video src={preview} controls playsInline className="mt-4 max-h-80 w-full rounded-md bg-sunk" />}
      {beat.open && !preview && !sending && (
        <p className="mt-4 text-sm"><a href={beat.open} className="text-accent underline decoration-1 underline-offset-[.18em]">Download the clip</a></p>
      )}
      <div className="mt-4">
        {sending ? <Progress sending={sending} /> : (
          <Choose accept="video/*" onFile={upload} primary={!beat.how}>{beat.how ? 'Upload a new one' : 'Upload the recording'}</Choose>
        )}
      </div>
      {error && <Notice tone="error" className="mt-3">{error}</Notice>}
      {beat.screen && <HowToRecord />}
      <EditText view={view} target={{ beat: beat.beat }} text={beat.text} landed={landed} />
      <AskClaude view={view} target={{ beat: beat.beat }} left={left} landed={landed} />
    </Card>
  );
}

/** A file input that looks like a button: on a phone it offers the camera roll, files and the camera. */
function Choose({ accept, onFile, children, primary }: { accept: string; onFile: (file: File) => unknown; children: ReactNode; primary?: boolean }) {
  return (
    <label className={cn(buttonVariants({ variant: primary ? 'primary' : 'outline', size: 'md' }), 'w-full')}>
      {children}
      <input type="file" accept={accept} className="sr-only" onChange={(event) => {
        const file = event.currentTarget.files?.[0];
        event.currentTarget.value = '';
        if (file) onFile(file);
      }} />
    </label>
  );
}

function Progress({ sending }: { sending: Sending }) {
  const share = sending.total ? Math.round((sending.sent / sending.total) * 100) : 0;
  return (
    <div role="status" aria-live="polite">
      <div className="h-2 overflow-hidden rounded-full bg-sunk" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={share}>
        <div className="h-full rounded-full bg-accent transition-[width]" style={{ width: `${share}%` }} />
      </div>
      <p className="mt-1.5 text-sm text-muted">Sending {size(sending.sent)} of {size(sending.total)}. Keep this page open.</p>
    </div>
  );
}

/** A Reel's voiceover: recorded here while reading the script, or chosen as a recording made elsewhere. */
function Voice({ view, voice, hidden, left, landed }: {
  view: UploadView; voice: NonNullable<UploadView['voice']>; hidden: boolean; left: Left; landed: (uploads: Uploads) => void;
}) {
  const { sending, error, start } = useSender(view, { voice: true }, landed);
  // Whether this browser records, known only once the page runs, so the server's page matches the first render.
  const [records, setRecords] = useState(false);
  const [recording, setRecording] = useState(false);
  const [take, setTake] = useState<{ blob: Blob; url: string } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  useEffect(() => setRecords(typeof MediaRecorder !== 'undefined' && !!navigator.mediaDevices?.getUserMedia), []);
  useEffect(() => () => { if (take) URL.revokeObjectURL(take.url); }, [take]);

  const record = async () => {
    setProblem(null);
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      return setProblem('This page can\'t use your microphone. Allow it in your browser\'s settings, or record in Voice Memos and choose the file below.');
    }
    const type = RECORDINGS.find((t) => MediaRecorder.isTypeSupported(t));
    const made = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
    const chunks: Blob[] = [];
    made.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
    made.onstop = () => {
      stream.getTracks().forEach((t) => t.stop());
      const blob = new Blob(chunks, { type: made.mimeType || type || 'audio/mp4' });
      setTake({ blob, url: URL.createObjectURL(blob) });
      setRecording(false);
    };
    made.start(1000);
    recorder.current = made;
    setTake(null);
    setRecording(true);
  };

  const save = async () => {
    // A recording that did not land stays, to save again.
    if (take && await start(take.blob)) setTake(null);
  };

  return (
    <Card label="Voiceover" hidden={hidden}>
      <h2 className="font-display text-lg leading-tight font-semibold tracking-tight">Read this out</h2>
      {voice.script
        ? <blockquote className="mt-3 rounded-lg bg-sunk p-4 whitespace-pre-wrap">{voice.script}</blockquote>
        : <p className="mt-3 text-sm text-muted">The piece has no script yet. Ask Claude for the hand-off, then read it here.</p>}
      {voice.link && !take && !sending && (
        <p className="mt-4 text-sm">
          <a href={voice.link} className="text-accent underline decoration-1 underline-offset-[.18em]">Download your recording</a>
          {voice.at ? <span className="text-muted">, saved {voice.at.slice(0, 10)}</span> : null}
        </p>
      )}
      <div className="mt-4 space-y-3">
        {sending ? <Progress sending={sending} /> : take ? (
          <>
            <audio controls src={take.url} className="w-full" />
            <Button variant="primary" size="md" className="w-full" onClick={save}>Save this recording</Button>
            <Button variant="ghost" size="md" className="w-full" onClick={record}>Record again</Button>
          </>
        ) : recording ? (
          <Button variant="danger" size="md" className="w-full" onClick={() => recorder.current?.stop()}>
            <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-problem" aria-hidden="true" />Stop recording
          </Button>
        ) : (
          <>
            {records && <Button variant="primary" size="md" className="w-full" onClick={record}>{voice.link ? 'Record it again' : 'Record the voiceover'}</Button>}
            <Choose accept="audio/*" onFile={start}>{records ? 'Or choose a recording' : 'Choose a recording'}</Choose>
          </>
        )}
      </div>
      {(problem ?? error) && <Notice tone="error" className="mt-3">{problem ?? error}</Notice>}
      {voice.script && <EditText view={view} target={{ voice: true }} text={voice.script} landed={landed} />}
      <AskClaude view={view} target={{ voice: true }} left={left} landed={landed} />
    </Card>
  );
}
