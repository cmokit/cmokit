import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  Customer,
  MIGRATIONS,
  MetaError,
  Refusal,
  aesGcmVault,
  migrate,
  metaAdsApp,
  type InstagramApp,
  type MetaAdAccount,
  type MetaAdsApp,
  type MetaAssets,
  type MetaBoostChange,
  type MetaBoostPlan,
} from '../src/index.ts';
import { changes, numbers, terms } from '../apps/boost/view.ts';
import { boostArgs, boostFormOf, goalName } from '../apps/make/view.ts';
import { brandSave, eventsStandIn, KEY, NO_POSTING, sqlite, T0 } from './fixtures.ts';

const POST = 'https://www.instagram.com/reel/ABC123/';
const DAY = 86_400_000;
const later = (days: number) => new Date(T0 + days * DAY).toISOString();

const account = (change: Partial<MetaAdAccount> = {}): MetaAdAccount => ({
  id: 'act_1',
  name: 'Acme ads',
  currency: 'USD',
  status: 'active',
  code: 1,
  disableReason: 0,
  funded: true,
  spendCap: '50000',
  tasks: ['MANAGE', 'ADVERTISE', 'ANALYZE'],
  instagram: ['ig-1'],
  dsa: null,
  business: 'biz-1',
  ...change,
});

/** A customer with Meta ads and Instagram connected, whose Meta answers as `meta` says, and what it was asked. */
async function setup(
  meta: { assets?: MetaAssets; eligible?: boolean; refuse?: 'ad set' | 'change' } = {},
) {
  let now = T0;
  // A call to Meta named here waits until the test lets it go, so a second request can run meanwhile.
  const held: {
    boost?: { reached: () => void; opened: Promise<void> };
    results?: { reached: () => void; opened: Promise<void> };
  } = {};
  const hold = (call: 'boost' | 'results') => {
    let open!: () => void;
    const reached = new Promise<void>((resolve) => {
      held[call] = {
        reached: resolve,
        opened: new Promise<void>((done) => {
          open = () => {
            delete held[call];
            done();
          };
        }),
      };
    });
    return { reached, open: () => open() };
  };
  const asked = {
    caps: [] as number[],
    plans: [] as MetaBoostPlan[],
    results: [] as string[],
    changes: [] as (MetaBoostChange & { made: object })[],
    lookups: [] as string[],
  };
  const assets = meta.assets ?? {
    pages: [{ id: 'page-1', name: 'Acme', instagram: { id: 'ig-1', username: 'acmebrand' } }],
    adAccounts: [account()],
  };
  const app: InstagramApp = {
    loginUrl: () => '',
    connect: async () => ({ token: '', id: '', username: '', page: null }),
    reelComments: async () => ({ reels: 0, comments: [] }),
    recent: async () => [],
    threads: async () => [],
    thread: async () => {
      throw new Error('No conversations');
    },
    reply: async () => '',
    ...NO_POSTING,
    post: async (token, ig, post) =>
      token === 'portfolio-token' && ig === 'ig-1' && (post === POST || post === 'm-1')
        ? { id: 'm-1', link: POST, caption: 'Supper night is back', kind: 'Reel' }
        : null,
  };
  const ads: MetaAdsApp = {
    loginUrl: () => '',
    connect: async () => ({ token: '', id: '', adAccounts: [] }),
    assets: async () => assets,
    locales: async (_token, q) =>
      [
        { key: 6, name: 'English (US)' },
        { key: 24, name: 'English (UK)' },
      ].filter((l) => l.name.toLowerCase().startsWith(q.toLowerCase())),
    async partnership(token, business, ig, code) {
      asked.lookups.push(`${token} ${business} ${ig} ${code}`);
      if (code === 'GOOD-CODE')
        return {
          id: 'cm-9',
          link: 'https://www.instagram.com/reel/CRE8/',
          caption: 'My night at Supper',
          kind: 'video',
          eligibility: 'AD_READY',
          errors: [],
        };
      if (code === 'MUSIC-CODE')
        return {
          id: 'cm-8',
          link: '',
          caption: '',
          kind: 'video',
          eligibility: 'INELIGIBLE',
          errors: ['This reel uses copyrighted music'],
        };
      return null;
    },
    boostable: async () =>
      meta.eligible === false
        ? { eligible: false, reasons: ['It uses copyrighted music'] }
        : { eligible: true, reasons: [] },
    async spendCap(token, id, limit) {
      assert.equal(token, 'system-token');
      assert.equal(id, 'act_1');
      asked.caps.push(limit);
    },
    async boost(_token, plan, made) {
      asked.plans.push(plan);
      if (held.boost) {
        held.boost.reached();
        await held.boost.opened;
      }
      made({ campaign: 'c-1' });
      if (meta.refuse === 'ad set')
        throw new MetaError('The daily budget is below the minimum.', 100);
      made({ ad_set: 's-1', creative: 'cr-1', ad: 'ad-1' });
    },
    async results(token, ad) {
      asked.results.push(`${token} ${ad}`);
      if (held.results) {
        held.results.reached();
        await held.results.opened;
      }
      return {
        delivery: 'ACTIVE',
        spend: 4.2,
        impressions: 900,
        reach: 700,
        clicks: 12,
        link_clicks: 3,
        conversations: 2,
      };
    },
    async change(token, made, change) {
      assert.equal(token, 'system-token');
      if (meta.refuse === 'change')
        throw new MetaError('The budget is below the amount already spent.', 100, {
          subcode: 1885650,
          trace: 'AbcTrace',
        });
      asked.changes.push({ made, ...change });
    },
  };
  const customer = new Customer(sqlite(), {
    vault: aesGcmVault(KEY),
    events: eventsStandIn().events,
    instagram: app,
    meta: ads,
    now: () => now,
  });
  await customer.metaSave('ada', 'su-1', 'system-token', []);
  await customer.instagramSave('ada', 'ig-1', 'acmebrand', 'portfolio-token');
  return {
    customer,
    asked,
    hold,
    wait: (ms: number) => {
      now += ms;
    },
  };
}

const INPUT = {
  platform: 'meta',
  post: POST,
  budget: 5,
  per: 'day' as const,
  end: later(7),
  countries: ['us'],
};

