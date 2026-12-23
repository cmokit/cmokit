// The boost card's view of a boost (ADR-0049, ADR-0054), kept apart from the card so a test reads it:
// the spend the person approves, line by line, and a running boost's results.

/** Each ad platform a boost runs on, by the name the card shows. */
export const PLATFORMS = { meta: 'Meta' } as const;

/** A boost as boost_propose, boost_approve, boost_change and boost_results answer it. */
export interface Boost {
  id: string;
  platform: keyof typeof PLATFORMS;
  status: 'proposed' | 'running' | 'paused' | 'stopped' | 'expired' | 'failed';
  piece: string | null;
  /** What it is for: engagement on the post, visits to the piece's destination on its tracked link, or messages to the brand. */
  goal: 'engagement' | 'visits' | 'messages';
  link: string | null;
  /** Whose Instagram inbox a boost for messages sends people to, by username. */
  inbox?: string | null;
  /** The experiment it tests; null, or absent on a boost proposed before experiments, for a plain boost. */
  experiment?: {
    id: string;
    hypothesis: string;
    metric: string;
    win_bar: string;
    read_on: string | null;
    reads?: string;
  } | null;
  post: { id: string; link: string; caption: string; kind: string };
  ad_account: { id: string; name: string; currency: string };
  budget: { amount: number; per: 'day' | 'total' };
  /** The most the boost can spend, start to end. */
  most: number;
  start: string;
  end: string;
  /** The brand's audience it aims at, and its targeting as sent. */
  audience: {
    name?: 'primary' | 'secondary' | null;
    countries: string[];
    place?: { address: string; country: string; radius_km: number } | null;
    age_min: number;
    age_max: number;
    languages?: { key: number; name: string }[];
  };
  /** Who pays and who benefits, for an ad aimed at the EU. */
  dsa?: { payor: string; beneficiary: string } | null;
  /** Set for a partnership ad of a creator's post. */
  partnership?: { code: string } | null;
  special_ad_categories: string[];
  spend_limit: { amount: number; current: number | null };
  expires_at: string;
  approved_at?: string;
  failure?: string;
  results?: {
    delivery: string;
    spend: number;
    impressions: number;
    reach: number;
    clicks: number;
    link_clicks?: number;
    conversations?: number;
    read_at: string;
  };
  /** A change that can raise spend, waiting for the person's approval. */
  change?: { restart?: true; budget?: number; end?: string; most: number; expires_at: string };
  /** The paid test it is one of, whose boosts run together as one A/B test (ADR-0090). */
  test?: { id: string; boosts: string[]; study?: string };
}

/** A paid test's boosts, approved as one (ADR-0090), and the most they can spend together. */
export interface Test {
  id: string;
  boosts: Boost[];
  most: number;
}

/** What boost_propose, boost_approve and boost_change answer, and what boost_results answers. */
export type Shown = { boost: Boost } | { boosts: Boost[] } | { test: Test };

export const shownOf = (data: unknown): Shown | undefined => {
  const value = data as Partial<{ boost: Boost; boosts: Boost[]; test: Test }> | undefined;
  if (value?.boost?.id) return { boost: value.boost };
  if (value?.test?.id && Array.isArray(value.test.boosts)) return { test: value.test };
  if (Array.isArray(value?.boosts)) return { boosts: value.boosts };
  return undefined;
};

export function money(amount: number, currency: string): string {
  try {
    return new Intl.NumberFormat('en', { style: 'currency', currency }).format(amount);
  } catch {
    return `${amount} ${currency}`;
  }
}

/** A link's host, as the card names where a boost for visits sends people. */
export const host = (link: string) => {
  try {
    return new URL(link).host;
  } catch {
    return link;
  }
};

const day = (at: string) =>
  new Date(at).toLocaleDateString('en', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });

/** Who a boost reaches, in a line: the brand's audience it is, if any, where, the ages and the languages. */
function reach(audience: Boost['audience']): string {
  const where = audience.place
    ? `within ${audience.place.radius_km} km of ${audience.place.address}`
    : `in ${audience.countries.join(', ')}`;
  const languages = audience.languages?.length
    ? `, in ${audience.languages.map((l) => l.name).join(', ')}`
    : '';
  const ages = `ages ${audience.age_min} to ${audience.age_max}${audience.age_max === 65 ? '+' : ''}`;
  return `${audience.name ? `${audience.name[0]!.toUpperCase()}${audience.name.slice(1)} audience: ${ages}` : `${ages[0]!.toUpperCase()}${ages.slice(1)}`} ${where}${languages}`;
}

/** The lines the person approves: exactly what runs, and the most it can cost. */
export function terms(boost: Boost): { label: string; value: string }[] {
  return [...aim(boost), ...details(boost)];
}

/** What the boost is for: for visits the tracked link it runs, and for messages the button that starts the conversation. */
function aim(boost: Boost): { label: string; value: string }[] {
  if (boost.goal === 'messages' && boost.inbox)
    return [
      { label: 'Goal', value: `Messages to @${boost.inbox}` },
      { label: 'Button', value: 'Send message' },
    ];
  // The whole link a boost for visits runs, tags and all, so the person sees what its visits are counted by.
  if (boost.goal === 'visits' && boost.link)
    return [
      { label: 'Goal', value: `Visits to ${host(boost.link)}` },
      { label: 'Tracked link', value: boost.link },
    ];
  return [{ label: 'Goal', value: 'Engagement on the post' }];
}

/** The post and the spend, audience and test it runs with. */
export function details(boost: Boost): { label: string; value: string }[] {
  const { currency } = boost.ad_account;
  const { audience } = boost;
  return [
    {
      label: boost.partnership ? "Creator's post" : 'Post',
      value: boost.post.caption
        ? `${boost.post.caption.slice(0, 80)}${boost.post.caption.length > 80 ? '…' : ''}`
        : boost.post.link,
    },
    ...(boost.partnership
      ? [
          {
            label: 'Partnership ad',
            value: 'Shows the creator and the brand, with the brand as sponsor',
          },
        ]
      : []),
    {
      label: 'Budget',
      value: `${money(boost.budget.amount, currency)} ${boost.budget.per === 'day' ? 'a day' : 'in all'}, ${money(boost.most, currency)} at most`,
    },
    { label: 'Dates', value: `${day(boost.start)} to ${day(boost.end)}` },
    { label: 'Audience', value: reach(audience) },
    {
      label: 'Spend limit',
      value: `${money(boost.spend_limit.amount, currency)} on ${boost.ad_account.name}${boost.spend_limit.current === boost.spend_limit.amount ? '' : boost.spend_limit.current === null ? ', new' : `, changed from ${money(boost.spend_limit.current, currency)}`}`,
    },
    ...(boost.dsa
      ? [{ label: 'Paid for by', value: `${boost.dsa.payor}, for ${boost.dsa.beneficiary}` }]
      : []),
    ...test(boost),
    ...(boost.special_ad_categories.length
      ? [
          {
            label: 'Special category',
            value: boost.special_ad_categories
              .map((c) => c.toLowerCase().replace(/_/g, ' '))
              .join(', '),
          },
        ]
      : []),
  ];
}

/** The change the person approves on a running boost: each thing it changes, from what to what, and the most it can then cost. */
export function changes(boost: Boost): { label: string; value: string }[] {
  const c = boost.change;
  if (!c) return [];
  const { currency } = boost.ad_account;
  const per = boost.budget.per === 'day' ? 'a day' : 'in all';
  return [
    ...(c.restart ? [{ label: 'Restart', value: 'Runs again from now, as approved before' }] : []),
    ...(c.budget !== undefined
      ? [
          {
            label: 'Budget',
            value: `${money(c.budget, currency)} ${per}, was ${money(boost.budget.amount, currency)}`,
          },
        ]
      : []),
    ...(c.end ? [{ label: 'Ends', value: `${day(c.end)}, was ${day(boost.end)}` }] : []),
    { label: 'At most', value: `${money(c.most, currency)}, was ${money(boost.most, currency)}` },
  ];
}

