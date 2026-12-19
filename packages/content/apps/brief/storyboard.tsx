// The brief card's storyboard (CNT-34): the piece beat by beat, each beat's clip beside its words, so the
// person sees what they are approving as the audience will. Once a brief has been approved, a save that
// changes what the audience sees or hears waits again, and only those changes are asked about: each one
// shows in place with its old words struck and its new words marked, and Approve all approves them at
// once. Flip through shows one change at a time between the beats around it; a beat opens on its own.
import { useContext, type ReactNode } from 'react';
import { Button } from '../ui/button.tsx';
import { Player, PlaysContext } from '../ui/player.tsx';
import { Clamped, type Outcome } from './body.tsx';
import {
  beatHeading,
  beatMedia,
  changeNumber,
  changesHeading,
  changeTitle,
  diff,
  mediaLink,
  partEdit,
  status,
  waiting,
  type Beat,
  type BriefShown,
  type Change,
  type Edit,
} from './view.ts';

/** What the card shows: the storyboard, one change to flip through, or one beat. */
export type View =
  { kind: 'board' } | { kind: 'flip'; at: number } | { kind: 'beat'; beat: number };

/** What the card does for the storyboard's taps. */
export interface Acts {
  busy: boolean;
  /**
   * Approves the changes with these ids, or every change when none are given. at names the spot on the
   * card the tap came from, so what came of it shows beside that button.
   */
  accept(ids: string[] | undefined, at: string): void;
  /** What came of the last tap, shown beside the button it came from: nothing when it came from elsewhere. */
  said(at: string): ReactNode;
  /** Shows another part of the card. */
  go(view: View): void;
  /** Opens a link, as a beat's clip kept elsewhere. */
  open(url: string): void;
}

/** The change on a beat since the last approval, approved or not; null when the beat did not change. */
const changeOn = (shown: BriefShown, beat: number): Change | null =>
  shown.changes?.find((c) => c.beat === beat) ?? null;

/** The change that has a part with this label, as the caption, approved or not. */
const changeWith = (shown: BriefShown, label: string): Change | null =>
  shown.changes?.find((c) => c.label === label || c.with.some((w) => w.label === label)) ?? null;

const accepted = (shown: BriefShown, change: Change) => shown.accepted.includes(change.id);

/** What a beat says, on screen or else out loud. */
const words = (beat: Beat | undefined): string | null => beat?.text ?? beat?.line ?? null;

/** A part's words, with what changed since the last approval struck and marked; plain once that change is approved. */
export function Diffed({ edit, plain }: { edit: Edit; plain?: boolean }) {
  if (plain) return <span>{edit.after ?? ''}</span>;
  const { pre, del, ins, post } = diff(edit.before, edit.after);
  return (
    <span className="[overflow-wrap:anywhere]">
      {pre}
      {del && (
        <>
          <del className="text-muted">{del}</del>
          {ins ? ' ' : ''}
        </>
      )}
      {ins && <ins className="rounded-sm bg-accent/15 px-0.5 no-underline">{ins}</ins>}
      {post}
    </span>
  );
}

/** A change's chip, as "Change 1", or "Part of change 1" on what comes with it. */
export function Chip({ children }: { children: ReactNode }) {
  return (
    <span className="rounded-full bg-accent/15 px-2 text-[11px] font-semibold text-accent-strong">
      {children}
    </span>
  );
}

/** A small link-like tap, for the side actions under the main one. */
function Quiet({
  children,
  onClick,
  disabled,
}: {
  children: ReactNode;
  onClick(): void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="min-h-9 cursor-pointer border-0 bg-transparent p-0 text-[13px] text-accent-strong underline disabled:opacity-50"
    >
      {children}
    </button>
  );
}