test('a proposal says exactly what runs and the most it can cost, and nothing is spent yet', async () => {
  const { customer, asked } = await setup();
  const { boost } = await customer.boostPropose('ada', INPUT);
  assert.equal(boost.status, 'proposed');
  assert.equal(boost.platform, 'meta');
  assert.deepEqual(boost.post, {
    id: 'm-1',
    link: POST,
    caption: 'Supper night is back',
    kind: 'Reel',
  });
  assert.deepEqual(
    boost.audience,
    { name: null, countries: ['US'], place: null, age_min: 18, age_max: 65, languages: [] },
    "countries given name no audience of the brand's",
  );
  assert.equal(boost.dsa, null);
  assert.equal(boost.most, 35, '$5 a day for seven days');
  assert.deepEqual(
    boost.spend_limit,
    { amount: 500, current: 500 },
    "the account's own limit, read in cents",
  );
  assert.equal(boost.expires_at, new Date(T0 + 3_600_000).toISOString());
  assert.deepEqual(asked, { caps: [], plans: [], results: [], changes: [], lookups: [] });
  assert.equal(boost.partnership, null);
  assert.deepEqual(
    terms(boost).map((l) => l.label),
    ['Goal', 'Post', 'Budget', 'Dates', 'Audience', 'Spend limit', 'Test'],
  );
  assert.equal(boost.goal, 'engagement', 'engagement when no goal is named');
  assert.equal(boost.link, null);
  assert.equal(terms(boost)[0]!.value, 'Engagement on the post');
  assert.equal(boost.experiment, null);
  assert.equal(terms(boost)[6]!.value, 'None: a plain boost, not an experiment');
  assert.equal(terms(boost)[2]!.value, '$5.00 a day, $35.00 at most');
  assert.equal(terms(boost)[4]!.value, 'Ages 18 to 65+ in US');
});

test("a proposal is refused for bad terms, a setup gap, a post Meta can't boost, or no spend limit", async () => {
  const { customer } = await setup();
  await assert.rejects(customer.boostPropose('ada', { ...INPUT, budget: 0 }), /above zero/);
  await assert.rejects(
    customer.boostPropose('ada', { ...INPUT, platform: 'linkedin' }),
    /platform must be one of meta/,
  );
  await assert.rejects(
    customer.boostPropose('ada', { ...INPUT, end: later(0.5) }),
    /daily budget needs more than a day/,
  );
  await assert.rejects(
    customer.boostPropose('ada', { ...INPUT, countries: ['USA'] }),
    /two-letter codes/,
  );
  await assert.rejects(customer.boostPropose('ada', { ...INPUT, age_min: 16 }), /18 to 65/);
  await assert.rejects(
    customer.boostPropose('ada', { ...INPUT, post: 'https://www.instagram.com/p/OTHER/' }),
    /not among the brand's recent/,
  );

  const unfunded = await setup({
    assets: {
      pages: [{ id: 'page-1', name: 'Acme', instagram: { id: 'ig-1', username: 'acmebrand' } }],
      adAccounts: [account({ funded: false })],
    },
  });
  await assert.rejects(
    unfunded.customer.boostPropose('ada', INPUT),
    /Not ready to boost: payment method: .*Run setup_check/,
  );

  const music = await setup({ eligible: false });
  await assert.rejects(
    music.customer.boostPropose('ada', INPUT),
    /Meta can't boost that post: It uses copyrighted music/,
  );

  const uncapped = await setup({
    assets: {
      pages: [{ id: 'page-1', name: 'Acme', instagram: { id: 'ig-1', username: 'acmebrand' } }],
      adAccounts: [account({ spendCap: '0' })],
    },
  });
  await assert.rejects(uncapped.customer.boostPropose('ada', INPUT), /Acme ads has no spend limit/);
  const named = await uncapped.customer.boostPropose('ada', { ...INPUT, spend_limit: 100 });
  assert.deepEqual(named.boost.spend_limit, { amount: 100, current: null });
  assert.match(terms(named.boost)[5]!.value, /\$100.00 on Acme ads, new/);
});

test('approving sets the spend limit where it changes, then runs the plan as proposed', async () => {
  const { customer, asked } = await setup();
  const { boost } = await customer.boostPropose('ada', { ...INPUT, spend_limit: 60 });
  const approved = (await customer.boostApprove('ada', boost.id)).boost;
  assert.equal(approved.status, 'running');
  assert.deepEqual(asked.caps, [60], 'written in dollars, as Meta takes it');
  assert.deepEqual(asked.plans, [
    {
      account: 'act_1',
      page: 'page-1',
      instagram: 'ig-1',
      media: 'm-1',
      name: `CMOKit boost ${boost.id}`,
      budget: 500,
      per: 'day',
      start: boost.start,
      end: boost.end,
      audience: { countries: ['US'], place: null, age_min: 18, age_max: 65, locales: [] },
      special_ad_categories: [],
    },
  ]);
  await assert.rejects(
    customer.boostApprove('ada', boost.id),
    /running, not waiting for approval/,
    'one approval runs once',
  );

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
  const failed = (
    await refused.customer.boostApprove(
      'ada',
      (await refused.customer.boostPropose('ada', INPUT)).boost.id,
    )
  ).boost;
  assert.equal(failed.status, 'failed');
  assert.equal(
    failed.failure,
    'Meta refused: The daily budget is below the minimum. The campaign it made is paused, so it spends nothing.',
  );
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
  assert.deepEqual(running.results, {
    delivery: 'ACTIVE',
    spend: 4.2,
    impressions: 900,
    reach: 700,
    clicks: 12,
    link_clicks: 3,
    conversations: 2,
    read_at: new Date(T0).toISOString(),
  });
  assert.deepEqual(running.made, { campaign: 'c-1', ad_set: 's-1', creative: 'cr-1', ad: 'ad-1' });
  assert.deepEqual(numbers(running), [
    { label: 'Spent', value: '$4.20' },
    { label: 'Reach', value: '700' },
    { label: 'Impressions', value: '900' },
    { label: 'Clicks', value: '12' },
  ]);
});

test('a boost kept before boosts named their platform or goal is a Meta boost for engagement, with what it made kept', async () => {
  const sql = sqlite();
  const deps = { vault: aesGcmVault(KEY), events: eventsStandIn().events, now: () => T0 };
  migrate(sql, MIGRATIONS.slice(0, 2));
  const old = {
    id: 'bold1',
    status: 'failed',
    piece: null,
    proposed_at: new Date(T0).toISOString(),
    meta: { campaign: 'c-9' },
  };
  sql.all('INSERT INTO boosts (id, at, record) VALUES (?, ?, ?)', old.id, T0, JSON.stringify(old));
  const { boosts } = await new Customer(sql, deps).boostResults();
  assert.equal(boosts[0]!.platform, 'meta');
  assert.equal(boosts[0]!.goal, 'engagement', 'every boost before goals was for engagement');
  assert.equal(boosts[0]!.link, null);
  assert.deepEqual(boosts[0]!.made, { campaign: 'c-9' });
  assert.equal('meta' in boosts[0]!, false, 'nothing is left under the old name');
});

