import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  Customer,
  MetaError,
  aesGcmVault,
  metaAdsApp,
  type InstagramApp,
  type MetaAdAccount,
  type MetaAdsApp,
  type MetaAssets,
  type SetupPiece,
} from '../src/index.ts';
import { KEY, NO_POSTING, T0, eventsStandIn, sqlite } from './fixtures.ts';

const LINK = 'https://app.example/';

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
const ready = (): MetaAssets => ({
  pages: [{ id: 'page-1', name: 'Acme', instagram: { id: 'ig-1', username: 'acmebrand' } }],
  adAccounts: [account()],
});

/** A customer whose Meta answers with `assets`, or refuses with `error`. */
async function setup(assets: MetaAssets | Error, connect = { meta: true, instagram: true }) {
  const read: string[] = [];
  const app: InstagramApp = {
    loginUrl: () => '',
    connect: async () => ({ token: '', id: '', username: '', page: null }),
    reelComments: async () => ({ reels: 0, comments: [] }),
    post: async () => null,
    recent: async () => [],
    threads: async () => [],
    thread: async () => {
      throw new Error('No conversations');
    },
    reply: async () => '',
    ...NO_POSTING,
  };
  const ads: MetaAdsApp = {
    loginUrl: () => '',
    connect: async () => ({ token: '', id: '', adAccounts: [] }),
    locales: async () => [],
    partnership: async () => null,
    async assets(token, user) {
      read.push(`${token} ${user}`);
      if (assets instanceof Error) throw assets;
      return assets;
    },
    boostable: async () => ({ eligible: true, reasons: [] }),
    spendCap: async () => {},
    boost: async () => {},
    test: async () => 'study-1',
    results: async () => ({
      delivery: 'ACTIVE',
      spend: 0,
      impressions: 0,
      reach: 0,
      clicks: 0,
      link_clicks: 0,
      conversations: 0,
    }),
    change: async () => {},
  };
  const customer = new Customer(sqlite(), {
    vault: aesGcmVault(KEY),
    events: eventsStandIn().events,
    instagram: app,
    meta: ads,
    now: () => T0,
  });
  if (connect.meta) await customer.metaSave('ada', 'su-1', 'system-token', []);
  if (connect.instagram)
    await customer.instagramSave('ada', 'ig-1', 'acmebrand', 'portfolio-token');
  return { customer, read };
}

const pieceOf = (result: { pieces: SetupPiece[] }, piece: string) =>
  result.pieces.find((p) => p.piece === piece);

test('a brand with everything in place has every piece ready, read again from Meta with its sealed token', async () => {
  const { customer, read } = await setup(ready());
  const result = await customer.setupCheck('meta', LINK);
  assert.equal(result.platform, 'meta');
  assert.equal(result.checked_at, new Date(T0).toISOString());
  assert.deepEqual(
    result.pieces.map((p) => [p.piece, p.ready]),
    [
      ['meta ads', true],
      ['business portfolio', true],
      ['facebook page', true],
      ['instagram linked to the page', true],
      ['ad account', true],
      ['ad account can run instagram ads', true],
      ['payment method', true],
      ['spend limit', true],
    ],
  );
  assert.deepEqual(read, ['system-token su-1']);
});

test('without Meta ads connected, the check says so and gives the link to connect', async () => {
  const { customer, read } = await setup(ready(), { meta: false, instagram: true });
  assert.deepEqual((await customer.setupCheck('meta', LINK)).pieces, [
    {
      piece: 'meta ads',
      ready: false,
      link: LINK,
      detail:
        'Not connected: the brand connects its ad accounts, Pages and Instagram account with Meta.',
    },
  ]);
  assert.deepEqual(read, [], 'nothing is read from Meta');
});

test("a token Meta refuses asks to connect again; any other refusal is the person's to hear", async () => {
  const expired = await setup(new MetaError('Session has expired.', 190));
  assert.deepEqual((await expired.customer.setupCheck('meta', LINK)).pieces, [
    {
      piece: 'meta ads',
      ready: false,
      link: LINK,
      detail: "Meta refused CMOKit's access: Session has expired. Connect Meta ads again.",
    },
  ]);
  const busy = await setup(new MetaError('Too many calls', 17));
  await assert.rejects(
    busy.customer.setupCheck('meta', LINK),
    /Meta could not be read: Too many calls/,
  );
});

