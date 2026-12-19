// The messages card (ADR-0049, ADR-0062): the brand's Instagram inbox, one action per screen. The inbox
// lists each conversation; Review goes through the replies Claude drafted, one at a time; Send sends the
// one on screen, as the brand, and nothing is sent any other way. A reply can be edited in place; one that
// needs Claude's thinking is asked of Claude in the chat. Past Instagram's 24 hours, the reply is there to
// copy into Instagram itself.
import { useState } from 'react';
import { AskInChat } from '../ui/ask-in-chat.tsx';
import { Badge } from '../ui/badge.tsx';
import { Button } from '../ui/button.tsx';
import { CopyBlock } from '../ui/copy-block.tsx';
import { Textarea } from '../ui/input.tsx';
import { Notice } from '../ui/notice.tsx';
import { type Outcome } from '../ui/host.ts';
import {
  MAX,
  ago,
  left,
  length,
  ready,
  sendable,
  shown,
  summary,
  undrafted,
  type Inbox,
  type Thread,
} from './view.ts';

type Screen =
  | { at: 'inbox' }
  | { at: 'thread'; id: string; review: boolean }
  | { at: 'edit'; id: string; review: boolean }
  | { at: 'sent'; to: string };

export function MessagesCard({
  inbox,
  now = Date.now(),
  send,
  save,
  open,
}: {
  inbox: Inbox | null;
  now?: number;
  /** Sends the reply on screen; answers the fresh inbox, or what failed. */
  send(thread: Thread): Promise<{ inbox: Inbox } | { failed: Outcome }>;
  /** Keeps an edited reply; answers the fresh inbox, or what failed. */
  save(thread: Thread, text: string): Promise<{ inbox: Inbox } | { failed: Outcome }>;
  /** Opens the conversation in Instagram. */
  open(thread: Thread): Promise<Outcome | null>;
}) {
  const [screen, setScreen] = useState<Screen>({ at: 'inbox' });
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Outcome | null>(null);
  const [fresh, setFresh] = useState<Inbox | null>(null);
  const current = fresh ?? inbox;

  if (current === null) return <Skeleton />;
  const go = (next: Screen) => {
    setNotice(null);
    setScreen(next);
  };
  const thread = 'id' in screen ? current.threads.find((t) => t.id === screen.id) : undefined;
  const queue = ready(current);

  const run = async (
    act: () => Promise<{ inbox: Inbox } | { failed: Outcome }>,
    then: (inbox: Inbox) => void,
  ) => {
    setBusy(true);
    setNotice(null);
    const answer = await act();
    setBusy(false);
    if ('failed' in answer) return setNotice(answer.failed);
    setFresh(answer.inbox);
    then(answer.inbox);
  };

  const body = (() => {
    if (screen.at === 'sent') {
      const next = queue[0];
      return (
        <div className="flex flex-col gap-3">
          <div className="flex flex-col items-center gap-1 py-4 text-center">
            <h2 className="m-0 font-display text-lg font-semibold tracking-tight">
              Sent to @{screen.to}
            </h2>
            <p className="m-0 text-sm text-muted">
              It shows in @{current.account}'s Instagram inbox too.
            </p>
          </div>
          {next && (
            <Button
              variant="primary"
              size="md"
              onClick={() => go({ at: 'thread', id: next.id, review: true })}
            >
              Next: @{next.with}
            </Button>
          )}
          <Button
            variant={next ? 'ghost' : 'primary'}
            size="md"
            onClick={() => go({ at: 'inbox' })}
          >
            All messages
          </Button>
        </div>
      );
    }
    if (!thread)
      return (
        <Home
          inbox={current}
          now={now}
          pick={(t) => go({ at: 'thread', id: t.id, review: false })}
          review={() => queue[0] && go({ at: 'thread', id: queue[0].id, review: true })}
        />
      );
    if (screen.at === 'edit') {
      return (
        <Edit
          thread={thread}
          busy={busy}
          cancel={() => go({ at: 'thread', id: thread.id, review: screen.review })}
          save={(text) =>
            run(
              () => save(thread, text),
              () => go({ at: 'thread', id: thread.id, review: screen.review }),
            )
          }
        />
      );
    }
    const review = screen.at === 'thread' && screen.review;
    const place = review ? queue.findIndex((t) => t.id === thread.id) : -1;
    const after = place >= 0 ? queue[place + 1] : undefined;
    return (
      <Conversation
        thread={thread}
        now={now}
        busy={busy}
        back={() => go({ at: 'inbox' })}
        position={
          place >= 0
            ? {
                at: place + 1,
                of: queue.length,
                next: after ? () => go({ at: 'thread', id: after.id, review: true }) : undefined,
              }
            : undefined
        }
        edit={() => go({ at: 'edit', id: thread.id, review })}
        skip={() => go(after ? { at: 'thread', id: after.id, review: true } : { at: 'inbox' })}
        send={() =>
          run(
            () => send(thread),
            () => setScreen({ at: 'sent', to: thread.with }),
          )
        }
        open={async () => setNotice(await open(thread))}
      />
    );
  })();

  return (
    <div className="flex flex-col gap-3 p-3 sm:p-4">
      {notice && (
        <Notice tone={notice.tone} onDismiss={() => setNotice(null)}>
          {notice.text}
        </Notice>
      )}
      {body}
    </div>
  );
}