/** A change's own approval: Approve just this while it waits, Approved and Undo once it is. */
function OneApproval({ shown, change, acts }: { shown: BriefShown; change: Change; acts: Acts }) {
  if (accepted(shown, change)) {
    return (
      <>
        <p className="m-0 flex items-center gap-1.5 text-[13px] font-semibold text-accent-strong">
          <Tick />
          Approved
          <span className="ml-auto font-normal">
            <Quiet
              disabled={acts.busy}
              onClick={() =>
                acts.accept(
                  shown.accepted.filter((a) => a !== change.id),
                  change.id,
                )
              }
            >
              Undo
            </Quiet>
          </span>
        </p>
        {acts.said(change.id)}
      </>
    );
  }
  return (
    <>
      <p className="m-0 flex justify-end">
        <Quiet
          disabled={acts.busy}
          onClick={() => acts.accept([...shown.accepted, change.id], change.id)}
        >
          Approve just this
        </Quiet>
      </p>
      {acts.said(change.id)}
    </>
  );
}

function Tick() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
      <path
        d="M3 8.5l3.2 3L13 4.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function Chevron() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 16 16"
      aria-hidden="true"
      className="mt-0.5 flex-none text-muted"
    >
      <path
        d="M6 3.5l4.5 4.5L6 12.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** What comes with a change, in a line, as "Comes with it: the caption." */
const comesWith = (change: Change): string | null =>
  change.with.length
    ? `Comes with it: the ${change.with.map((w) => w.label.toLowerCase()).join(' and the ')}.`
    : null;

/** The brief's state in a few short lines: a tick where it is done, a ring where it waits. */
export function StatusGrid({ shown }: { shown: BriefShown }) {
  return (
    <section
      aria-label="Where it stands"
      className="grid grid-cols-2 gap-x-3 gap-y-1.5 rounded-md bg-sunk px-3 py-2.5 text-[13px]"
    >
      {status(shown).map((s) => (
        <p key={s.name} className="m-0 flex min-w-0 items-center gap-1.5">
          {s.ok ? (
            <span className="text-accent-strong">
              <Tick />
            </span>
          ) : (
            <span
              aria-hidden="true"
              className="mx-[3px] h-2 w-2 flex-none rounded-full border border-muted"
            />
          )}
          <span className="font-semibold">{s.name}</span>
          <span className="truncate text-muted">{s.value}</span>
        </p>
      ))}
    </section>
  );
}

/** The changes waiting, numbered, with Flip through and Approve all. */
export function ChangesPanel({ shown, acts }: { shown: BriefShown; acts: Acts }) {
  const left = waiting(shown);
  return (
    <section
      aria-label="Changes"
      className="flex flex-col gap-2.5 rounded-md border border-accent p-3"
    >
      <h2 className="m-0 font-display text-base font-semibold">{changesHeading(left.length)}</h2>
      <ol className="m-0 flex list-none flex-col gap-1.5 p-0">
        {left.map((c, i) => (
          <li key={c.id}>
            <button
              type="button"
              onClick={() => acts.go({ kind: 'flip', at: i })}
              className="flex min-h-9 w-full cursor-pointer items-center gap-2 border-0 bg-transparent p-0 text-left text-sm text-ink"
            >
              <span className="flex h-[22px] w-[22px] flex-none items-center justify-center rounded-full bg-accent/15 text-xs font-semibold text-accent-strong">
                {changeNumber(shown, c)}
              </span>
              <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{changeTitle(c)}</span>
              <Chevron />
            </button>
          </li>
        ))}
      </ol>
      <p className="m-0 text-xs text-muted">
        Not asking you about timing or checks: timing follows the lines, and{' '}
        {shown.brief.flags.length ? 'the checks are in the summary above' : 'the checks passed'}.
      </p>
      <div className="flex gap-2">
        <Button variant="outline" size="md" onClick={() => acts.go({ kind: 'flip', at: 0 })}>
          Flip through
        </Button>
        <Button
          variant="primary"
          size="md"
          className="flex-1"
          disabled={acts.busy}
          onClick={() => acts.accept(undefined, 'changes')}
        >
          {acts.busy ? 'Approving…' : 'Approve all'}
        </Button>
      </div>
      {acts.said('changes')}
    </section>
  );
}

