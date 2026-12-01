import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Customer, MetaError, aesGcmVault, metaAdsApp, type InstagramApp, type MetaAdAccount, type MetaAdsApp, type MetaAssets, type MetaBoostPlan } from '../src/index.ts';
import { numbers, terms } from '../apps/boost/view.ts';
import { KEY, T0, eventsStandIn, sqlite } from './fixtures.ts';

const POST = 'https://www.instagram.com/reel/ABC123/';
const DAY = 86_400_000;
const later = (days: number) => new Date(T0 + days * DAY).toISOString();

const account = (change: Partial<MetaAdAccount> = {}): MetaAdAccount => ({
  id: 'act_1', name: 'Acme ads', currency: 'USD', status: 'active', code: 1, disableReason: 0,
  funded: true, spendCap: '50000', tasks: ['MANAGE', 'ADVERTISE', 'ANALYZE'], instagram: ['ig-1'], ...change,
});

/** A customer with Meta ads and Instagram connected, whose Meta answers as `meta` says, and what it was asked. */
async function setup(meta: { assets?: MetaAssets; eligible?: boolean; refuse?: 'ad set' } = {}) {
  let now = T0;
  const asked = { caps: [] as number[], plans: [] as MetaBoostPlan[], results: [] as string[] };
  const assets = meta.assets ?? { pages: [{ id: 'page-1', name: 'Acme', instagram: { id: 'ig-1', username: 'acmebrand' } }], adAccounts: [account()] };
  const app: InstagramApp = {
    loginUrl: () => '', connect: async () => ({ token: '', id: '', username: '' }), reelComments: async () => ({ reels: 0, comments: [] }), audio: async () => [],
    post: async (token, ig, post) => (token === 'portfolio-token' && ig === 'ig-1' && (post === POST || post === 'm-1')
      ? { id: 'm-1', link: POST, caption: 'Table night is back', kind: 'Reel' } : null),
  };
  const ads: MetaAdsApp = {
    loginUrl: () => '', connect: async () => ({ token: '', id: '', adAccounts: [] }),
    assets: async () => assets,
    boostable: async () => (meta.eligible === false ? { eligible: false, reasons: ['It uses copyrighted music'] } : { eligible: true, reasons: [] }),
    async spendCap(token, id, limit) { assert.equal(token, 'system-token'); assert.equal(id, 'act_1'); asked.caps.push(limit); },
    async boost(token, plan, made) {
      asked.plans.push(plan);
      made({ campaign: 'c-1' });
      if (meta.refuse === 'ad set') throw new MetaError('The daily budget is below the minimum.', 100);
      made({ ad_set: 's-1', creative: 'cr-1', ad: 'ad-1' });
    },
    async results(token, ad) {
      asked.results.push(`${token} ${ad}`);
      return { delivery: 'ACTIVE', spend: 4.2, impressions: 900, reach: 700, clicks: 12 };
    },
  };
  const customer = new Customer(sqlite(), { vault: aesGcmVault(KEY), events: eventsStandIn().events, instagram: app, meta: ads, now: () => now });
  await customer.metaSave('ada', 'su-1', 'system-token', []);
  await customer.instagramSave('ada', 'ig-1', 'acmebrand', 'portfolio-token');
  return { customer, asked, wait: (ms: number) => { now += ms; } };
}

const INPUT = { platform: 'meta', post: POST, budget: 5, per: 'day' as const, end: later(7), countries: ['us'] };

test('a proposal says exactly what runs and the most it can cost, and nothing is spent yet', async () => {
  const { customer, asked } = await setup();
  const { boost } = await customer.boostPropose('ada', INPUT);
  assert.equal(boost.status, 'proposed');
  assert.equal(boost.platform, 'meta');
  assert.deepEqual(boost.post, { id: 'm-1', link: POST, caption: 'Table night is back', kind: 'Reel' });
  assert.deepEqual(boost.audience, { countries: ['US'], age_min: 18, age_max: 65 });
  assert.equal(boost.most, 35, '$5 a day for seven days');
  assert.deepEqual(boost.spend_limit, { amount: 500, current: 500 }, 'the account\'s own limit, read in cents');
  assert.equal(boost.expires_at, new Date(T0 + 3_600_000).toISOString());
  assert.deepEqual(asked, { caps: [], plans: [], results: [] });
  assert.deepEqual(terms(boost).map((l) => l.label), ['Post', 'Budget', 'Dates', 'Audience', 'Spend limit', 'Test']);
  assert.equal(boost.experiment, null);
  assert.equal(terms(boost)[5]!.value, 'None: a plain boost, not an experiment');
  assert.equal(terms(boost)[1]!.value, '$5.00 a day, $35.00 at most');
  assert.equal(terms(boost)[3]!.value, 'Ages 18 to 65+ in US');
});

