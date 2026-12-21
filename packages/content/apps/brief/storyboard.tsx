// The brief card's storyboard (CNT-34), opened full screen: the piece beat by beat, each beat's clip beside
// what it says and what is on screen, labeled, so the person sees what they are approving as the audience
// will. Once a brief has been approved, a save that changes what the audience sees or hears waits again,
// and only those changes are asked about: each changed beat shows open, its old words struck and its new
// words marked, with Approve just this, and each run of beats that did not change is folded into one row
// that opens on a tap.
import { useContext, type ReactNode } from 'react';
import { Player, PlaysContext } from '../ui/player.tsx';
import { Clamped } from './body.tsx';
import { rowsOf } from './summary.ts';
import {
  beatHeading,
  beatMedia,
  beatParts,
  changeNumber,
  diff,
  mediaLink,
  partEdit,
  type Beat,
  type BriefShown,
  type Change,
  type Edit,
} from './view.ts';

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

/** A part's words, with what changed since the last approval struck and marked; plain once that change is approved. */
function Diffed({ edit, plain }: { edit: Edit; plain?: boolean }) {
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

/** The full storyboard (ADR-0049): the hook, each changed beat open, each run of unchanged beats folded. */
export function Storyboard({
  shown,
  acts,
  unfolded,
  unfold,
}: {
  shown: BriefShown;
  acts: Acts;
  /** The first beat of each folded run the person opened. */
  unfolded: number[];
  unfold(first: number): void;
}) {
  const hookChange = shown.changes?.find((c) => c.id === 'hook-1') ?? null;
  const hook = shown.handoff?.hooks[0]?.text ?? null;
  return (
    <section aria-label="Storyboard" className="flex flex-col gap-2.5">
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
      {rowsOf(shown).flatMap((row) => {
        if (row.kind === 'beat')
          return [<BeatRow key={row.beat.beat} shown={shown} beat={row.beat} acts={acts} />];
        const first = row.beats[0]?.beat ?? 0;
        if (unfolded.includes(first))
          return row.beats.map((beat) => (
            <BeatRow key={beat.beat} shown={shown} beat={beat} acts={acts} />
          ));
        return [
          <button
            key={`kept-${first}`}
            type="button"
            onClick={() => unfold(first)}
            className="flex min-h-11 w-full cursor-pointer items-center gap-2 rounded-md border border-line bg-transparent px-2.5 text-left text-xs font-medium text-muted"
          >
            <span className="flex-1">{row.heading}</span>
            <Chevron />
          </button>,
        ];
      })}
    </section>
  );
}

/** One beat in the full storyboard: its clip, then what it says and what is on screen, each labeled. */
function BeatRow({ shown, beat, acts }: { shown: BriefShown; beat: Beat; acts: Acts }) {
  const change = changeOn(shown, beat.beat);
  return (
    <Changed shown={shown} change={change} acts={acts}>
      <div className="flex items-start gap-3">
        <Clip beat={beat} acts={acts} />
        <div className="flex min-w-0 flex-1 flex-col gap-1.5 text-sm">
          <p className="m-0 flex flex-wrap items-center gap-1.5 text-xs font-medium text-muted">
            {beatHeading(beat)}
            {change && !accepted(shown, change) && (
              <Chip>Change {changeNumber(shown, change)}</Chip>
            )}
          </p>
          {beatParts(beat, change).map((part) => (
            <p key={part.heading} className="m-0 grid grid-cols-[4.25rem_1fr] gap-1.5">
              <span className="pt-px text-xs text-muted">{part.heading}</span>
              <span className="min-w-0 [overflow-wrap:anywhere]">
                {change && part.edit ? (
                  <Diffed edit={part.edit} plain={accepted(shown, change)} />
                ) : (
                  part.words
                )}
              </span>
            </p>
          ))}
          {beat.need && (
            <p className="m-0 text-xs text-muted">
              <span>Shot: </span>
              {beat.need}
            </p>
          )}
        </div>
      </div>
    </Changed>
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
