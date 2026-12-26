// What a card shows when it is seen again (ADR-0049). A host may draw a card again from the answer it
// was first handed, as Claude's iPhone app does when the person scrolls back to it, long after that
// answer stopped being true: a brief approved since would still ask to be approved. So each answer a
// card shows carries, in _meta, the call that reads the same thing as it stands now, and the card makes
// that call before it shows anything it can act on. The call is always a read, by the card's own tap.

/** The key in an answer's _meta that carries the call, which hosts hand the card and not the model. */
export const FRESH_META = 'cmokit/fresh';

/**
 * The keys in an answer's _meta for which copy of a card is the newest: when Claude showed this copy, and
 * when it last showed any copy of the same thing. A copy shown before the latest was replaced.
 */
export const SHOWN_META = 'cmokit/shown';
export const LATEST_META = 'cmokit/latest';
/** What a card puts in _meta on a call it asks Claude to make, so that call never counts as Claude showing a new copy. */
export const CARD_CALL_META = 'cmokit/card';
/**
 * What a card puts in _meta on each tool call it makes, by a tap or through Claude: one key per tap, the
 * same on both ways, so CMOKit applies the tap once however many times it arrives (ADR-0081).
 */
export const CARD_CALL_KEY = 'cmokit/key';

/**
 * Whether a tool call is a card's own: a tap that reached CMOKit at the card's address, or a call the card
 * asked Claude to make, which it marks in _meta. Any other call is Claude's, made for what the person asked
 * in the chat.
 */
export function byCard(meta: unknown, tapping: string | undefined): boolean {
  if (tapping !== undefined) return true;
  return typeof meta === 'object' && meta !== null && Reflect.get(meta, CARD_CALL_META) === true;
}

/** What a card shows, as one subject for every copy of it: the card and its read. */
export const subjectOf = (card: string, read: Call): string =>
  `${card} ${read.name} ${JSON.stringify(read.arguments)}`;

/** A call to one of CMOKit's tools. */
export interface Call {
  name: string;
  arguments: Record<string, unknown>;
}

const text = (value: unknown): string | undefined =>
  typeof value === 'string' && value ? value : undefined;
const at = (value: unknown, ...path: string[]): unknown =>
  path.reduce<unknown>(
    (v, key) => (v && typeof v === 'object' ? (v as Record<string, unknown>)[key] : undefined),
    value,
  );

/**
 * The read that shows what a card shows, as it stands now, from the card, the arguments of the call
 * that answered and that answer; undefined when there is nothing to read again.
 */
export function freshOf(
  card: string,
  args: Record<string, unknown>,
  data: unknown,
): Call | undefined {
  const call = (name: string, given: Record<string, unknown> = {}): Call => ({
    name,
    arguments: given,
  });
  switch (card) {
    case 'brief': {
      const id = text(at(data, 'piece', 'id'));
      return id ? call('piece_show', { id }) : undefined;
    }
    case 'make': {
      const id = text(at(data, 'piece', 'id'));
      return id ? call('piece_make', { id }) : undefined;
    }
    case 'plan': {
      // A week's plan by the week it showed, not by "next", which means another week later on.
      const week = text(at(data, 'week', 'id'));
      if (week) return call('plan_show', { week });
      const experiments = at(data, 'experiments');
      const id = Array.isArray(experiments) ? text(at(experiments[0], 'id')) : undefined;
      return id ? call('experiment_show', { id }) : undefined;
    }
    case 'boost':
      return boostFresh(args, data, call);
    case 'brand': {
      const id = text(at(data, 'proposal', 'id'));
      return id ? call('brand_proposal_show', { id }) : undefined;
    }
    case 'status': {
      const experiment = text(args.experiment);
      return call('work_status', experiment ? { experiment } : {});
    }
    // The inbox as it is, keeping the drafts as they are now, edits on the card included.
    case 'messages':
      return call('messages_inbox');
    case 'waitlist':
      return call('waitlist_list');
    case 'setup':
      return call('account_status');
    default:
      return undefined;
  }
}

/**
 * The boost card's read: a boost by its id, a paid test by its own, so its card shows all of its boosts
 * (ADR-0090), or a piece's boosts with their results.
 */
function boostFresh(
  args: Record<string, unknown>,
  data: unknown,
  call: (name: string, given?: Record<string, unknown>) => Call,
): Call | undefined {
  const id = text(at(data, 'boost', 'id')) ?? text(at(data, 'test', 'id'));
  if (id) return call('boost_show', { id });
  if (!Array.isArray(at(data, 'boosts'))) return undefined;
  const piece = text(args.piece);
  return call('boost_results', piece ? { piece } : {});
}