function Home({
  inbox,
  now,
  pick,
  review,
}: {
  inbox: Inbox;
  now: number;
  pick(thread: Thread): void;
  review(): void;
}) {
  const count = ready(inbox).length;
  const waiting = undrafted(inbox);
  return (
    <div className="flex flex-col gap-3">
      <header className="flex flex-col gap-0.5">
        <h2 className="m-0 font-display text-lg font-semibold tracking-tight">
          Instagram messages
        </h2>
        <p className="m-0 text-xs text-muted">{summary(inbox)}</p>
      </header>
      {inbox.threads.length === 0 ? (
        <p className="m-0 rounded-md border border-line bg-surface px-3 py-4 text-sm text-muted">
          No messages yet.
        </p>
      ) : (
        <ul
          aria-label="Conversations"
          className="m-0 flex list-none flex-col divide-y divide-line rounded-md border border-line bg-surface p-0"
        >
          {inbox.threads.map((t) => {
            const last = t.messages.at(-1);
            return (
              <li key={t.id}>
                <button
                  type="button"
                  onClick={() => pick(t)}
                  className="flex w-full cursor-pointer items-center gap-2 px-3 py-2.5 text-left"
                >
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-sm font-medium">@{t.with}</span>
                    <span className="truncate text-xs text-muted">
                      {last ? `${last.from === 'brand' ? 'You: ' : ''}${shown(last)}` : ''}
                    </span>
                  </span>
                  <span className="flex shrink-0 flex-col items-end gap-0.5">
                    <Badge variant={t.state === 'new' ? 'accent' : 'quiet'}>
                      {t.state === 'new' ? 'New' : t.state === 'closed' ? 'Closed' : 'Replied'}
                    </Badge>
                    <span className="text-xs text-muted">
                      {t.state === 'new'
                        ? left(t.closes, now)
                        : t.state === 'closed' && last
                          ? ago(last.at, now)
                          : ''}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {count > 0 && (
        <Button variant="primary" size="md" onClick={review}>
          {count === 1 ? 'Review 1 reply' : `Review ${count} replies`}
        </Button>
      )}
      {waiting.length > 0 && (
        <AskInChat
          to={
            waiting.length === 1
              ? `draft a reply to @${waiting[0]!.with}`
              : 'draft replies to your new messages'
          }
        />
      )}
    </div>
  );
}

function Conversation({
  thread,
  now,
  busy,
  back,
  position,
  edit,
  skip,
  send,
  open,
}: {
  thread: Thread;
  now: number;
  busy: boolean;
  back(): void;
  position?: { at: number; of: number; next?: (() => void) | undefined } | undefined;
  edit(): void;
  skip(): void;
  send(): void;
  open(): void;
}) {
  const remaining = left(thread.closes, now);
  return (
    <div className="flex flex-col gap-3">
      <header className="flex items-center gap-2">
        <Button variant="ghost" size="icon" aria-label="All messages" onClick={back}>
          ‹
        </Button>
        <h2 className="m-0 min-w-0 flex-1 truncate font-display text-lg font-semibold tracking-tight">
          @{thread.with}
        </h2>
        {position && (
          <span className="text-xs text-muted">
            {position.at} of {position.of}
          </span>
        )}
        {position?.next && (
          <Button variant="ghost" size="icon" aria-label="Next reply" onClick={position.next}>
            ›
          </Button>
        )}
      </header>
      <ol aria-label="Messages" className="m-0 flex list-none flex-col gap-1.5 p-0">
        {thread.messages.map((m, i) => (
          <li key={i} className={m.from === 'brand' ? 'flex justify-end' : 'flex'}>
            <span
              className={`max-w-[85%] rounded-2xl px-3 py-2 text-sm [overflow-wrap:anywhere] ${m.from === 'brand' ? 'bg-sunk' : 'border border-line bg-surface'} ${m.text ? '' : 'italic text-muted'}`}
            >
              {shown(m)}
            </span>
          </li>
        ))}
      </ol>
      {thread.state === 'closed' ? (
        <Closed thread={thread} open={open} back={back} />
      ) : thread.state === 'replied' ? (
        <Button variant="primary" size="md" onClick={back}>
          All messages
        </Button>
      ) : !thread.draft ? (
        <AskInChat to={`draft a reply to @${thread.with}`} />
      ) : (
        <div className="flex flex-col gap-2 border-t border-line pt-3">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-xs font-semibold">Your reply</span>
            {remaining && <span className="text-xs text-muted">{remaining} to reply</span>}
          </div>
          {thread.draft.stale && (
            <Notice tone="warning">
              @{thread.with} wrote again since this reply was drafted. Edit it, or ask Claude for a
              new one.
            </Notice>
          )}
          <p className="m-0 self-end rounded-2xl bg-accent px-3 py-2 text-sm text-on-accent whitespace-pre-wrap [overflow-wrap:anywhere]">
            {thread.draft.text}
          </p>
          <button
            type="button"
            onClick={edit}
            disabled={busy}
            className="cursor-pointer self-end text-sm text-accent underline-offset-2 hover:underline"
          >
            Edit
          </button>
          {sendable(thread) && (
            <Button variant="primary" size="md" disabled={busy} onClick={send}>
              {busy ? 'Sending…' : `Send to @${thread.with}`}
            </Button>
          )}
          <Button variant="ghost" size="md" disabled={busy} onClick={skip}>
            Skip for now
          </Button>
          <AskInChat
            to={
              thread.draft.stale ? `draft a new reply to @${thread.with}` : 'write it differently'
            }
          />
        </div>
      )}
    </div>
  );
}

function Closed({ thread, open, back }: { thread: Thread; open(): void; back(): void }) {
  return (
    <div className="flex flex-col gap-2 border-t border-line pt-3">
      <Notice tone="warning">
        The reply window closed. Instagram lets CMOKit reply only within 24 hours of their last
        message.
      </Notice>
      {thread.draft && <CopyBlock text={thread.draft.text} label="Copy reply" />}
      <Button variant="primary" size="md" onClick={open}>
        Reply in Instagram
      </Button>
      <Button variant="ghost" size="md" onClick={back}>
        All messages
      </Button>
    </div>
  );
}

function Edit({
  thread,
  busy,
  save,
  cancel,
}: {
  thread: Thread;
  busy: boolean;
  save(text: string): void;
  cancel(): void;
}) {
  const [text, setText] = useState(thread.draft?.text ?? '');
  const count = length(text.trim());
  const fits = count > 0 && count <= MAX;
  return (
    <form
      aria-label={`Edit the reply to @${thread.with}`}
      className="flex flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (fits) save(text.trim());
      }}
    >
      <h2 className="m-0 font-display text-lg font-semibold tracking-tight">
        Reply to @{thread.with}
      </h2>
      <Textarea
        aria-label="Your reply"
        value={text}
        rows={6}
        disabled={busy}
        onChange={(event) => setText(event.currentTarget.value)}
      />
      <p className={`m-0 self-end text-xs ${count > MAX ? 'text-problem' : 'text-muted'}`}>
        {count.toLocaleString('en')} of {MAX.toLocaleString('en')}
      </p>
      <div className="flex gap-2">
        <Button
          type="submit"
          variant="primary"
          size="md"
          className="flex-1"
          disabled={busy || !fits}
        >
          {busy ? 'Saving…' : 'Save'}
        </Button>
        <Button variant="outline" size="md" className="flex-1" disabled={busy} onClick={cancel}>
          Cancel
        </Button>
      </div>
      <p className="m-0 text-xs text-muted">
        Saving keeps it as your reply. Nothing is sent until you tap Send.
      </p>
    </form>
  );
}

/** A skeleton in the card's shape while the inbox loads, as Claude's guidelines prefer to a spinner. */
function Skeleton() {
  return (
    <div
      className="flex flex-col gap-3 p-3 sm:p-4"
      aria-busy="true"
      aria-label="Loading the messages"
    >
      <div className="h-5 w-40 rounded bg-sunk" />
      <div className="h-3 w-32 rounded bg-sunk" />
      <div className="flex flex-col divide-y divide-line rounded-md border border-line">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-12" />
        ))}
      </div>
    </div>
  );
}