/** A beat's clip as a tile: playing here, a link to open, or none yet. */
function Clip({ beat, acts }: { beat: Beat; acts: Acts }) {
  const plays = useContext(PlaysContext);
  const media = beatMedia(beat);
  if (media && plays[media])
    return (
      <div className="flex-none">
        <Player link={media} label={`Beat ${beat.beat}`} small open={acts.open} />
      </div>
    );
  const link = mediaLink(media);
  const tile =
    'flex aspect-[9/16] w-[90px] flex-none items-center justify-center rounded-md p-2 text-center text-xs';
  // A kept clip not yet signed would ask the person to sign in, so it waits for its signed link.
  if (link && !/\/media\//.test(new URL(link).pathname)) {
    return (
      <button
        type="button"
        aria-label={`Open beat ${beat.beat}'s clip`}
        onClick={() => acts.open(link)}
        className={`${tile} cursor-pointer border border-line bg-sunk text-ink`}
      >
        Open the clip
      </button>
    );
  }
  return (
    <div className={`${tile} border border-dashed border-line text-muted`}>
      {link ? 'Loading' : 'No clip yet'}
    </div>
  );
}

/** The storyboard: the hook, each beat with its clip and words, and the caption, changes in place. */
export function Storyboard({ shown, acts }: { shown: BriefShown; acts: Acts }) {
  const hookChange = shown.changes?.find((c) => c.id === 'hook-1') ?? null;
  const hook = shown.handoff?.hooks[0]?.text ?? null;
  return (
    <section aria-label="Storyboard" className="flex flex-col gap-2.5">
      <h2 className="m-0 text-xs font-semibold text-muted">
        Storyboard · tap a clip to watch, a beat to open
      </h2>
      {hook && (
        <Changed shown={shown} change={hookChange} acts={acts}>
          <p className="m-0 flex items-center gap-1.5 text-xs font-medium text-muted">
            Hook
            {hookChange && !accepted(shown, hookChange) && (
              <Chip>Change {changeNumber(shown, hookChange)}</Chip>
            )}
          </p>
          <p className="m-0 font-medium">
            {hookChange ? <Diffed edit={hookChange} plain={accepted(shown, hookChange)} /> : hook}
          </p>
        </Changed>
      )}
      {shown.beats.map((beat) => {
        const change = changeOn(shown, beat.beat);
        return (
          <Changed key={beat.beat} shown={shown} change={change} acts={acts}>
            <div className="flex items-start gap-3">
              <Clip beat={beat} acts={acts} />
              <button
                type="button"
                aria-label={`Open beat ${beat.beat}`}
                onClick={() => acts.go({ kind: 'beat', beat: beat.beat })}
                className="flex min-h-[100px] min-w-0 flex-1 cursor-pointer items-start gap-2 border-0 bg-transparent p-0 text-left text-sm text-ink"
              >
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="flex flex-wrap items-center gap-1.5 text-xs font-medium text-muted">
                    {beatHeading(beat)}
                    {change && !accepted(shown, change) && (
                      <Chip>Change {changeNumber(shown, change)}</Chip>
                    )}
                  </span>
                  <span>
                    {change ? (
                      <Diffed edit={change} plain={accepted(shown, change)} />
                    ) : (
                      words(beat)
                    )}
                  </span>
                  {change && !accepted(shown, change) && comesWith(change) && (
                    <span className="text-xs text-muted">{comesWith(change)}</span>
                  )}
                </span>
                <Chevron />
              </button>
            </div>
          </Changed>
        );
      })}
    </section>
  );
}