test('the Graph client boosts a post with a paused campaign it starts last, and reads its results', async () => {
  const calls: { method: string; path: string; params: Record<string, string> }[] = [];
  const ids: Record<string, string> = {
    '/act_1/campaigns': 'c-1',
    '/act_1/adsets': 's-1',
    '/act_1/adcreatives': 'cr-1',
    '/act_1/ads': 'ad-1',
  };
  const fetch = async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input));
    const path = url.pathname.replace(/^\/v[\d.]+/, '');
    const params =
      init?.method === 'POST'
        ? Object.fromEntries(new URLSearchParams(String(init.body)))
        : Object.fromEntries(url.searchParams);
    calls.push({ method: init?.method ?? 'GET', path, params });
    if (path === '/m-1')
      return Response.json({
        boost_eligibility_info: {
          eligible_to_boost: false,
          boost_ineligible_reason: 'copyrighted music',
        },
      });
    if (path === '/ad-1') return Response.json({ effective_status: 'IN_PROCESS' });
    if (path === '/ad-1/insights') {
      return Response.json({
        data: [
          {
            spend: '4.20',
            impressions: '900',
            reach: '700',
            clicks: '12',
            inline_link_clicks: '3',
            actions: [
              { action_type: 'link_click', value: '3' },
              { action_type: 'onsite_conversion.messaging_conversation_started_7d', value: '2' },
            ],
          },
        ],
      });
    }
    return Response.json(ids[path] ? { id: ids[path] } : { success: true });
  };
  const ads = metaAdsApp({
    appId: 'app',
    appSecret: 'shh',
    configId: 'ads',
    redirectUri: 'https://app.example/cb',
    fetch: fetch as typeof globalThis.fetch,
  });

  assert.deepEqual(await ads.boostable('t', 'm-1'), {
    eligible: false,
    reasons: ['copyrighted music'],
  });
  await ads.spendCap('t', 'act_1', 60);
  const made: object[] = [];
  await ads.boost(
    't',
    {
      account: 'act_1',
      page: 'page-1',
      instagram: 'ig-1',
      media: 'm-1',
      name: 'CMOKit boost b1',
      budget: 500,
      per: 'day',
      start: later(0),
      end: later(7),
      audience: { countries: ['US'], place: null, age_min: 18, age_max: 65, locales: [] },
      special_ad_categories: [],
    },
    (ids) => made.push(ids),
  );
  const posts = calls.filter((c) => c.method === 'POST');
  assert.deepEqual(
    posts.map((c) => c.path),
    ['/act_1', '/act_1/campaigns', '/act_1/adsets', '/act_1/adcreatives', '/act_1/ads', '/c-1'],
  );
  assert.equal(posts[0]!.params.spend_cap, '60');
  assert.equal(posts[1]!.params.status, 'PAUSED');
  assert.equal(posts[1]!.params.objective, 'OUTCOME_ENGAGEMENT');
  assert.deepEqual(
    [posts[2]!.params.optimization_goal, posts[2]!.params.destination_type],
    ['POST_ENGAGEMENT', 'ON_POST'],
  );
  assert.equal(posts[3]!.params.call_to_action, undefined, 'a boost for engagement adds no link');
  assert.equal(posts[2]!.params.dsa_payor, undefined, 'no payor outside the EU');
  assert.equal(posts[1]!.params.special_ad_categories, '[]');
  assert.equal(posts[2]!.params.daily_budget, '500');
  assert.deepEqual(JSON.parse(posts[2]!.params.targeting!), {
    geo_locations: { countries: ['US'] },
    age_min: 18,
    age_max: 65,
    publisher_platforms: ['instagram'],
    targeting_automation: { advantage_audience: 0 },
  });
  assert.deepEqual(
    [
      posts[3]!.params.object_id,
      posts[3]!.params.instagram_user_id,
      posts[3]!.params.source_instagram_media_id,
    ],
    ['page-1', 'ig-1', 'm-1'],
  );
  assert.equal(posts[4]!.params.creative, '{"creative_id":"cr-1"}');
  assert.equal(posts[5]!.params.status, 'ACTIVE', 'the campaign starts last');
  assert.deepEqual(made, [
    { campaign: 'c-1' },
    { ad_set: 's-1' },
    { creative: 'cr-1' },
    { ad: 'ad-1' },
  ]);
  assert.ok(calls.every((c) => c.params.access_token === 't'));

  assert.deepEqual(await ads.results('t', 'ad-1'), {
    delivery: 'IN_PROCESS',
    spend: 4.2,
    impressions: 900,
    reach: 700,
    clicks: 12,
    link_clicks: 3,
    conversations: 2,
  });
  assert.equal(
    calls.find((c) => c.path === '/ad-1/insights')!.params.fields,
    'spend,impressions,reach,clicks,inline_link_clicks,actions',
  );
});

test('a boost for an experiment shows its hypothesis, metric, win bar and read date, and a closed or undesigned one is refused', async () => {
  const { customer } = await setup();
  const design = {
    variable: 'the hook',
    held: 'length, music and caption',
    metric: { count: 'follows', per: 'dollar' },
    prediction: '1.5 times the offer hook',
    vehicle: 'paid',
    detects: 'only a large difference at this budget',
    win_bar: { at_least: 3, times: 1.5 },
    tiebreakers: [{ count: 'hook_rate', per: 'piece' }],
    certainty: 'directional',
  };
  const { id } = await customer.experimentSave('ada', {
    step: 'proposed',
    hypothesis: 'Because founders reply to the tension, we believe a tension hook wins.',
    why: 'Replies quote it.',
  });
  await assert.rejects(
    customer.boostPropose('ada', { ...INPUT, experiment: id }),
    /has no design yet/,
  );
  await customer.experimentSave('ada', { id, step: 'designed', design });

  const { boost } = await customer.boostPropose('ada', { ...INPUT, experiment: id });
  assert.deepEqual(boost.experiment, {
    id,
    hypothesis: 'Because founders reply to the tension, we believe a tension hook wins.',
    metric: 'follows per dollar',
    win_bar: "at least 3 follows and 1.5 times the next piece's follows per dollar",
    read_on: null,
    reads: 'the day after its last boost ends',
  });
  assert.deepEqual(terms(boost).slice(6), [
    {
      label: 'Testing',
      value: `${id}: Because founders reply to the tension, we believe a tension hook wins.`,
    },
    {
      label: 'Judged by',
      value:
        "follows per dollar; a win is at least 3 follows and 1.5 times the next piece's follows per dollar",
    },
    { label: 'Read', value: 'The day after its last boost ends' },
  ]);

  await brandSave(customer, 'ada', {
    base_version: 0,
    reason: 'The supper is promoted',
    offers: [{ id: 'supper', name: 'Supper', pattern: 'series' }],
  });
  const piece = await customer.pieceSave('ada', {
    signal: 'planned',
    week: '2026-W46',
    offer: 'supper',
    format: 'teaser',
    kind: 'reel',
    audience: 'primary',
    destination: 'https://supper.example/',
    experiment: id,
  } as never);
  assert.equal(
    (await customer.boostPropose('ada', { ...INPUT, piece: piece.id })).boost.experiment?.id,
    id,
    "the piece's experiment when none is named",
  );

  await customer.experimentSave('ada', {
    id,
    step: 'abandoned',
    reason: 'The post was taken down',
  });
  await assert.rejects(customer.boostPropose('ada', { ...INPUT, experiment: id }), /is abandoned/);
});

