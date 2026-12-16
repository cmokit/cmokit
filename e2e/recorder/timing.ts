// How a moment's seconds are spent (ADR-0058). A moment is a list of moves: fixed pauses and quick
// scrolls, and moves that share whatever the beat leaves, each with the least it needs to be read.
// The time is worked out here, from the beat's seconds and the pace, before the browser plays any of
// it, so a beat whose moves can't fit is a problem to report, never a clip that runs over.

/** How long the fixed moves take, in milliseconds. */
export interface Pace {
  /** A pause on one screen, long enough to read it. */
  settle: number;
  /** A quick scroll to the next thing on the card. */
  glide: number;
}

/** The least an even pan through a card takes and stays readable. */
export const MIN_PAN = 2000;

/** One move, `to` whatever it scrolls to or taps. */
export type Move<T = unknown> =
  | { kind: 'settle' }
  | { kind: 'glide'; to: T }
  | { kind: 'tap'; to: T }
  | { kind: 'pan'; to: T; share: number }
  | { kind: 'read'; share: number; min?: number };

/** A move with its time worked out. */
export type Timed<T = unknown> = Move<T> & { ms: number };

export type Timeline<T = unknown> = { moves: Timed<T>[]; ms: number } | { problem: string };

/** The fixed time a move takes, or the least it takes when it shares what the beat leaves. */
function least(move: Move, pace: Pace): number {
  switch (move.kind) {
    case 'settle': return pace.settle;
    case 'glide': return pace.glide;
    case 'tap': return 0;
    case 'pan': return MIN_PAN;
    case 'read': return move.min ?? 0;
  }
}

/**
 * Each move's time, adding up to the beat's seconds: every move gets the least it needs, and what is
 * left goes to the shared moves by their shares. With no seconds, a beat lasts the least its moves need.
 */
export function timeline<T>(seconds: number | undefined, moves: Move<T>[], pace: Pace): Timeline<T> {
  const needed = moves.reduce((sum, move) => sum + least(move, pace), 0);
  const total = seconds === undefined ? needed : Math.round(seconds * 1000);
  if (total < needed) {
    return { problem: `${seconds} s is too short for this moment at this pace: its moves need at least ${needed / 1000} s` };
  }
  const shares = moves.reduce((sum, move) => sum + ('share' in move ? move.share : 0), 0);
  const left = total - needed;
  if (left > 0 && shares === 0) {
    return { problem: `${seconds} s is longer than this moment's moves, which share none of it` };
  }
  // Whole milliseconds, the last shared move taking what rounding leaves, so the moves add up exactly.
  const timed = moves.map((move) => ({ ...move, ms: least(move, pace) + ('share' in move ? Math.floor((left * move.share) / shares) : 0) }));
  const last = timed.findLastIndex((move) => 'share' in move);
  if (last >= 0) timed[last]!.ms += total - timed.reduce((sum, move) => sum + move.ms, 0);
  return { moves: timed, ms: total };
}

/**
 * The brief's moves: on a drafted brief, its beats, then Approve tapped; on an approved one, one even
 * pan down through its beats to the last, with three quarters of what the beat leaves. Each target is
 * there only when the card shows it.
 */
export function briefMoves<T>(to: { approve?: T; beats?: T; last?: T }, pace: Pace): Move<T>[] {
  const end: Move<T> = { kind: 'read', share: 1, min: pace.settle };
  if (to.approve !== undefined) {
    return [
      { kind: 'settle' }, ...(to.beats !== undefined ? [{ kind: 'glide', to: to.beats }, { kind: 'settle' }] as Move<T>[] : []),
      { kind: 'glide', to: to.approve }, { kind: 'settle' }, { kind: 'tap', to: to.approve }, end,
    ];
  }
  return [{ kind: 'settle' }, ...(to.last !== undefined ? [{ kind: 'pan', to: to.last, share: 3 }] as Move<T>[] : []), end];
}

/**
 * The boosts' moves: to the boost the beat is about, then, for a proposed one, where its visits go,
 * tags and all, read before what it costs; for one with a change, to the change. It ends on a read.
 */
export function boostMoves<T>(boost: T, then: { tracked: T; approve: T } | { change: T } | undefined, pace: Pace): Move<T>[] {
  const moves: Move<T>[] = [{ kind: 'settle' }, { kind: 'glide', to: boost }, { kind: 'settle' }];
  if (then && 'tracked' in then) {
    moves.push({ kind: 'glide', to: then.tracked }, { kind: 'read', share: 3, min: pace.settle }, { kind: 'glide', to: then.approve });
  } else if (then) {
    moves.push({ kind: 'glide', to: then.change });
  }
  moves.push({ kind: 'read', share: 2, min: pace.settle });
  return moves;
}