const sentence = (words: string) => `${words[0]!.toUpperCase()}${words.slice(1)}`;

/** What the boost tests and how it is judged, or that it is a plain boost that tests nothing. */
export function test(boost: Boost): { label: string; value: string }[] {
  const e = boost.experiment;
  if (!e) return [{ label: 'Test', value: 'None: a plain boost, not an experiment' }];
  return [
    {
      label: 'Testing',
      value: `${e.id}: ${e.hypothesis.length > 140 ? `${e.hypothesis.slice(0, 140)}…` : e.hypothesis}`,
    },
    { label: 'Judged by', value: `${e.metric}; a win is ${e.win_bar}` },
    {
      label: 'Read',
      value: e.read_on
        ? day(`${e.read_on}T00:00:00Z`)
        : sentence(e.reads ?? 'the day after its last boost ends'),
    },
  ];
}

/** A running boost's numbers, or why there are none yet. */
export function numbers(boost: Boost): { label: string; value: string }[] {
  const r = boost.results;
  if (!r) return [];
  return [
    { label: 'Spent', value: money(r.spend, boost.ad_account.currency) },
    { label: 'Reach', value: r.reach.toLocaleString('en') },
    { label: 'Impressions', value: r.impressions.toLocaleString('en') },
    // A boost for visits is judged by clicks on its link, and one for messages by the conversations it
    // started; all clicks include likes and taps on the profile.
    ...(boost.goal === 'visits'
      ? [
          { label: 'Link clicks', value: (r.link_clicks ?? 0).toLocaleString('en') },
          {
            label: 'Per link click',
            value: r.link_clicks
              ? money(r.spend / r.link_clicks, boost.ad_account.currency)
              : 'None yet',
          },
        ]
      : boost.goal === 'messages'
        ? [
            { label: 'Conversations', value: (r.conversations ?? 0).toLocaleString('en') },
            {
              label: 'Per conversation',
              value: r.conversations
                ? money(r.spend / r.conversations, boost.ad_account.currency)
                : 'None yet',
            },
          ]
        : [{ label: 'Clicks', value: r.clicks.toLocaleString('en') }]),
  ];
}

/** A paid test's boosts, as its card's title counts them: Reels when each is one, posts otherwise. */
export function counted(t: Test): string {
  const kinds = new Set(t.boosts.map((b) => b.post.kind.toLowerCase()));
  const kind = kinds.size === 1 && kinds.has('reel') ? 'Reels' : 'posts';
  return `${t.boosts.length} ${kind}`;
}

/** Each of a paid test's boosts in a line: its post, and its budget. */
export function variants(t: Test): { id: string; link: string; post: string; budget: string }[] {
  return t.boosts.map((b) => ({
    id: b.id,
    link: b.post.link,
    post: b.post.caption
      ? `${b.post.caption.slice(0, 60)}${b.post.caption.length > 60 ? '…' : ''}`
      : (b.piece ?? b.post.link),
    budget: `${money(b.budget.amount, b.ad_account.currency)} ${b.budget.per === 'day' ? 'a day' : 'in all'}`,
  }));
}

/**
 * The lines the person approves for a paid test (ADR-0090): what its boosts share, how Meta splits its
 * audience among them, the most they can spend together, and what it tests.
 */
export function testTerms(t: Test): { label: string; value: string }[] {
  const [first] = t.boosts;
  if (!first) return [];
  const { currency } = first.ad_account;
  const share = Math.floor(100 / t.boosts.length);
  const shared = details(first).filter((line) =>
    ['Dates', 'Audience', 'Spend limit', 'Paid for by', 'Special category'].includes(line.label),
  );
  return [
    ...aim(first).slice(0, 1),
    ...shared.slice(0, 2),
    { label: 'Split', value: `Each person sees one of them, ${share}% of the audience each` },
    { label: 'Most it can spend', value: `${money(t.most, currency)} in all` },
    ...shared.slice(2),
    ...test(first),
  ];
}