test("a boost for visits sends people to the piece's tracked link for Instagram, and needs a piece posted there", async () => {
  const { customer, asked } = await setup();
  await brandSave(customer, 'ada', {
    base_version: 0,
    reason: 'The supper is promoted',
    offers: [{ id: 'supper', name: 'Supper', pattern: 'series' }],
  });
  const piece = await customer.pieceSave('ada', {
    signal: 'planned',
    week: '2026-W46',
    offer: 'supper',
    format: 'teaser',
    kind: 'reel',
    audience: 'primary',
    destination: 'https://supper.example/join',
  } as never);
  const link = `https://supper.example/join?utm_source=instagram&utm_medium=social&utm_campaign=supper&utm_content=${piece.id}`;

  const { boost } = await customer.boostPropose('ada', {
    ...INPUT,
    goal: 'visits',
    piece: piece.id,
  });
  assert.equal(boost.goal, 'visits');
  assert.equal(boost.link, link);
  assert.deepEqual(
    terms(boost).slice(0, 2),
    [
      { label: 'Goal', value: 'Visits to supper.example' },
      { label: 'Tracked link', value: link },
    ],
    'the person approves the whole link its visits are counted by',
  );
  await customer.boostApprove('ada', boost.id);
  assert.equal(
    asked.plans[0]!.link,
    link,
    'the plan carries the link, so Meta runs it for link clicks',
  );
  const read = (await customer.boostResults()).boosts[0]!;
  assert.deepEqual(
    numbers(read).slice(3),
    [
      { label: 'Link clicks', value: '3' },
      { label: 'Per link click', value: '$1.40' },
    ],
    'judged by clicks on its link, not all 12 clicks',
  );

  await assert.rejects(
    customer.boostPropose('ada', { ...INPUT, goal: 'visits' }),
    /Give the piece it promotes/,
  );
  const tiktok = await customer.pieceSave('ada', {
    signal: 'planned',
    week: '2026-W46',
    offer: 'supper',
    format: 'teaser',
    kind: 'reel',
    audience: 'primary',
    destination: 'https://supper.example/',
    platforms: ['tiktok'],
  } as never);
  await assert.rejects(
    customer.boostPropose('ada', { ...INPUT, goal: 'visits', piece: tiktok.id }),
    /isn't posted on Instagram/,
  );
  await assert.rejects(customer.boostPropose('ada', { ...INPUT, goal: 'sales' }), /goal/);
});

test('the Graph client runs a boost for visits as a traffic campaign for link clicks, with the link on the post', async () => {
  const calls: { path: string; params: Record<string, string> }[] = [];
  const fetch = async (input: string | URL | Request, init?: RequestInit) => {
    const path = new URL(String(input)).pathname.replace(/^\/v[\d.]+/, '');
    calls.push({ path, params: Object.fromEntries(new URLSearchParams(String(init?.body))) });
    return Response.json({ id: `${path.split('/').pop()}-1` });
  };
  const ads = metaAdsApp({
    appId: 'app',
    appSecret: 'shh',
    configId: 'ads',
    redirectUri: 'https://app.example/cb',
    fetch: fetch as typeof globalThis.fetch,
  });
  await ads.boost(
    't',
    {
      account: 'act_1',
      page: 'page-1',
      instagram: 'ig-1',
      media: 'm-1',
      name: 'CMOKit boost b1',
      budget: 500,
      per: 'day',
      start: later(0),
      end: later(7),
      audience: { countries: ['US'], place: null, age_min: 18, age_max: 65, locales: [] },
      special_ad_categories: [],
      link: 'https://supper.example/join?utm_content=p1',
    },
    () => {},
  );
  const at = (path: string) => calls.find((c) => c.path === path)!.params;
  assert.equal(at('/act_1/campaigns').objective, 'OUTCOME_TRAFFIC');
  assert.deepEqual(
    [
      at('/act_1/adsets').optimization_goal,
      at('/act_1/adsets').destination_type,
      at('/act_1/adsets').billing_event,
    ],
    ['LINK_CLICKS', 'WEBSITE', 'IMPRESSIONS'],
  );
  assert.equal(
    at('/act_1/adcreatives').source_instagram_media_id,
    'm-1',
    "still the brand's own post",
  );
  assert.deepEqual(JSON.parse(at('/act_1/adcreatives').call_to_action!), {
    type: 'LEARN_MORE',
    value: { link: 'https://supper.example/join?utm_content=p1' },
  });
});

test("a boost for messages sends people to the brand's Instagram inbox and is judged by the conversations it starts", async () => {
  const { customer, asked } = await setup();
  const { boost } = await customer.boostPropose('ada', { ...INPUT, goal: 'messages' });
  assert.deepEqual([boost.goal, boost.link, boost.inbox], ['messages', null, 'acmebrand']);
  assert.deepEqual(terms(boost).slice(0, 3), [
    { label: 'Goal', value: 'Messages to @acmebrand' },
    { label: 'Button', value: 'Send message' },
    { label: 'Post', value: boost.post.caption || boost.post.link },
  ]);
  await customer.boostApprove('ada', boost.id);
  assert.equal(asked.plans[0]!.messages, true, 'the plan asks Meta for conversations');
  assert.equal(asked.plans[0]!.link, undefined);
  const read = (await customer.boostResults()).boosts[0]!;
  assert.deepEqual(
    numbers(read).slice(3),
    [
      { label: 'Conversations', value: '2' },
      { label: 'Per conversation', value: '$2.10' },
    ],
    'judged by conversations started, not all 12 clicks',
  );
});

test('the Graph client runs a boost for messages as an engagement campaign for conversations, with Send message on the post', async () => {
  const calls: { path: string; params: Record<string, string> }[] = [];
  const fetch = async (input: string | URL | Request, init?: RequestInit) => {
    const path = new URL(String(input)).pathname.replace(/^\/v[\d.]+/, '');
    calls.push({ path, params: Object.fromEntries(new URLSearchParams(String(init?.body))) });
    return Response.json({ id: `${path.split('/').pop()}-1` });
  };
  const ads = metaAdsApp({
    appId: 'app',
    appSecret: 'shh',
    configId: 'ads',
    redirectUri: 'https://app.example/cb',
    fetch: fetch as typeof globalThis.fetch,
  });
  await ads.boost(
    't',
    {
      account: 'act_1',
      page: 'page-1',
      instagram: 'ig-1',
      media: 'm-1',
      name: 'CMOKit boost b1',
      budget: 500,
      per: 'day',
      start: later(0),
      end: later(7),
      audience: { countries: ['US'], place: null, age_min: 18, age_max: 65, locales: [] },
      special_ad_categories: [],
      messages: true,
    },
    () => {},
  );
  const at = (path: string) => calls.find((c) => c.path === path)!.params;
  assert.equal(at('/act_1/campaigns').objective, 'OUTCOME_ENGAGEMENT');
  assert.deepEqual(
    [
      at('/act_1/adsets').optimization_goal,
      at('/act_1/adsets').destination_type,
      at('/act_1/adsets').billing_event,
    ],
    ['CONVERSATIONS', 'INSTAGRAM_DIRECT', 'IMPRESSIONS'],
  );
  assert.deepEqual(JSON.parse(at('/act_1/adsets').promoted_object!), { page_id: 'page-1' });
  assert.equal(
    at('/act_1/adcreatives').source_instagram_media_id,
    'm-1',
    "still the brand's own post",
  );
  assert.deepEqual(JSON.parse(at('/act_1/adcreatives').call_to_action!), {
    type: 'INSTAGRAM_MESSAGE',
    value: { link: 'https://www.instagram.com' },
  });
});