test('a proposal is refused for bad terms, a setup gap, a post Meta can\'t boost, or no spend limit', async () => {
  const { customer } = await setup();
  await assert.rejects(customer.boostPropose('ada', { ...INPUT, budget: 0 }), /above zero/);
  await assert.rejects(customer.boostPropose('ada', { ...INPUT, platform: 'linkedin' }), /platform must be one of meta/);
  await assert.rejects(customer.boostPropose('ada', { ...INPUT, end: later(0.5) }), /daily budget needs more than a day/);
  await assert.rejects(customer.boostPropose('ada', { ...INPUT, countries: ['USA'] }), /two-letter codes/);
  await assert.rejects(customer.boostPropose('ada', { ...INPUT, age_min: 16 }), /18 to 65/);
  await assert.rejects(customer.boostPropose('ada', { ...INPUT, post: 'https://www.instagram.com/p/OTHER/' }), /not among the brand's recent/);

  const unfunded = await setup({ assets: { pages: [{ id: 'page-1', name: 'Acme', instagram: { id: 'ig-1', username: 'acmebrand' } }], adAccounts: [account({ funded: false })] } });
  await assert.rejects(unfunded.customer.boostPropose('ada', INPUT), /Not ready to boost: payment method: .*Run setup_check/);

  const music = await setup({ eligible: false });
  await assert.rejects(music.customer.boostPropose('ada', INPUT), /Meta can't boost that post: It uses copyrighted music/);

  const uncapped = await setup({ assets: { pages: [{ id: 'page-1', name: 'Acme', instagram: { id: 'ig-1', username: 'acmebrand' } }], adAccounts: [account({ spendCap: '0' })] } });
  await assert.rejects(uncapped.customer.boostPropose('ada', INPUT), /Acme ads has no spend limit/);
  const named = await uncapped.customer.boostPropose('ada', { ...INPUT, spend_limit: 100 });
  assert.deepEqual(named.boost.spend_limit, { amount: 100, current: null });
  assert.match(terms(named.boost)[4]!.value, /\$100.00 on Acme ads, new/);
});

test('approving sets the spend limit where it changes, then runs the plan as proposed', async () => {
  const { customer, asked } = await setup();
  const { boost } = await customer.boostPropose('ada', { ...INPUT, spend_limit: 60 });
  const approved = (await customer.boostApprove('ada', boost.id)).boost;
  assert.equal(approved.status, 'running');
  assert.deepEqual(asked.caps, [60], 'written in dollars, as Meta takes it');
  assert.deepEqual(asked.plans, [{
    account: 'act_1', page: 'page-1', instagram: 'ig-1', media: 'm-1', name: `CMOKit boost ${boost.id}`,
    budget: 500, per: 'day', start: boost.start, end: boost.end,
    audience: { countries: ['US'], age_min: 18, age_max: 65 }, special_ad_categories: [],
  }]);
  await assert.rejects(customer.boostApprove('ada', boost.id), /running, not waiting for approval/, 'one approval runs once');

  const same = await setup();
  const kept = (await same.customer.boostPropose('ada', INPUT)).boost;
  await same.customer.boostApprove('ada', kept.id);
  assert.deepEqual(same.asked.caps, [], 'an unchanged limit is left as it is');
});

test('a proposal expires after an hour, and a refusal partway leaves the campaign paused', async () => {
  const stale = await setup();
  const { boost } = await stale.customer.boostPropose('ada', INPUT);
  stale.wait(3_600_000);
  await assert.rejects(stale.customer.boostApprove('ada', boost.id), /expired/);
  assert.equal((await stale.customer.boostResults()).boosts[0]!.status, 'expired');
  assert.deepEqual(stale.asked.plans, []);

  const refused = await setup({ refuse: 'ad set' });
  const failed = (await refused.customer.boostApprove('ada', (await refused.customer.boostPropose('ada', INPUT)).boost.id)).boost;
  assert.equal(failed.status, 'failed');
  assert.equal(failed.failure, 'Meta refused: The daily budget is below the minimum. The campaign it made is paused, so it spends nothing.');
});

test('results are read again from Meta for each running boost and kept with it', async () => {
  const { customer, asked } = await setup();
  const { boost } = await customer.boostPropose('ada', INPUT);
  await customer.boostPropose('ada', INPUT);
  await customer.boostApprove('ada', boost.id);
  const { boosts } = await customer.boostResults();
  assert.equal(boosts.length, 2);
  assert.deepEqual(asked.results, ['system-token ad-1'], 'only the running one is read');
  const running = boosts.find((b) => b.id === boost.id)!;
  assert.deepEqual(running.results, { delivery: 'ACTIVE', spend: 4.2, impressions: 900, reach: 700, clicks: 12, read_at: new Date(T0).toISOString() });
  assert.deepEqual(running.made, { campaign: 'c-1', ad_set: 's-1', creative: 'cr-1', ad: 'ad-1' });
  assert.deepEqual(numbers(running), [
    { label: 'Spent', value: '$4.20' }, { label: 'Reach', value: '700' }, { label: 'Impressions', value: '900' }, { label: 'Clicks', value: '12' },
  ]);
});

test('a boost kept before boosts named their platform is a Meta boost, with what it made kept', async () => {
  const sql = sqlite();
  const deps = { vault: aesGcmVault(KEY), events: eventsStandIn().events, now: () => T0 };
  new Customer(sql, deps);
  const old = { id: 'bold1', status: 'failed', piece: null, proposed_at: new Date(T0).toISOString(), meta: { campaign: 'c-9' } };
  sql.all('INSERT INTO boosts (id, at, record) VALUES (?, ?, ?)', old.id, T0, JSON.stringify(old));
  const { boosts } = await new Customer(sql, deps).boostResults();
  assert.equal(boosts[0]!.platform, 'meta');
  assert.deepEqual(boosts[0]!.made, { campaign: 'c-9' });
  assert.equal('meta' in boosts[0]!, false, 'nothing is left under the old name');
});

test('the Graph client boosts a post with a paused campaign it starts last, and reads its results', async () => {
  const calls: { method: string; path: string; params: Record<string, string> }[] = [];
  const ids: Record<string, string> = { '/act_1/campaigns': 'c-1', '/act_1/adsets': 's-1', '/act_1/adcreatives': 'cr-1', '/act_1/ads': 'ad-1' };
  const fetch = async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input));
    const path = url.pathname.replace(/^\/v[\d.]+/, '');
    const params = init?.method === 'POST' ? Object.fromEntries(new URLSearchParams(String(init.body))) : Object.fromEntries(url.searchParams);
    calls.push({ method: init?.method ?? 'GET', path, params });
    if (path === '/m-1') return Response.json({ boost_eligibility_info: { eligible_to_boost: false, boost_ineligible_reason: 'copyrighted music' } });
    if (path === '/ad-1') return Response.json({ effective_status: 'IN_PROCESS' });
    if (path === '/ad-1/insights') return Response.json({ data: [{ spend: '4.20', impressions: '900', reach: '700', clicks: '12' }] });
    return Response.json(ids[path] ? { id: ids[path] } : { success: true });
  };
  const ads = metaAdsApp({ appId: 'app', appSecret: 'shh', configId: 'ads', redirectUri: 'https://app.example/cb', fetch: fetch as typeof globalThis.fetch });

  assert.deepEqual(await ads.boostable('t', 'm-1'), { eligible: false, reasons: ['copyrighted music'] });
  await ads.spendCap('t', 'act_1', 60);
  const made: object[] = [];
  await ads.boost('t', {
    account: 'act_1', page: 'page-1', instagram: 'ig-1', media: 'm-1', name: 'CMOKit boost b1', budget: 500, per: 'day',
    start: later(0), end: later(7), audience: { countries: ['US'], age_min: 18, age_max: 65 }, special_ad_categories: [],
  }, (ids) => made.push(ids));
  const posts = calls.filter((c) => c.method === 'POST');
  assert.deepEqual(posts.map((c) => c.path), ['/act_1', '/act_1/campaigns', '/act_1/adsets', '/act_1/adcreatives', '/act_1/ads', '/c-1']);
  assert.equal(posts[0]!.params.spend_cap, '60');
  assert.equal(posts[1]!.params.status, 'PAUSED');
  assert.equal(posts[1]!.params.special_ad_categories, '[]');
  assert.equal(posts[2]!.params.daily_budget, '500');
  assert.deepEqual(JSON.parse(posts[2]!.params.targeting!), {
    geo_locations: { countries: ['US'] }, age_min: 18, age_max: 65, publisher_platforms: ['instagram'], targeting_automation: { advantage_audience: 0 },
  });
  assert.deepEqual([posts[3]!.params.object_id, posts[3]!.params.instagram_user_id, posts[3]!.params.source_instagram_media_id], ['page-1', 'ig-1', 'm-1']);
  assert.equal(posts[4]!.params.creative, '{"creative_id":"cr-1"}');
  assert.equal(posts[5]!.params.status, 'ACTIVE', 'the campaign starts last');
  assert.deepEqual(made, [{ campaign: 'c-1' }, { ad_set: 's-1' }, { creative: 'cr-1' }, { ad: 'ad-1' }]);
  assert.ok(calls.every((c) => c.params.access_token === 't'));

  assert.deepEqual(await ads.results('t', 'ad-1'), { delivery: 'IN_PROCESS', spend: 4.2, impressions: 900, reach: 700, clicks: 12 });
});

