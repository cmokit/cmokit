// A beat's example (ADR-0058) as the boosts moment shows it: made-up boosts of the piece, stored on
// the runner's copy of the brand in place of its own, as boost_results answers them. Each is for
// visits to the piece's tracked link, aimed at the brand's own audience and run from its ad account,
// so only the numbers the beat gives are made up. They never reach Meta: none is made there, so
// boost_results shows each as stored.

import type { Boost, BrandCopy, BrandContext, Example, Piece } from '../../packages/content/src/index.ts';
import { designWords, readOn } from '../../packages/content/src/experiments.ts';
import type { Experiment, Targeting } from '../../packages/content/src/customer.ts';

const DAY = 86_400_000;
/** Who an example boost reaches when the brand has saved no audience for boosts. */
const ANYONE: Targeting = { countries: ['US'], age_min: 25, age_max: 54 };

const records = <T>(copy: BrandCopy, table: string): T[] => (copy.tables[table] ?? []).map((row) => JSON.parse(row.record as string) as T);

/** The copy with the brand's boosts replaced by the example's, for piece `id`, as of `now`. */
export function withExample(copy: BrandCopy, id: string, example: Example, now = Date.now()): BrandCopy {
  const pieces = records<Piece>(copy, 'pieces');
  const piece = pieces.find((p) => p.id === id);
  if (!piece) throw new Error(`The brand has no piece ${id}.`);
  const latest = (copy.tables.brand ?? []).toSorted((a, b) => Number(b.version) - Number(a.version))[0];
  const context = latest ? JSON.parse(latest.context as string) as BrandContext : null;
  const aim = context?.targeting?.primary ?? ANYONE;
  const named = (vendor: string) => copy.connected.find((c) => c.vendor === vendor)?.name;
  const handle = named('instagram')?.replace(/^@/, '');
  const account = { id: 'act_example', name: named('meta') ?? handle ?? 'Ads', currency: 'USD' };
  const link = piece.links?.instagram ?? null;
  const post = piece.posts.find((p) => p.platform === 'instagram' && p.url)?.url ?? `https://www.instagram.com/${handle ?? ''}`;
  const experiment = piece.experiment ? records<Experiment>(copy, 'experiments').find((e) => e.id === piece.experiment) : undefined;

  const boosts: Boost[] = example.boosts.map((given, i) => {
    // A running boost started days ago and is partway through; a proposed one starts tomorrow.
    const start = given.status === 'running' ? now - Math.ceil(given.days / 2) * DAY : now + DAY;
    const end = start + given.days * DAY;
    const most = given.budget * given.days;
    return {
      id: `bexample${i + 1}`, platform: 'meta', status: given.status, piece: piece.id, proposed_by: 'example', proposed_at: new Date(start - DAY).toISOString(),
      goal: link ? 'visits' : 'engagement', link, inbox: null,
      post: { id: `m-example-${i + 1}`, link: post, caption: given.caption ?? piece.handoff?.caption ?? '', kind: piece.kind === 'reel' ? 'Reel' : 'Post' },
      ad_account: account, budget: { amount: given.budget, per: 'day' }, most,
      start: new Date(start).toISOString(), end: new Date(end).toISOString(),
      audience: {
        name: context?.targeting?.primary ? 'primary' : null, countries: aim.countries ?? [], place: aim.place ?? null,
        age_min: aim.age_min ?? 18, age_max: aim.age_max ?? 65, languages: (aim.languages ?? []).map((name: string, key: number) => ({ key, name })),
      },
      dsa: null, partnership: null, special_ad_categories: [],
      spend_limit: { amount: Math.max(most, given.change ? given.change * given.days : 0), current: Math.max(most, given.change ? given.change * given.days : 0) },
      expires_at: new Date(now + 2 * DAY).toISOString(),
      ...(given.results ? { results: { delivery: 'ACTIVE', clicks: given.results.link_clicks, read_at: new Date(now).toISOString(), ...given.results } } : {}),
      ...(given.change ? { change: { budget: given.change, most: given.change * given.days, proposed_by: 'example', proposed_at: new Date(now).toISOString(), expires_at: new Date(now + 2 * DAY).toISOString() } } : {}),
      experiment: null,
    } as Boost;
  });
  // The test each boost is part of, read as the boost card reads it, with these boosts as the brand's.
  if (experiment?.design) {
    const words = designWords(experiment.design, experiment.goal);
    const tests = {
      id: experiment.id, hypothesis: experiment.hypothesis, metric: words.metric, win_bar: words.win_bar,
      read_on: readOn(experiment, pieces.filter((p) => p.experiment === experiment.id), boosts), reads: words.reads,
    };
    for (const boost of boosts) boost.experiment = tests;
  }
  const rows = boosts.map((boost, i) => ({ id: boost.id, at: now - i, record: JSON.stringify(boost) }));
  return { ...copy, tables: { ...copy.tables, boosts: rows } };
}

/** The boost a beat is about, which its moment rings: the ringed one, or the first. */
export const ringed = (example: Example): number => Math.max(0, example.boosts.findIndex((b) => b.ring));

/** The demo's example, for the pull request gate: a boost running well, one running poorly and ringed, and one to approve. */
export const DEMO_EXAMPLE: Example = {
  boosts: [
    { status: 'running', budget: 5, days: 7, caption: null, results: { spend: 20, reach: 2400, impressions: 3100, link_clicks: 22 }, change: 8, ring: false },
    { status: 'running', budget: 5, days: 7, caption: null, results: { spend: 20, reach: 310, impressions: 420, link_clicks: 2 }, change: null, ring: true },
    { status: 'proposed', budget: 10, days: 7, caption: null, results: null, change: null, ring: false },
  ],
};