/** A row of the storyboard, outlined while it holds a change, with that change's own approval under it. */
function Changed({
  shown,
  change,
  acts,
  children,
}: {
  shown: BriefShown;
  change: Change | null;
  acts: Acts;
  children: ReactNode;
}) {
  if (!change) return <div className="flex flex-col gap-0.5">{children}</div>;
  return (
    <div
      className={`flex flex-col gap-2 rounded-md border p-2.5 ${accepted(shown, change) ? 'border-line' : 'border-accent'}`}
    >
      {children}
      <OneApproval shown={shown} change={change} acts={acts} />
    </div>
  );
}

/** The caption, with the paragraph that changed struck and marked, and the rest under More. */
export function Caption({ shown }: { shown: BriefShown }) {
  const caption = shown.handoff?.caption;
  if (!caption) return null;
  const change = changeWith(shown, 'Caption');
  const edit = change ? partEdit(change, 'Caption') : null;
  const open = change && edit && !accepted(shown, change);
  return (
    <section
      aria-label="Caption"
      className={`flex flex-col gap-2 rounded-md border p-2.5 text-sm ${open ? 'border-accent' : 'border-line'}`}
    >
      <h2 className="m-0 flex items-center gap-1.5 text-xs font-semibold text-muted">
        Caption
        {open && (
          <Chip>
            {change.label === 'Caption' ? 'Change' : 'Part of change'} {changeNumber(shown, change)}
          </Chip>
        )}
      </h2>
      {open ? (
        <>
          <p className="m-0 whitespace-pre-line">
            <Diffed edit={edit} />
          </p>
          {edit.after !== caption.trim() && (
            <details className="text-xs text-muted">
              <summary className="cursor-pointer">The whole caption</summary>
              <p className="m-0 mt-1 whitespace-pre-line text-sm text-ink">{caption}</p>
            </details>
          )}
        </>
      ) : (
        <Clamped text={caption} />
      )}
    </section>
  );
}

/** One change at a time, between the beats around it, with what comes with it and Approve all. */
export function Flip({ shown, at, acts }: { shown: BriefShown; at: number; acts: Acts }) {
  const left = waiting(shown);
  const change = left[Math.min(at, left.length - 1)];
  if (!change) return null;
  const index = left.indexOf(change);
  const beat =
    change.beat === null ? null : (shown.beats.find((b) => b.beat === change.beat) ?? null);
  const near = (n: number) => shown.beats.find((b) => b.beat === n);
  const before = beat ? near(beat.beat - 1) : undefined;
  const after = beat ? near(beat.beat + 1) : undefined;
  const neighbour = (b: Beat | undefined) =>
    b && (
      <p className="m-0 pl-[102px] text-[13px] text-muted">
        <span className="block text-[11px]">Beat {b.beat}</span>
        {words(b)}
      </p>
    );
  return (
    <section aria-label={`Change ${changeNumber(shown, change)}`} className="flex flex-col gap-3">
      <nav className="flex items-center justify-between text-[13px]">
        <Quiet onClick={() => acts.go({ kind: 'board' })}>Storyboard</Quiet>
        <span className="text-muted">
          Change {changeNumber(shown, change)} · {index + 1} of {left.length}
        </span>
        <span className="flex gap-1">
          <Button
            variant="ghost"
            size="icon"
            aria-label="Previous change"
            disabled={index === 0}
            onClick={() => acts.go({ kind: 'flip', at: index - 1 })}
          >
            ‹
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Next change"
            disabled={index === left.length - 1}
            onClick={() => acts.go({ kind: 'flip', at: index + 1 })}
          >
            ›
          </Button>
        </span>
      </nav>
      {neighbour(before)}
      <div className="flex items-start gap-3 rounded-md border border-accent p-2.5 text-sm">
        {beat && <Clip beat={beat} acts={acts} />}
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="text-xs font-medium text-muted">
            {beat ? beatHeading(beat) : change.label}
          </span>
          <Diffed edit={change} />
        </span>
      </div>
      {neighbour(after)}
      {change.with.length > 0 && (
        <section
          aria-label="Comes with it"
          className="flex flex-col gap-1.5 rounded-md bg-sunk px-3 py-2.5 text-[13px]"
        >
          <h3 className="m-0 text-xs font-semibold text-muted">Comes with it, one approval</h3>
          {change.with.map((w) => (
            <p key={w.label} className="m-0">
              <span className="font-semibold">{w.label}: </span>
              <Diffed edit={w} />
            </p>
          ))}
        </section>
      )}
      <div className="flex flex-col gap-1.5 border-t border-line pt-3">
        <Button
          variant="primary"
          size="md"
          disabled={acts.busy}
          onClick={() => acts.accept(undefined, 'flip')}
        >
          {acts.busy ? 'Approving…' : 'Approve all'}
        </Button>
        <div className="flex justify-end">
          <Quiet
            disabled={acts.busy}
            onClick={() => acts.accept([...shown.accepted, change.id], 'flip')}
          >
            Approve just this
          </Quiet>
        </div>
        {acts.said('flip')}
      </div>
    </section>
  );
}

