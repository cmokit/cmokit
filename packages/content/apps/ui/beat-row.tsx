// A row of beats, one at a time (beats.ts decides what each shows): arrows around which beat of how
// many, a strip with a thumbnail for each beat that goes to it, a tag for how its clip is got, and a
// phone-shaped frame with what the beat shows in large type, or its clip once it is in.
import type { ReactNode } from 'react';
import { cn } from './cn.ts';
import { beatOf, type Thumb } from './beats.ts';

const ARROW = {
  back: 'M15 5l-7 7 7 7',
  next: 'M9 5l7 7-7 7',
};

function Arrow({
  way,
  label,
  go,
}: {
  way: 'back' | 'next';
  label: string;
  go: (() => void) | undefined;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={!go}
      onClick={go}
      className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full border border-muted bg-surface text-ink disabled:cursor-default disabled:opacity-40"
    >
      <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
        <path
          d={ARROW[way]}
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </button>
  );
}

/** The arrows around the line that says where the row is: which beat of how many, or the voiceover. */
export function BeatNav({
  at,
  count,
  line = beatOf(at, count),
  go,
}: {
  at: number;
  count: number;
  line?: string;
  go: (to: number) => void;
}) {
  return (
    <div className="flex items-center gap-2">
      <Arrow way="back" label="Previous beat" go={at > 0 ? () => go(at - 1) : undefined} />
      <p className="m-0 flex-1 text-center font-display text-lg font-semibold">{line}</p>
      <Arrow way="next" label="Next beat" go={at < count - 1 ? () => go(at + 1) : undefined} />
    </div>
  );
}

const CHECK = (
  <svg width="10" height="10" viewBox="0 0 24 24" aria-hidden="true">
    <path
      d="M5 12l5 5 9-10"
      fill="none"
      stroke="currentColor"
      strokeWidth="3"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

const MIC = (
  <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
    <rect
      x="9"
      y="3"
      width="6"
      height="11"
      rx="3"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    />
    <path
      d="M5 11a7 7 0 0 0 14 0M12 18v3"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
    />
  </svg>
);

/** The strip: a thumbnail for each beat, ready, shown or to record, each going to its beat. */
export function Strip({
  thumbs,
  go,
  disabled = false,
}: {
  thumbs: Thumb[];
  go: (to: number) => void;
  disabled?: boolean;
}) {
  return (
    <ol aria-label="Clips" className="m-0 flex list-none justify-center gap-1.5 p-0">
      {thumbs.map((t, i) => (
        <li key={t.name}>
          <button
            type="button"
            aria-label={t.label}
            aria-current={t.shown ? 'step' : undefined}
            disabled={disabled}
            onClick={() => go(i)}
            className={cn(
              'relative flex h-[70px] w-10 cursor-pointer items-center justify-center rounded-md p-0 text-sm',
              t.ready ? 'bg-ink text-surface' : 'border border-dashed border-muted text-muted',
              t.shown && 'border-[3px] border-solid border-accent',
              t.shown && !t.ready && 'bg-surface font-display font-bold text-accent',
            )}
          >
            {t.ready ? (
              <span className="absolute right-1 bottom-1 flex h-4 w-4 items-center justify-center rounded-full bg-accent text-on-accent">
                {CHECK}
              </span>
            ) : t.name === 'Voiceover' ? (
              MIC
            ) : (
              i + 1
            )}
          </button>
        </li>
      ))}
    </ol>
  );
}

/** How the beat's clip is got, or that it is in: a screen recording, or ready with its word. */
export function Tag({ kind, done = 'Ready' }: { kind: 'screen' | 'ready'; done?: string }) {
  return (
    <div className="flex justify-center">
      <span
        className={cn(
          'inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-sm font-semibold',
          kind === 'ready' ? 'bg-accent text-on-accent' : 'bg-sunk text-ink',
        )}
      >
        {kind === 'ready' ? (
          CHECK
        ) : (
          <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full bg-problem" />
        )}
        {kind === 'ready' ? done : 'Record your screen'}
      </span>
    </div>
  );
}

/** The phone-shaped frame: what the beat shows, in large type, unless it holds the clip itself. */
export function Frame({
  need,
  big = false,
  children,
}: {
  need: string;
  /** The upload page's frame, larger than the card's. */
  big?: boolean;
  children?: ReactNode;
}) {
  return (
    <div
      className={cn(
        'flex flex-col justify-center gap-2.5 self-center overflow-hidden border-[3px] border-ink bg-surface',
        big ? 'h-96 w-54 rounded-[30px] px-[18px] py-6' : 'h-80 w-45 rounded-[26px] px-4 py-5',
        children ? 'items-center p-0' : '',
      )}
    >
      {children ?? (
        <>
          <p className="m-0 text-xs font-semibold tracking-[0.06em] text-muted">SHOW THIS</p>
          <h2
            className={cn(
              'm-0 font-display leading-[1.15] font-bold [overflow-wrap:anywhere] first-letter:uppercase',
              big ? 'text-[27px]' : 'text-[23px]',
            )}
          >
            {need}
          </h2>
        </>
      )}
    </div>
  );
}
