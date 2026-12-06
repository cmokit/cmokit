// A piece's upload page (ADR-0059): each beat that needs a clip takes one from the person's phone, of
// any size up to the largest kept, sent to the server in parts so a long 4K clip goes through; a Reel
// also takes its voiceover, recorded here from the script or chosen as a file. Each file lands on the
// piece the moment it is sent, and the make card in Claude shows the beat ready.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { UploadView } from '../../src/pages.ts';
import { Badge } from '../ui/badge.tsx';
import { Button, buttonVariants } from '../ui/button.tsx';
import { Notice } from '../ui/notice.tsx';
import { cn } from '../ui/cn.ts';

type Uploads = Pick<UploadView, 'piece' | 'beats' | 'voice'>;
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
  const ready = shown.beats.filter((b) => b.how).length;
  return (
    <>
      <p className="mb-1 text-sm text-muted">{view.brand.name ?? view.brand.slug}</p>
      <h1 className="mb-2 font-display text-[1.625rem] leading-tight font-semibold tracking-tight text-balance">{shown.piece.title}</h1>
      <p className="text-sm text-muted">
        {shown.beats.length
          ? `${ready} of ${shown.beats.length} clips ready. Choose each clip from your phone, any length, up to ${size(view.maxClip)}. Each one lands on the piece as soon as it is sent.`
          : 'Every beat of this piece is a card CMOKit makes, so it needs no clips from you.'}
      </p>

      {shown.beats.length > 0 && (
        <ul aria-label="Clips" className="m-0 mt-6 list-none border-t border-line p-0">
          {shown.beats.map((b) => <BeatRow key={b.beat} view={view} beat={b} landed={setShown} />)}
        </ul>
      )}

      {shown.voice && <Voice view={view} voice={shown.voice} landed={setShown} />}

      <p className="mt-10 text-sm text-muted">When you are done, go back to Claude: the make card shows what is ready.</p>
      <p className="mt-2 text-sm"><a href="/" className="text-accent underline decoration-1 underline-offset-[.18em]">Your account</a></p>
    </>
  );
}

function BeatRow({ view, beat, landed }: { view: UploadView; beat: UploadView['beats'][number]; landed: (uploads: Uploads) => void }) {
  const { sending, error, start } = useSender(view, { beat: beat.beat }, landed);
  return (
    <li className="border-b border-line py-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 [overflow-wrap:anywhere]">
          <p className="text-xs font-semibold tracking-wide text-muted uppercase">Beat {beat.beat}</p>
          <p className="mt-0.5">{beat.need}</p>
        </div>
        <Badge variant={beat.how ? 'accent' : 'quiet'}>{beat.how === 'uploaded' ? 'Uploaded' : beat.how === 'recorded' ? 'Recorded' : 'Needs a clip'}</Badge>
      </div>
      {beat.open && !sending && (
        <p className="mt-2 text-sm"><a href={beat.open} className="text-accent underline decoration-1 underline-offset-[.18em]">Download the clip</a></p>
      )}
      <div className="mt-3">
        {sending ? <Progress sending={sending} /> : (
          <Choose accept="video/*" onFile={start}>{beat.how ? 'Replace the clip' : 'Choose a video'}</Choose>
        )}
      </div>
      {error && <Notice tone="error" className="mt-3">{error}</Notice>}
    </li>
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
function Voice({ view, voice, landed }: { view: UploadView; voice: NonNullable<UploadView['voice']>; landed: (uploads: Uploads) => void }) {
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
    <section className="mt-10 border-t border-line pt-6">
      <div className="flex items-start justify-between gap-3">
        <h2 className="font-display text-lg leading-tight font-semibold tracking-tight">Voiceover</h2>
        <Badge variant={voice.link ? 'accent' : 'quiet'}>{voice.link ? 'Saved' : 'Not yet'}</Badge>
      </div>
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
    </section>
  );
}
