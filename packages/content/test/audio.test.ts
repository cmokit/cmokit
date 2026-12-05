import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Customer, MetaError, Refusal, aesGcmVault, instagramApp, type InstagramApp, type InstagramAudio } from '../src/index.ts';
import { TOOLS } from '../src/tools.ts';
import { KEY, T0, eventsStandIn, sqlite } from './fixtures.ts';

const TRACKS: InstagramAudio[] = [
  { id: 'a-1', title: 'Sunday Table', artist: 'Sound Collection', seconds: 31, adsEligible: true, preview: 'https://www.instagram.com/reels/audio/a-1/' },
  { id: 'a-2', title: 'Birthday Wish', artist: 'Drake', seconds: 154, adsEligible: false, preview: 'https://www.instagram.com/reels/audio/a-2/' },
];

/** A customer whose Instagram answers its Audio API with TRACKS, and what it was asked. */
function setup(refuse = false) {
  const asked: string[] = [];
  const app: InstagramApp = {
    loginUrl: () => '', connect: async () => ({ token: '', id: '', username: '' }), reelComments: async () => ({ reels: 0, comments: [] }), post: async () => null,
    async audio(token, account, search) {
      asked.push(`${token} ${account} ${search.type} ${search.query ?? ''}`);
      if (refuse) throw new MetaError('(#10) Application does not have permission for this action', 10, { subcode: 2207050, trace: 'AbcTrace' });
      return TRACKS;
    },
  };
  const customer = new Customer(sqlite(), { vault: aesGcmVault(KEY), events: eventsStandIn().events, instagram: app, now: () => T0 });
  return { customer, asked };
}

test('music is searched through the brand\'s Instagram connection, and only tracks allowed in ads when asked', async () => {
  const { customer, asked } = setup();
  await assert.rejects(customer.audioSearch({ type: 'music' }), (error: unknown) => error instanceof Refusal && /Connect the brand's Instagram/.test(error.message));
  await customer.instagramSave('ada', 'ig-1', 'acmebrand', 'portfolio-token');
  assert.deepEqual(await customer.audioSearch({ type: 'music', query: '  slow piano ' }), { tracks: TRACKS });
  assert.deepEqual(await customer.audioSearch({ type: 'music', adsEligibleOnly: true }), { tracks: [TRACKS[0]] });
  assert.deepEqual(asked, ['portfolio-token ig-1 music slow piano', 'portfolio-token ig-1 music ']);
  await assert.rejects(customer.audioSearch({ type: 'songs' }), Refusal);
});

test('a refusal from Meta, such as a missing permission, is the person\'s to hear', async () => {
  const { customer } = setup(true);
  await customer.instagramSave('ada', 'ig-1', 'acmebrand', 'portfolio-token');
  await assert.rejects(customer.audioSearch({ type: 'original_sound' }), (error: unknown) => error instanceof Refusal
    && error.message === 'Meta refused: (#10) Application does not have permission for this action (code 10, subcode 2207050, trace AbcTrace)');
});

test('Meta\'s code, subcode and trace come with its refusal, so the cause is known from the first try', async () => {
  const app = instagramApp({
    appId: 'app', appSecret: 'secret', configId: 'cfg', redirectUri: 'https://app.example/instagram/callback',
    fetch: (async () => Response.json({ error: { message: 'Authorization Error', type: 'OAuthException', code: 10, error_subcode: 2207050, fbtrace_id: 'AbcTrace' } }, { status: 403 })) as typeof fetch,
  });
  const refused = await app.audio('portfolio', '17841', { type: 'music' }).catch((error: unknown) => error as MetaError);
  assert.ok(refused instanceof MetaError);
  assert.deepEqual([refused.message, refused.code, refused.subcode, refused.trace], ['Authorization Error', 10, 2207050, 'AbcTrace']);
  assert.equal(refused.detail, 'code 10, subcode 2207050, trace AbcTrace');
  assert.equal(new MetaError('No token').detail, '', 'nothing to add when Meta gave none');
});

test('the audio_search tool is read-only and passes the search on', async () => {
  const tool = TOOLS.find((t) => t.name === 'audio_search')!;
  assert.equal(tool.annotations.readOnlyHint, true);
  const calls: unknown[] = [];
  const customer = { audioSearch: async (search: unknown) => { calls.push(search); return { tracks: [] }; } };
  await tool.call({ type: 'music', query: 'upbeat', ads_eligible_only: true }, { person: 'ada', base: '', customer: customer as any });
  assert.deepEqual(calls, [{ type: 'music', query: 'upbeat', adsEligibleOnly: true }]);
});

test('the Graph client searches /ig_audio for the account and reads each track Meta lists', async () => {
  const asked: URL[] = [];
  const app = instagramApp({
    appId: 'app', appSecret: 'secret', configId: 'cfg', redirectUri: 'https://app.example/instagram/callback',
    fetch: (async (input: string) => {
      const url = new URL(input);
      asked.push(url);
      if (url.pathname !== '/v27.0/ig_audio') return Response.json({ error: { message: 'unknown', code: 100 } }, { status: 400 });
      return Response.json({
        audio: [
          { audio_id: '587784541076604', display_artist: 'Shuba', duration_in_ms: 153760, audio_type: 'music', title: 'Birthday Wish', is_ads_eligible: true, on_platform_audio_preview_link: 'https://www.instagram.com/reels/audio/587784541076604/' },
          { audio_id: '587784541076614', display_artist: 'Drake', audio_type: 'music', title: 'Birthday Wish', is_ads_eligible: false },
          { title: 'no id' },
        ],
      });
    }) as typeof fetch,
  });
  assert.deepEqual(await app.audio('portfolio', '17841', { type: 'music', query: 'birthday' }), [
    { id: '587784541076604', title: 'Birthday Wish', artist: 'Shuba', seconds: 154, adsEligible: true, preview: 'https://www.instagram.com/reels/audio/587784541076604/' },
    { id: '587784541076614', title: 'Birthday Wish', artist: 'Drake', seconds: 0, adsEligible: false, preview: '' },
  ]);
  const [search] = asked;
  assert.equal(search!.searchParams.get('audio_type'), 'music');
  assert.equal(search!.searchParams.get('user_id'), '17841');
  assert.equal(search!.searchParams.get('search_query'), 'birthday');
  assert.equal(search!.searchParams.get('access_token'), 'portfolio');
  await app.audio('portfolio', '17841', { type: 'original_sound' });
  assert.equal(asked[1]!.searchParams.has('search_query'), false);
});