/** A boost approved and running: $5 a day for seven days, $35 at most. */
async function running(meta: { refuse?: 'change' } = {}) {
  const made = await setup(meta);
  const { boost } = await made.customer.boostPropose('ada', INPUT);
  await made.customer.boostApprove('ada', boost.id);
  return { ...made, id: boost.id };
}

test('pausing, stopping, a lower budget and an earlier end take effect at once, since they only lower spend', async () => {
  const { customer, asked, id } = await running();
  const made = { campaign: 'c-1', ad_set: 's-1' };
  const paused = (await customer.boostChange('ada', id, { action: 'pause' })).boost;
  assert.equal(paused.status, 'paused');
  assert.deepEqual(paused.changed, { by: 'ada', at: new Date(T0).toISOString() });
  await assert.rejects(customer.boostChange('ada', id, { action: 'pause' }), /already paused/);

  const lower = (await customer.boostChange('ada', id, { budget: 3, end: later(5) })).boost;
  assert.deepEqual(
    [lower.budget, lower.end, lower.most],
    [{ amount: 3, per: 'day' }, later(5), 15],
  );
  assert.equal(lower.change, undefined, 'nothing waits for approval');

  const stopped = (await customer.boostChange('ada', id, { action: 'stop' })).boost;
  assert.equal(stopped.status, 'stopped');
  assert.deepEqual(asked.changes, [
    { made, status: 'PAUSED' },
    { made, budget: { amount: 300, per: 'day' }, end: later(5) },
    { made, status: 'ARCHIVED' },
  ]);
  await assert.rejects(
    customer.boostChange('ada', id, { action: 'restart' }),
    /stopped, so there is nothing running to change/,
  );
  assert.equal((await customer.boostResults()).boosts[0]!.status, 'stopped');
});

test('a restart, a higher budget or a later end waits for approval on the card, and runs as it shows', async () => {
  const { customer, asked, id, wait } = await running();
  await assert.rejects(
    customer.boostChange('ada', id, { action: 'restart' }),
    /running, not paused/,
  );
  const higher = (await customer.boostChange('ada', id, { budget: 8, end: later(10) })).boost;
  assert.deepEqual(asked.changes, [], 'nothing changes at Meta yet');
  assert.deepEqual(
    [higher.budget.amount, higher.most],
    [5, 35],
    'the boost runs as before until approved',
  );
  assert.deepEqual(changes(higher), [
    { label: 'Budget', value: '$8.00 a day, was $5.00' },
    {
      label: 'Ends',
      value: `${new Date(later(10)).toLocaleDateString('en', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })}, was ${new Date(later(7)).toLocaleDateString('en', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })}`,
    },
    { label: 'At most', value: '$80.00, was $35.00' },
  ]);
  const approved = (await customer.boostApprove('ada', id)).boost;
  assert.deepEqual(
    [approved.budget.amount, approved.end, approved.most, approved.change],
    [8, later(10), 80, undefined],
  );
  assert.deepEqual(asked.changes, [
    {
      made: { campaign: 'c-1', ad_set: 's-1' },
      budget: { amount: 800, per: 'day' },
      end: later(10),
    },
  ]);
  await assert.rejects(
    customer.boostApprove('ada', id),
    /running, not waiting for approval/,
    'one approval makes it once',
  );

  await customer.boostChange('ada', id, { action: 'pause' });
  await customer.boostChange('ada', id, { action: 'restart' });
  wait(3_600_000);
  await assert.rejects(customer.boostApprove('ada', id), /change expired/);
  await customer.boostChange('ada', id, { action: 'restart' });
  assert.equal((await customer.boostApprove('ada', id)).boost.status, 'running');
  assert.deepEqual(asked.changes.at(-1), {
    made: { campaign: 'c-1', ad_set: 's-1' },
    status: 'ACTIVE',
  });
});

test('a change is refused for a boost not running, an unclear ask, bad terms, or a Meta refusal', async () => {
  const { customer, id, wait } = await running();
  const proposed = (await customer.boostPropose('ada', INPUT)).boost;
  await assert.rejects(
    customer.boostChange('ada', proposed.id, { action: 'pause' }),
    /proposed, so there is nothing running/,
  );
  await assert.rejects(customer.boostChange('ada', id, {}), /Say what to change/);
  await assert.rejects(
    customer.boostChange('ada', id, { action: 'pause', budget: 3 }),
    /one at a time/,
  );
  await assert.rejects(
    customer.boostChange('ada', id, { action: 'end' }),
    /action must be one of pause, restart, stop/,
  );
  await assert.rejects(customer.boostChange('ada', id, { budget: 0 }), /above zero/);
  await assert.rejects(customer.boostChange('ada', id, { budget: 5 }), /already has/);
  await assert.rejects(
    customer.boostChange('ada', id, { end: later(0.01) }),
    /at least an hour from now/,
  );
  await assert.rejects(
    customer.boostChange('ada', id, { end: later(0.5) }),
    /daily budget needs more than a day/,
  );

  const refused = await running({ refuse: 'change' });
  await assert.rejects(
    refused.customer.boostChange('ada', refused.id, { budget: 1 }),
    (error: unknown) =>
      error instanceof Refusal &&
      error.message ===
        'Meta refused: The budget is below the amount already spent. (code 100, subcode 1885650, trace AbcTrace)',
  );
  assert.equal(
    (await refused.customer.boostResults()).boosts.find((b) => b.id === refused.id)!.budget.amount,
    5,
    'nothing kept changed',
  );

  wait(8 * DAY);
  await assert.rejects(customer.boostChange('ada', id, { action: 'pause' }), /has ended/);
});

test("the Graph client changes the ad set's budget and end, and the campaign's status", async () => {
  const calls: { path: string; params: Record<string, string> }[] = [];
  const fetch = async (input: string | URL | Request, init?: RequestInit) => {
    calls.push({
      path: new URL(String(input)).pathname.replace(/^\/v[\d.]+/, ''),
      params: Object.fromEntries(new URLSearchParams(String(init?.body))),
    });
    return Response.json({ success: true });
  };
  const ads = metaAdsApp({
    appId: 'app',
    appSecret: 'shh',
    configId: 'ads',
    redirectUri: 'https://app.example/cb',
    fetch: fetch as typeof globalThis.fetch,
  });
  const made = { campaign: 'c-1', ad_set: 's-1' };
  await ads.change('t', made, { budget: { amount: 800, per: 'total' }, end: later(10) });
  await ads.change('t', made, { status: 'PAUSED' });
  assert.deepEqual(calls, [
    { path: '/s-1', params: { lifetime_budget: '800', end_time: later(10), access_token: 't' } },
    { path: '/c-1', params: { status: 'PAUSED', access_token: 't' } },
  ]);
});