test('a boost for an experiment shows its hypothesis, metric, win bar and read date, and a closed or undesigned one is refused', async () => {
  const { customer } = await setup();
  const design = {
    variable: 'the hook', held: 'length, music and caption', metric: 'follows per dollar', prediction: '1.5 times the offer hook',
    vehicle: 'paid', read_on: '2026-11-16', detects: 'only a large difference at this budget', win_bar: 'at least 3 follows and 1.5 times the next piece per dollar',
    tiebreakers: ['hook rate'], certainty: 'directional',
  };
  const { id } = await customer.experimentSave('ada', { step: 'proposed', hypothesis: 'Because founders reply to the tension, we believe a tension hook wins.', why: 'Replies quote it.' });
  await assert.rejects(customer.boostPropose('ada', { ...INPUT, experiment: id }), /has no design yet/);
  await customer.experimentSave('ada', { id, step: 'designed', design });

  const { boost } = await customer.boostPropose('ada', { ...INPUT, experiment: id });
  assert.deepEqual(boost.experiment, {
    id, hypothesis: 'Because founders reply to the tension, we believe a tension hook wins.', metric: 'follows per dollar',
    win_bar: 'at least 3 follows and 1.5 times the next piece per dollar', read_on: '2026-11-16',
  });
  assert.deepEqual(terms(boost).slice(5), [
    { label: 'Testing', value: `${id}: Because founders reply to the tension, we believe a tension hook wins.` },
    { label: 'Judged by', value: 'follows per dollar; a win is at least 3 follows and 1.5 times the next piece per dollar' },
    { label: 'Read on', value: 'Nov 16, 2026' },
  ]);

  await customer.brandChange('ada', { approved: true, base_version: 0, reason: 'The table is promoted', offers: [{ id: 'table', name: 'Table', pattern: 'series' }] });
  const piece = await customer.pieceSave('ada', { signal: 'planned', week: '2026-W46', offer: 'table', format: 'teaser', kind: 'reel', audience: 'primary', destination: 'https://table.example/', experiment: id } as never);
  assert.equal((await customer.boostPropose('ada', { ...INPUT, piece: piece.id })).boost.experiment?.id, id, 'the piece\'s experiment when none is named');

  await customer.experimentSave('ada', { id, step: 'abandoned', reason: 'The post was taken down' });
  await assert.rejects(customer.boostPropose('ada', { ...INPUT, experiment: id }), /is abandoned/);
});