/** One beat on its own: its clip, its words with any change, what it needs, and the beats either side. */
export function BeatView({
  shown,
  beat: number,
  acts,
}: {
  shown: BriefShown;
  beat: number;
  acts: Acts;
}) {
  const plays = useContext(PlaysContext);
  const index = shown.beats.findIndex((b) => b.beat === number);
  const beat = shown.beats[index];
  if (!beat) return null;
  const change = changeOn(shown, beat.beat);
  const media = beatMedia(beat);
  const prev = shown.beats[index - 1];
  const next = shown.beats[index + 1];
  return (
    <section aria-label={`Beat ${beat.beat}`} className="flex flex-col gap-3 text-sm">
      <nav className="flex items-center justify-between text-[13px]">
        <Quiet onClick={() => acts.go({ kind: 'board' })}>Storyboard</Quiet>
        <span className="text-muted">
          {beatHeading(beat)} · {index + 1} of {shown.beats.length}
        </span>
      </nav>
      {media && plays[media] ? (
        <Player link={media} label={`Beat ${beat.beat}`} big open={acts.open} />
      ) : (
        <Clip beat={beat} acts={acts} />
      )}
      {(beat.text || change?.label === `Beat ${beat.beat}`) && (
        <div className="flex flex-col gap-0.5">
          <h3 className="m-0 text-xs font-medium text-muted">{beat.text ? 'On screen' : 'Said'}</h3>
          <p className="m-0">
            {change ? <Diffed edit={change} plain={accepted(shown, change)} /> : words(beat)}
          </p>
        </div>
      )}
      {beat.text && beat.line && (
        <div className="flex flex-col gap-0.5">
          <h3 className="m-0 text-xs font-medium text-muted">Said over it</h3>
          <p className="m-0">
            {change && partEdit(change, 'Said over it') ? (
              <Diffed edit={partEdit(change, 'Said over it')!} plain={accepted(shown, change)} />
            ) : (
              beat.line
            )}
          </p>
        </div>
      )}
      {beat.need && (
        <p className="m-0">
          <span className="text-muted">Shot: </span>
          {beat.need}
        </p>
      )}
      {change && !accepted(shown, change) && comesWith(change) && (
        <p className="m-0 text-xs text-muted">{comesWith(change)}</p>
      )}
      {change && (
        <div className="flex items-center justify-between gap-2">
          <span className="flex-1">
            <OneApproval shown={shown} change={change} acts={acts} />
          </span>
        </div>
      )}
      <nav className="flex justify-between border-t border-line pt-2 text-[13px]">
        {prev ? (
          <Quiet onClick={() => acts.go({ kind: 'beat', beat: prev.beat })}>Beat {prev.beat}</Quiet>
        ) : (
          <span />
        )}
        {next ? (
          <Quiet onClick={() => acts.go({ kind: 'beat', beat: next.beat })}>Beat {next.beat}</Quiet>
        ) : (
          <span />
        )}
      </nav>
    </section>
  );
}