test("an audience's targeting is saved with the brand context: countries or a place, ages and languages", async () => {
  const { customer } = await setup();
  const change = (targeting: object, base = 0) =>
    customer.brandChange('ada', {
      base_version: base,
      reason: 'Ads aim at our people',
      targeting,
    } as never);
  await assert.rejects(
    change({
      primary: {
        countries: ['US'],
        place: { address: '1 Main St, Hudson, NY, US', country: 'US', radius_km: 30 },
      },
    }),
    /countries or at a place, not both/,
  );
  await assert.rejects(
    change({
      primary: { place: { address: '1 Main St, Hudson, NY, US', country: 'US', radius_km: 90 } },
    }),
    /1 to 80 km/,
  );
  await assert.rejects(change({ primary: { countries: ['USA'] } }), /two-letter codes/);
  await assert.rejects(change({ primary: { countries: ['US'], age_min: 16 } }), /18 to 65/);
  await assert.rejects(change({ tertiary: { countries: ['US'] } }), /targeting/);
  const save = (targeting: object, base = 0) =>
    brandSave(customer, 'ada', {
      base_version: base,
      reason: 'Ads aim at our people',
      targeting,
    } as never);
  await save({
    primary: {
      place: { address: '1 Main St, Hudson, NY, US', country: 'us', radius_km: 30 },
      age_min: 25,
      age_max: 45,
      languages: ['English (US)'],
    },
  });
  assert.deepEqual((await customer.brandRead()).context.targeting, {
    primary: {
      place: { address: '1 Main St, Hudson, NY, US', country: 'US', radius_km: 30 },
      age_min: 25,
      age_max: 45,
      languages: ['English (US)'],
    },
  });
  await save({ secondary: { countries: ['ca'] } }, 1);
  await save({ primary: null }, 2);
  assert.deepEqual(
    (await customer.brandRead()).context.targeting,
    { secondary: { countries: ['CA'], age_min: 18, age_max: 65 } },
    'null clears one audience and keeps the other',
  );
});

test("a boost aims at the brand's primary audience unless it names another, and runs as saved", async () => {
  const { customer, asked } = await setup();
  const { platform, post, budget, per, end } = INPUT;
  await assert.rejects(
    customer.boostPropose('ada', { platform, post, budget, per, end }),
    /primary audience has no targeting saved/,
  );
  await brandSave(customer, 'ada', {
    base_version: 0,
    reason: 'Ads aim at our people',
    targeting: {
      primary: {
        place: { address: '1 Main St, Hudson, NY, US', country: 'US', radius_km: 30 },
        age_min: 25,
        age_max: 45,
        languages: ['english (us)'],
      },
      secondary: { countries: ['CA'] },
    },
  } as never);
  const { boost } = await customer.boostPropose('ada', { platform, post, budget, per, end });
  assert.deepEqual(boost.audience, {
    name: 'primary',
    countries: [],
    place: { address: '1 Main St, Hudson, NY, US', country: 'US', radius_km: 30 },
    age_min: 25,
    age_max: 45,
    languages: [{ key: 6, name: 'English (US)' }],
  });
  assert.equal(
    terms(boost)[4]!.value,
    'Primary audience: ages 25 to 45 within 30 km of 1 Main St, Hudson, NY, US, in English (US)',
  );
  await customer.boostApprove('ada', boost.id);
  assert.deepEqual(asked.plans[0]!.audience, {
    countries: [],
    place: { address: '1 Main St, Hudson, NY, US', radius_km: 30 },
    age_min: 25,
    age_max: 45,
    locales: [6],
  });
  assert.equal(asked.plans[0]!.dsa, undefined, 'nothing to say outside the EU');

  const second = (
    await customer.boostPropose('ada', { platform, post, budget, per, end, audience: 'secondary' })
  ).boost;
  assert.equal(terms(second)[4]!.value, 'Secondary audience: ages 18 to 65+ in CA');
  const test = (
    await customer.boostPropose('ada', { platform, post, budget, per, end, age_min: 30 })
  ).boost;
  assert.equal(test.audience.name, null, "a one-off test names no audience of the brand's");
  assert.equal(test.audience.age_min, 30);
});

test("a boost refuses a language Meta doesn't name, and offers its closest", async () => {
  const { customer } = await setup();
  await brandSave(customer, 'ada', {
    base_version: 0,
    reason: 'Ads aim at our people',
    targeting: { primary: { countries: ['US'], languages: ['English'] } },
  } as never);
  const { platform, post, budget, per, end } = INPUT;
  await assert.rejects(
    customer.boostPropose('ada', { platform, post, budget, per, end }),
    /Meta has no language named English\. Its closest: English \(US\), English \(UK\)\./,
  );
});

test('a boost aimed at the EU says who pays for it and who it benefits, from the person or the ad account', async () => {
  const eu = { ...INPUT, countries: ['de', 'us'] };
  const { customer, asked } = await setup();
  await assert.rejects(
    customer.boostPropose('ada', eu),
    /aimed at the EU must say who pays for it and who it benefits/,
  );
  await assert.rejects(
    customer.boostPropose('ada', { ...eu, payor: 'Acme LLC' }),
    /payor and beneficiary/,
    'both, never one',
  );
  const { boost } = await customer.boostPropose('ada', {
    ...eu,
    payor: 'Acme LLC',
    beneficiary: 'Acme',
  });
  assert.deepEqual(boost.dsa, { payor: 'Acme LLC', beneficiary: 'Acme' });
  assert.deepEqual(
    terms(boost).find((l) => l.label === 'Paid for by'),
    { label: 'Paid for by', value: 'Acme LLC, for Acme' },
  );
  await customer.boostApprove('ada', boost.id);
  assert.deepEqual(asked.plans[0]!.dsa, { payor: 'Acme LLC', beneficiary: 'Acme' });

  const defaults = await setup({
    assets: {
      pages: [{ id: 'page-1', name: 'Acme', instagram: { id: 'ig-1', username: 'acmebrand' } }],
      adAccounts: [account({ dsa: { payor: 'Acme Holdings', beneficiary: 'Acme' } })],
    },
  });
  assert.deepEqual(
    (await defaults.customer.boostPropose('ada', eu)).boost.dsa,
    { payor: 'Acme Holdings', beneficiary: 'Acme' },
    "the ad account's own defaults",
  );
  await brandSave(defaults.customer, 'ada', {
    base_version: 0,
    reason: 'Our people',
    targeting: {
      primary: { place: { address: '1 Rue de Rivoli, Paris, FR', country: 'FR', radius_km: 10 } },
    },
  } as never);
  const { platform, post, budget, per, end } = INPUT;
  assert.ok(
    (await defaults.customer.boostPropose('ada', { platform, post, budget, per, end })).boost.dsa,
    'a place in the EU counts too',
  );
});