test('each missing piece names the browser guide that fixes it', async () => {
  const cases: [
    string,
    MetaAssets,
    { piece: string; guide?: string; detail: RegExp; missing?: number },
  ][] = [
    // With no Page there is no Instagram link either, and so no Instagram for the ad account to run as.
    [
      'no Page',
      { pages: [], adAccounts: [account()] },
      { piece: 'facebook page', guide: 'MG-3', detail: /No Page was shared/, missing: 3 },
    ],
    [
      'a Page linked to another account',
      {
        ...ready(),
        pages: [{ id: 'page-1', name: 'Acme', instagram: { id: 'ig-9', username: 'other' } }],
      },
      {
        piece: 'instagram linked to the page',
        guide: 'MG-4',
        detail: /linked to @other, not @acmebrand/,
        missing: 2,
      },
    ],
    [
      'a Page with no Instagram',
      { ...ready(), pages: [{ id: 'page-1', name: 'Acme', instagram: null }] },
      {
        piece: 'instagram linked to the page',
        guide: 'MG-4',
        detail: /@acmebrand is a professional account/,
        missing: 2,
      },
    ],
    [
      'a disabled ad account',
      { ...ready(), adAccounts: [account({ code: 2, status: 'disabled', disableReason: 1 })] },
      { piece: 'ad account', guide: 'MG-7', detail: /Acme ads is disabled \(reason 1\)/ },
    ],
    [
      'no ad account',
      { ...ready(), adAccounts: [] },
      { piece: 'ad account', detail: /No ad account was shared/ },
    ],
    [
      'an ad account not assigned to Instagram',
      { ...ready(), adAccounts: [account({ instagram: [] })] },
      {
        piece: 'ad account can run instagram ads',
        guide: 'MG-6',
        detail: /not assigned to @acmebrand/,
      },
    ],
    [
      'no task that runs ads',
      { ...ready(), adAccounts: [account({ tasks: ['ANALYZE'] })] },
      {
        piece: 'ad account can run instagram ads',
        guide: 'MG-6',
        detail: /no task on Acme ads that runs ads/,
      },
    ],
    [
      'no payment method',
      { ...ready(), adAccounts: [account({ funded: false })] },
      {
        piece: 'payment method',
        guide: 'MG-5',
        detail: /has none, so its ads would save but not deliver/,
      },
    ],
    [
      'a payment method CMOKit cannot see',
      { ...ready(), adAccounts: [account({ funded: false, tasks: ['ADVERTISE'] })] },
      { piece: 'payment method', guide: 'MG-5', detail: /can't see whether Acme ads has one/ },
    ],
    [
      'no spend limit',
      { ...ready(), adAccounts: [account({ spendCap: '0' })] },
      { piece: 'spend limit', detail: /None set/ },
    ],
  ];
  for (const [name, assets, expected] of cases) {
    const { customer } = await setup(assets);
    const result = await customer.setupCheck('meta', LINK);
    const piece = pieceOf(result, expected.piece);
    assert.equal(piece?.ready, false, name);
    assert.equal(piece?.guide, expected.guide, name);
    assert.match(piece!.detail, expected.detail, name);
    assert.equal(
      result.pieces.filter((p) => !p.ready).length,
      expected.missing ?? 1,
      `${name}: only what follows from it is missing`,
    );
  }
});

test('with no Instagram connected, a personal account is named as the first fix', async () => {
  const { customer } = await setup(
    { ...ready(), pages: [{ id: 'page-1', name: 'Acme', instagram: null }] },
    { meta: true, instagram: false },
  );
  const piece = pieceOf(await customer.setupCheck('meta', LINK), 'instagram linked to the page');
  assert.equal(piece?.guide, 'MG-1');
});

test("the ad account that can run ads as the brand's Instagram is the one checked", async () => {
  const { customer } = await setup({
    ...ready(),
    adAccounts: [account({ id: 'act_0', name: 'Other', instagram: [] }), account()],
  });
  assert.equal(
    pieceOf(await customer.setupCheck('meta', LINK), 'ad account')?.detail,
    'Acme ads is active, in USD.',
  );
});

test('without the ads configuration, the check is refused', async () => {
  const customer = new Customer(sqlite(), {
    vault: aesGcmVault(KEY),
    events: eventsStandIn().events,
  });
  await assert.rejects(customer.setupCheck('meta', LINK), /does not offer Meta ads/);
});

test("the ads client reads the shared Pages, the ad accounts and each one's Instagram accounts, and keeps Meta's error code", async () => {
  const asked: string[] = [];
  const answers: Record<string, unknown> = {
    '/su-1/assigned_pages': {
      data: [
        {
          id: 'page-1',
          name: 'Acme',
          instagram_business_account: { id: 'ig-1', username: 'AcmeBrand' },
        },
        { id: 'page-2', name: 'Spare' },
      ],
    },
    '/su-1/assigned_ad_accounts': {
      data: [
        {
          id: 'act_1',
          name: 'Acme ads',
          currency: 'USD',
          account_status: 1,
          disable_reason: 0,
          funding_source: '123',
          spend_cap: '50000',
          user_tasks: ['MANAGE'],
          default_dsa_payor: 'Acme LLC',
          default_dsa_beneficiary: 'Acme',
          business: { id: 'biz-1', name: 'Acme' },
        },
        { id: 'act_2', name: 'Old', currency: 'EUR', account_status: 2, disable_reason: 3 },
      ],
    },
    '/act_1/connected_instagram_accounts': { data: [{ id: 'ig-1' }] },
  };
  let refuse = false;
  const ads = metaAdsApp({
    appId: 'app',
    appSecret: 'secret',
    configId: 'ads-cfg',
    redirectUri: 'https://app.example/instagram/callback',
    fetch: (async (input: string) => {
      const url = new URL(input);
      asked.push(input);
      if (refuse)
        return Response.json(
          { error: { message: 'Session has expired.', code: 190 } },
          { status: 400 },
        );
      const answer = answers[url.pathname.replace('/v27.0', '')];
      return Response.json(answer ?? { error: { message: 'Not allowed', code: 200 } }, {
        status: answer ? 200 : 400,
      });
    }) as typeof fetch,
  });
  assert.deepEqual(await ads.assets('system', 'su-1'), {
    pages: [
      { id: 'page-1', name: 'Acme', instagram: { id: 'ig-1', username: 'acmebrand' } },
      { id: 'page-2', name: 'Spare', instagram: null },
    ],
    adAccounts: [
      {
        id: 'act_1',
        name: 'Acme ads',
        currency: 'USD',
        status: 'active',
        code: 1,
        disableReason: 0,
        funded: true,
        spendCap: '50000',
        tasks: ['MANAGE'],
        instagram: ['ig-1'],
        dsa: { payor: 'Acme LLC', beneficiary: 'Acme' },
        business: 'biz-1',
      },
      {
        id: 'act_2',
        name: 'Old',
        currency: 'EUR',
        status: 'disabled',
        code: 2,
        disableReason: 3,
        funded: false,
        spendCap: '0',
        tasks: [],
        instagram: [],
        dsa: null,
        business: null,
      },
    ],
  });
  assert.equal(
    new URL(asked[0]!).searchParams.get('fields'),
    'id,name,instagram_business_account{id,username}',
  );
  assert.equal(
    new URL(asked[1]!).searchParams.get('fields'),
    'id,name,currency,account_status,disable_reason,funding_source,spend_cap,user_tasks,default_dsa_payor,default_dsa_beneficiary,business',
  );
  assert.ok(asked.every((a) => new URL(a).searchParams.get('access_token') === 'system'));

  refuse = true;
  await assert.rejects(
    ads.assets('system', 'su-1'),
    (error: unknown) => error instanceof MetaError && error.code === 190,
  );
});