test('the Graph client aims at a place, in languages, and says who pays for an ad aimed at the EU', async () => {
  const calls: { path: string; params: Record<string, string> }[] = [];
  const fetch = async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input));
    const path = url.pathname.replace(/^\/v[\d.]+/, '');
    calls.push({
      path,
      params:
        init?.method === 'POST'
          ? Object.fromEntries(new URLSearchParams(String(init.body)))
          : Object.fromEntries(url.searchParams),
    });
    if (path === '/search')
      return Response.json({
        data: [
          { key: 6, name: 'English (US)' },
          { key: 24, name: 'English (UK)' },
          { name: 'no key' },
        ],
      });
    return Response.json({ id: `${path.split('/').pop()}-1` });
  };
  const ads = metaAdsApp({
    appId: 'app',
    appSecret: 'shh',
    configId: 'ads',
    redirectUri: 'https://app.example/cb',
    fetch: fetch as typeof globalThis.fetch,
  });
  assert.deepEqual(await ads.locales('t', 'English'), [
    { key: 6, name: 'English (US)' },
    { key: 24, name: 'English (UK)' },
  ]);
  assert.deepEqual([calls[0]!.params.type, calls[0]!.params.q], ['adlocale', 'English']);
  await ads.boost(
    't',
    {
      account: 'act_1',
      page: 'page-1',
      instagram: 'ig-1',
      media: 'm-1',
      name: 'CMOKit boost b1',
      budget: 500,
      per: 'day',
      start: later(0),
      end: later(7),
      special_ad_categories: [],
      audience: {
        countries: [],
        place: { address: '1 Rue de Rivoli, Paris, FR', radius_km: 10 },
        age_min: 25,
        age_max: 45,
        locales: [6],
      },
      dsa: { payor: 'Acme LLC', beneficiary: 'Acme' },
    },
    () => {},
  );
  const set = calls.find((c) => c.path === '/act_1/adsets')!.params;
  assert.deepEqual(JSON.parse(set.targeting!), {
    geo_locations: {
      custom_locations: [
        { address_string: '1 Rue de Rivoli, Paris, FR', radius: 10, distance_unit: 'kilometer' },
      ],
    },
    age_min: 25,
    age_max: 45,
    locales: [6],
    publisher_platforms: ['instagram'],
    targeting_automation: { advantage_audience: 0 },
  });
  assert.deepEqual([set.dsa_payor, set.dsa_beneficiary], ['Acme LLC', 'Acme']);
});

test("a partnership ad runs a creator's post by the code they shared, with the brand as sponsor", async () => {
  const { customer, asked } = await setup();
  const { post: _post, ...rest } = INPUT;
  const { boost } = await customer.boostPropose('ada', { ...rest, ad_code: ' GOOD-CODE ' });
  assert.deepEqual(
    asked.lookups,
    ['system-token biz-1 ig-1 GOOD-CODE'],
    "found through the brand's portfolio and Instagram account",
  );
  assert.deepEqual(boost.post, {
    id: 'cm-9',
    link: 'https://www.instagram.com/reel/CRE8/',
    caption: 'My night at Supper',
    kind: 'video',
  });
  assert.deepEqual(boost.partnership, { code: 'GOOD-CODE' });
  assert.deepEqual(terms(boost).slice(1, 3), [
    { label: "Creator's post", value: 'My night at Supper' },
    {
      label: 'Partnership ad',
      value: 'Shows the creator and the brand, with the brand as sponsor',
    },
  ]);
  await customer.boostApprove('ada', boost.id);
  assert.equal(asked.plans[0]!.code, 'GOOD-CODE');

  await assert.rejects(
    customer.boostPropose('ada', { ...rest, ad_code: 'GOOD-CODE', goal: 'visits' }),
    /runs for engagement/,
  );
  await assert.rejects(
    customer.boostPropose('ada', { ...rest, ad_code: 'GOOD-CODE', goal: 'messages' }),
    /own post for messages/,
  );
  await assert.rejects(
    customer.boostPropose('ada', { ...rest, ad_code: 'OLD-CODE' }),
    /found no Instagram post for that partnership ad code/,
  );
  await assert.rejects(
    customer.boostPropose('ada', { ...rest, ad_code: 'MUSIC-CODE' }),
    /can't run that post as an ad now \(INELIGIBLE\): This reel uses copyrighted music/,
  );
  const loose = await setup({
    assets: {
      pages: [{ id: 'page-1', name: 'Acme', instagram: { id: 'ig-1', username: 'acmebrand' } }],
      adAccounts: [account({ business: null })],
    },
  });
  await assert.rejects(
    loose.customer.boostPropose('ada', { ...rest, ad_code: 'GOOD-CODE' }),
    /belongs to no business portfolio/,
  );
});

test("the Graph client finds a creator's post by its ad code and runs it with the code on the creative", async () => {
  const calls: { path: string; params: Record<string, string> }[] = [];
  const fetch = async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input));
    const path = url.pathname.replace(/^\/v[\d.]+/, '');
    calls.push({
      path,
      params:
        init?.method === 'POST'
          ? Object.fromEntries(new URLSearchParams(String(init.body)))
          : Object.fromEntries(url.searchParams),
    });
    if (path === '/biz-1/partnership-ads-advertisable-content') {
      return Response.json({
        data: [
          {
            content_id: 'cm-9',
            platform: 'INSTAGRAM',
            media_type: 'VIDEO',
            caption: 'My night',
            permalink: 'https://www.instagram.com/reel/CRE8/',
            partnership_info: {
              ad_eligibility: 'NEEDS_ATTENTION',
              eligibility_errors: [
                { code: 'X', message: 'Remove the GIF sticker', severity: 'error' },
                { code: 'Y', message: 'Fine', severity: 'info' },
              ],
            },
          },
        ],
      });
    }
    return Response.json({ id: `${path.split('/').pop()}-1` });
  };
  const ads = metaAdsApp({
    appId: 'app',
    appSecret: 'shh',
    configId: 'ads',
    redirectUri: 'https://app.example/cb',
    fetch: fetch as typeof globalThis.fetch,
  });
  assert.deepEqual(await ads.partnership('t', 'biz-1', 'ig-1', 'CODE'), {
    id: 'cm-9',
    link: 'https://www.instagram.com/reel/CRE8/',
    caption: 'My night',
    kind: 'video',
    eligibility: 'NEEDS_ATTENTION',
    errors: ['Remove the GIF sticker'],
  });
  assert.deepEqual([calls[0]!.params.ig_user_id, calls[0]!.params.ad_codes], ['ig-1', '["CODE"]']);
  await ads.boost(
    't',
    {
      account: 'act_1',
      page: 'page-1',
      instagram: 'ig-1',
      media: 'cm-9',
      code: 'CODE',
      name: 'CMOKit boost b1',
      budget: 500,
      per: 'day',
      start: later(0),
      end: later(7),
      special_ad_categories: [],
      audience: { countries: ['US'], place: null, age_min: 18, age_max: 65, locales: [] },
    },
    () => {},
  );
  const creative = calls.find((c) => c.path === '/act_1/adcreatives')!.params;
  assert.equal(creative.object_id, 'page-1');
  assert.deepEqual(JSON.parse(creative.branded_content!), {
    instagram_boost_post_access_token: 'CODE',
    ad_format: 1,
  });
  assert.deepEqual(JSON.parse(creative.facebook_branded_content!), { sponsor_page_id: 'page-1' });
  assert.deepEqual(JSON.parse(creative.instagram_branded_content!), { sponsor_id: 'ig-1' });
  assert.equal(creative.source_instagram_media_id, undefined, 'the code names the post');
  assert.equal(creative.instagram_user_id, undefined);
});

test('a boost approved twice at once is made once at Meta, and a pause during a results read stays', async () => {
  const { customer, asked, hold } = await setup();
  const { boost } = await customer.boostPropose('ada', INPUT);
  const making = hold('boost');
  const first = customer.boostApprove('ada', boost.id);
  await making.reached;
  await assert.rejects(customer.boostApprove('ada', boost.id), /being changed at Meta right now/);
  making.open();
  assert.equal((await first).boost.status, 'running');
  assert.equal(asked.plans.length, 1, 'one campaign, not two');

  const reading = hold('results');
  const read = customer.boostResults();
  await reading.reached;
  await customer.boostChange('ada', boost.id, { action: 'pause' });
  reading.open();
  const [after] = (await read).boosts;
  assert.equal(after!.status, 'paused', 'the results read do not undo the pause');
  assert.equal(after!.results?.spend, 4.2);
  assert.deepEqual(
    asked.changes.map((c) => c.status),
    ['PAUSED'],
  );
});

test("the make card's boost form offers only what can be proposed, and its Propose is a proposal that runs as shown", async () => {
  const { customer } = await setup({
    assets: {
      pages: [{ id: 'page-1', name: 'Acme', instagram: { id: 'ig-1', username: 'acmebrand' } }],
      adAccounts: [account({ spendCap: '0' })],
    },
  });
  await brandSave(customer, 'ada', {
    base_version: 0,
    reason: 'The supper is promoted',
    offers: [{ id: 'supper', name: 'Supper', pattern: 'series', goal: { result: 'joins' } }],
  } as never);
  const piece = await customer.pieceSave('ada', {
    signal: 'planned',
    week: '2026-W46',
    offer: 'supper',
    format: 'teaser',
    kind: 'reel',
    destination: 'https://supper.example/join',
  } as never);
  await customer.pieceSave('ada', {
    id: piece.id,
    signal: 'drafted',
    brief: { title: 'Supper', beats: [{ beat: 1, text: 'Sit with us' }] },
  } as never);
  await customer.pieceApprove(
    'ada',
    piece.id,
    (await customer.pieceShow(piece.id)).piece.updated_at,
  );
  await customer.pieceSave('ada', { id: piece.id, signal: 'posted', url: POST } as never);

  assert.deepEqual(
    await customer.boostOptions(piece.id),
    { piece: piece.id, ready: false, chat: 'save who your audience is for boosts' },
    'no audience saved: ask Claude',
  );
  await brandSave(customer, 'ada', {
    base_version: 1,
    reason: 'Ads aim at our people',
    targeting: { primary: { countries: ['US'] }, secondary: { countries: ['FR'] } },
  } as never);
  const options = await customer.boostOptions(piece.id);
  assert.ok(options.ready);
  assert.deepEqual(
    options,
    {
      piece: piece.id,
      ready: true,
      post: POST,
      goal: 'visits',
      goals: ['engagement', 'visits', 'messages'],
      link: `https://supper.example/join?utm_source=instagram&utm_medium=social&utm_campaign=supper&utm_content=${piece.id}`,
      instagram: 'acmebrand',
      experiment: null,
      currency: 'USD',
      account: 'Acme ads',
      spend_limit: null,
      audiences: ['primary'],
      end: later(7).slice(0, 10),
    },
    'an audience aimed at the EU waits for who pays, and a goal of joins boosts for visits',
  );
  assert.deepEqual(
    options.goals.map((g) => goalName(options, g)),
    ['Engagement on the post', 'Visits to supper.example', 'Messages to @acmebrand'],
  );

  const today = new Date(T0);
  const form = boostFormOf(options);
  assert.equal(form.goal, 'visits', 'the form starts at the goal the offer is judged by');
  assert.deepEqual(boostArgs(options, form, today), { missing: 'Give a budget.' });
  form.budget = '10';
  assert.deepEqual(boostArgs(options, form, today), {
    missing: 'Give the ad account a spend limit.',
  });
  form.spendLimit = '50';
  form.end = later(1).slice(0, 10);
  assert.deepEqual(boostArgs(options, form, today), {
    missing: 'A daily budget needs an end at least two days out.',
  });
  form.end = options.end;
  const checked = boostArgs(options, form, today);
  assert.ok('args' in checked);
  const { boost } = await customer.boostPropose('ada', checked.args as never);
  assert.equal(boost.status, 'proposed');
  assert.deepEqual(
    [boost.goal, boost.budget, boost.spend_limit.amount, boost.audience.name, boost.piece],
    ['visits', { amount: 10, per: 'day' }, 50, 'primary', piece.id],
  );
  form.goal = 'messages';
  const messages = boostArgs(options, form, today);
  assert.ok('args' in messages);
  assert.equal(
    (await customer.boostPropose('ada', messages.args as never)).boost.inbox,
    'acmebrand',
    'the goal the person picks is the one proposed',
  );

  const { customer: unset } = await setup({ assets: { pages: [], adAccounts: [account()] } });
  await brandSave(unset, 'ada', {
    base_version: 0,
    reason: 'The supper is promoted',
    offers: [{ id: 'supper', name: 'Supper', pattern: 'series' }],
  } as never);
  const other = await unset.pieceSave('ada', {
    signal: 'planned',
    week: '2026-W46',
    offer: 'supper',
    format: 'teaser',
    kind: 'reel',
    destination: 'https://supper.example/',
  } as never);
  assert.deepEqual(await unset.boostOptions(other.id), {
    piece: other.id,
    ready: false,
    chat: 'record this post on Instagram',
  });
});

test('a boost reads as it stands now by its id, so its card seen again shows it approved, not waiting', async () => {
  const { customer } = await setup();
  const { boost } = await customer.boostPropose('ada', INPUT);
  assert.deepEqual(
    await customer.boostShow(boost.id),
    { boost },
    'before approval, the proposal as proposed',
  );
  const approved = await customer.boostApprove('ada', boost.id);
  assert.notEqual(approved.boost.status, boost.status, 'approval moved it on');
  assert.deepEqual(
    await customer.boostShow(boost.id),
    approved,
    'after, the boost as approval left it',
  );
  await assert.rejects(customer.boostShow('nope'), /There is no boost nope/);
});
