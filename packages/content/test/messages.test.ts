import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Customer, MetaError, aesGcmVault, instagramApp, type InstagramApp } from '../src/index.ts';
import type { DirectThread, InstagramPage } from '../src/instagram.ts';
import {
  ago,
  inboxOf,
  left,
  ready,
  sendable,
  summary,
  undrafted,
  type Inbox,
} from '../apps/messages/view.ts';
import { KEY, NO_POSTING, T0, eventsStandIn, sqlite } from './fixtures.ts';

const ACCOUNT = 'ig-1';
const PAGE: InstagramPage = { id: 'page-1', name: 'Acme', token: 'page-token' };
const hours = (n: number) => new Date(T0 - n * 3_600_000).toISOString();

/** Ada waits for an answer, Bob was answered, and Cara wrote two days ago. */
const conversations = (): DirectThread[] => [
  {
    id: 'c-ada',
    with: { id: 'sid-ada', username: 'ada' },
    messages: [
      { id: 'm-ada-2', from: 'sid-ada', text: 'Is there parking?', at: hours(2) },
      { id: 'm-ada-1', from: 'sid-ada', text: 'Hi!', at: hours(3) },
    ],
  },
  {
    id: 'c-bob',
    with: { id: 'sid-bob', username: 'bob' },
    messages: [
      { id: 'm-bob-2', from: ACCOUNT, text: 'Yes, aprons are on us.', at: hours(4) },
      { id: 'm-bob-1', from: 'sid-bob', text: 'Do I need an apron?', at: hours(5) },
    ],
  },
  {
    id: 'c-cara',
    with: { id: 'sid-cara', username: 'cara' },
    messages: [{ id: 'm-cara-1', from: 'sid-cara', text: '', at: hours(48) }],
  },
];

/** A brand whose Instagram account is connected with its Page, whose Meta answers `threads`. */
async function brand(options: { page?: InstagramPage | null; refuse?: Error } = {}) {
  let now = T0;
  let threads = conversations();
  const sent: { page: string; to: string; text: string }[] = [];
  const instagram: InstagramApp = {
    loginUrl: () => '',
    connect: async () => ({ token: '', id: '', username: '', page: null }),
    reelComments: async () => ({ reels: 0, comments: [] }),
    post: async () => null,
    recent: async () => [],
    ...NO_POSTING,
    async threads(page, account, limit = 25) {
      assert.equal(account, ACCOUNT);
      if (options.refuse) throw options.refuse;
      assert.equal(page.token, PAGE.token, 'the Page token is opened from its seal');
      return structuredClone(threads).slice(0, limit);
    },
    async thread(_page, _account, id) {
      const found = threads.find((t) => t.id === id);
      if (!found) throw new MetaError('Unsupported get request');
      return structuredClone(found);
    },
    async reply(page, to, text) {
      sent.push({ page: page.id, to, text });
      return `sent-${sent.length}`;
    },
  };
  const customer = new Customer(sqlite(), {
    vault: aesGcmVault(KEY),
    events: eventsStandIn().events,
    instagram,
    now: () => now,
  });
  await customer.instagramSave(
    'ada',
    ACCOUNT,
    'acmebrand',
    'portfolio-token',
    options.page === undefined ? PAGE : options.page,
  );
  return {
    customer,
    sent,
    later: (ms: number) => {
      now += ms;
    },
    write: (id: string, text: string) => {
      const thread = threads.find((t) => t.id === id)!;
      thread.messages.unshift({
        id: `m-${thread.messages.length + 1}`,
        from: thread.with.id,
        text,
        at: new Date(now).toISOString(),
      });
    },
    replace: (next: DirectThread[]) => {
      threads = next;
    },
  };
}

test('the inbox reads each conversation live, oldest message first, as new, replied or closed', async () => {
  const { customer } = await brand();
  const inbox = await customer.messagesRead();
  assert.equal(inbox.account, 'acmebrand');
  assert.deepEqual(
    inbox.threads.map((t) => [t.with, t.state, t.answers, t.closes]),
    [
      ['ada', 'new', 'm-ada-2', new Date(Date.parse(hours(2)) + 86_400_000).toISOString()],
      ['bob', 'replied', 'm-bob-1', new Date(Date.parse(hours(5)) + 86_400_000).toISOString()],
      ['cara', 'closed', 'm-cara-1', new Date(Date.parse(hours(48)) + 86_400_000).toISOString()],
    ],
  );
  assert.deepEqual(
    inbox.threads[1]!.messages.map((m) => [m.from, m.text]),
    [
      ['them', 'Do I need an apron?'],
      ['brand', 'Yes, aprons are on us.'],
    ],
  );
  assert.equal(inbox.threads[0]!.link, 'https://ig.me/m/ada');
  assert.equal(inbox.threads[0]!.draft, null);
});

test('a drafted reply is kept until sent, answers their newest message, and goes stale when they write again', async () => {
  const { customer, sent, write } = await brand();
  const shown = await customer.messagesShow('ada', [
    { conversation: 'c-ada', text: '  Yes, there is a lot next door.  ' },
  ]);
  assert.deepEqual(shown.threads[0]!.draft, {
    text: 'Yes, there is a lot next door.',
    saved: new Date(T0).toISOString(),
    stale: false,
  });
  assert.deepEqual(sent, [], 'drafting sends nothing');
  assert.equal((await customer.messagesRead()).threads[0]!.draft?.stale, false, 'it is kept');

  write('c-ada', 'Also, is it free?');
  const after = await customer.messagesRead();
  assert.equal(after.threads[0]!.draft?.stale, true);
  await assert.rejects(
    customer.messageSend('ada', {
      conversation: 'c-ada',
      text: 'Yes, there is a lot next door.',
      answers: 'm-ada-2',
    }),
    /wrote again since this reply was drafted/,
  );
  assert.deepEqual(sent, []);
});

test('a draft is refused for a conversation not in the inbox, one they never wrote in, or with no text or too much', async () => {
  const { customer, replace } = await brand();
  await assert.rejects(
    customer.messagesShow('ada', [{ conversation: 'c-zed', text: 'Hi' }]),
    /There is no conversation c-zed/,
  );
  await assert.rejects(
    customer.messagesShow('ada', [{ conversation: 'c-ada', text: '   ' }]),
    /Write the reply first/,
  );
  await assert.rejects(
    customer.messagesShow('ada', [{ conversation: 'c-ada', text: 'é'.repeat(1001) }]),
    /1001 characters, and Instagram takes at most 1,000/,
  );
  await customer.messagesShow('ada', [{ conversation: 'c-ada', text: 'é'.repeat(1000) }]);
  replace([
    {
      id: 'c-own',
      with: { id: 'sid-dev', username: 'dev' },
      messages: [{ id: 'm-1', from: ACCOUNT, text: 'Hello', at: hours(1) }],
    },
  ]);
  await assert.rejects(
    customer.messagesShow('ada', [{ conversation: 'c-own', text: 'Hi' }]),
    /@dev has not written to the brand/,
  );
});

test('Send sends the reply to them through the Page, forgets the draft, and shows the conversation answered', async () => {
  const { customer, sent } = await brand();
  await customer.messagesShow('ada', [{ conversation: 'c-ada', text: 'Yes, next door.' }]);
  const result = await customer.messageSend('ada', {
    conversation: 'c-ada',
    text: 'Yes, next door.',
    answers: 'm-ada-2',
  });
  assert.deepEqual(sent, [{ page: 'page-1', to: 'sid-ada', text: 'Yes, next door.' }]);
  assert.deepEqual(result.sent, { to: 'ada' });
  const ada = result.inbox.threads[0]!;
  assert.equal(ada.state, 'replied', 'shown answered before Meta lists the reply');
  assert.deepEqual(ada.messages.at(-1), {
    from: 'brand',
    text: 'Yes, next door.',
    at: new Date(T0).toISOString(),
    by: 'ada',
  });
  assert.equal(ada.draft, null);
});

test('each reply sent from the inbox names the user who sent it, and no other message names anyone', async () => {
  const { customer, replace, later } = await brand();
  await customer.messageSend('bob', { conversation: 'c-ada', text: 'Yes.', answers: 'm-ada-2' });
  // Meta now lists the reply, under the ID it gave when it was sent.
  const [ada, ...rest] = conversations();
  replace([
    {
      ...ada!,
      messages: [
        { id: 'sent-1', from: ACCOUNT, text: 'Yes.', at: new Date(T0).toISOString() },
        ...ada!.messages,
      ],
    },
    ...rest,
  ]);
  later(60_000);
  const inbox = await customer.messagesRead();
  const by = (who: string) =>
    inbox.threads.find((t) => t.with === who)!.messages.map((m) => [m.from, m.by]);
  assert.deepEqual(by('ada'), [
    ['them', undefined],
    ['them', undefined],
    ['brand', 'bob'],
  ]);
  assert.deepEqual(
    by('bob'),
    [
      ['them', undefined],
      ['brand', undefined],
    ],
    'a reply sent in Instagram itself names no one',
  );
});

test("nothing is sent once the brand answered, or once Instagram's 24 hours have passed", async () => {
  const { customer, sent, later } = await brand();
  await assert.rejects(
    customer.messageSend('ada', { conversation: 'c-bob', text: 'Hi', answers: 'm-bob-1' }),
    /already answered @bob's last message/,
  );
  await assert.rejects(
    customer.messageSend('ada', { conversation: 'c-cara', text: 'Hi', answers: 'm-cara-1' }),
    /reply window closed/,
  );
  later(22 * 3_600_000);
  await assert.rejects(
    customer.messageSend('ada', { conversation: 'c-ada', text: 'Hi', answers: 'm-ada-2' }),
    /reply window closed/,
  );
  assert.equal((await customer.messagesRead()).threads[0]!.state, 'closed');
  assert.deepEqual(sent, []);
});

test("without the Page, messages ask to disconnect and connect Instagram again; Meta's refusal says how to allow access", async () => {
  const off = await brand({ page: null });
  await assert.rejects(
    off.customer.messagesRead(),
    /Disconnect Instagram on the setup card, then connect it again/,
  );
  const refused = await brand({ refuse: new MetaError('(#200) Access denied') });
  await assert.rejects(
    refused.customer.messagesRead(),
    /Instagram refused: \(#200\) Access denied\. .*Turn on Allow access to messages/,
  );
});

test("Instagram's one setup row is its connection alone, with messages part of it", async () => {
  const pages = { instagram: 'https://app.example/instagram' };
  const base = 'https://content.example/customers/acme';
  for (const b of [await brand(), await brand({ page: null })]) {
    const status = await b.customer.status('ada', base, pages);
    assert.equal(
      status.connections.some((c) => c.vendor === 'instagram_messages'),
      false,
      'messages are not a row of their own',
    );
    assert.equal(
      status.missing.some((m) => m.vendor === 'instagram_messages'),
      false,
    );
    const instagram = status.connections.find((c) => c.vendor === 'instagram')!;
    assert.deepEqual(
      [instagram.calendar, instagram.page, 'messages' in instagram],
      ['@acmebrand', pages.instagram, false],
    );
    assert.deepEqual(await b.customer.connection('instagram'), {
      label: 'Instagram',
      name: '@acmebrand',
    });
  }
});

test('connecting Instagram again without the Page, or disconnecting it, forgets the Page and the drafts', async () => {
  const { customer } = await brand();
  await customer.messagesShow('ada', [{ conversation: 'c-ada', text: 'Hi' }]);
  await customer.instagramSave('ada', ACCOUNT, 'acmebrand', 'portfolio-token');
  await assert.rejects(customer.messagesRead(), /then connect it again/);
  await customer.instagramSave('ada', ACCOUNT, 'acmebrand', 'portfolio-token', PAGE);
  await customer.instagramDisconnect();
  await assert.rejects(customer.messagesRead(), /Connect the brand's Instagram account first/);
  await customer.instagramSave('ada', ACCOUNT, 'acmebrand', 'portfolio-token', PAGE);
  assert.equal((await customer.messagesRead()).threads[0]!.draft, null, 'the drafts went with it');
});

test('the Instagram client reads the Page linked to the account, its conversations, and replies through it', async () => {
  const asked: { url: URL; body?: string | undefined }[] = [];
  const answers: Record<string, unknown> = {
    'https://graph.facebook.com/v27.0/oauth/access_token': { access_token: 'portfolio' },
    'https://graph.facebook.com/v27.0/me/assigned_instagram_accounts': {
      data: [{ id: '17841', username: 'AcmeBrand' }],
    },
    'https://graph.facebook.com/v27.0/me/accounts': {
      data: [
        {
          id: 'p-other',
          name: 'Other',
          access_token: 'other-token',
          instagram_business_account: { id: '999' },
        },
        {
          id: 'p-acme',
          name: 'Acme',
          access_token: 'page-token',
          instagram_business_account: { id: '17841' },
        },
      ],
    },
    'https://graph.facebook.com/v27.0/p-acme/conversations': {
      data: [
        {
          id: 'c1',
          participants: {
            data: [
              { id: '17841', username: 'acmebrand' },
              { id: 'sid-1', username: 'Ada' },
            ],
          },
          messages: {
            data: [
              {
                id: 'm2',
                created_time: '2026-11-09T11:00:00+0000',
                from: { id: 'sid-1' },
                message: 'Hi',
              },
              { id: 'm1', created_time: '2026-11-09T10:00:00+0000', from: { id: 'sid-1' } },
            ],
          },
        },
      ],
    },
    'https://graph.facebook.com/v27.0/p-acme/messages': { recipient_id: 'sid-1', message_id: 'm3' },
  };
  const app = instagramApp({
    appId: 'app',
    appSecret: 'secret',
    configId: 'cfg',
    redirectUri: 'https://app.example/instagram/callback',
    fetch: (async (input: string, init?: RequestInit) => {
      const url = new URL(input);
      asked.push({ url, body: init?.body ? String(init.body) : undefined });
      const answer = answers[`${url.origin}${url.pathname}`];
      return Response.json(answer ?? { error: { message: 'unknown' } }, {
        status: answer ? 200 : 400,
      });
    }) as typeof fetch,
  });
  const connected = await app.connect('code');
  assert.deepEqual(connected.page, { id: 'p-acme', name: 'Acme', token: 'page-token' });

  const [thread] = await app.threads(connected.page!, '17841');
  assert.deepEqual(thread, {
    id: 'c1',
    with: { id: 'sid-1', username: 'ada' },
    messages: [
      { id: 'm2', from: 'sid-1', text: 'Hi', at: '2026-11-09T11:00:00.000Z' },
      { id: 'm1', from: 'sid-1', text: '', at: '2026-11-09T10:00:00.000Z' },
    ],
  });
  const read = asked.at(-1)!.url;
  assert.equal(read.searchParams.get('platform'), 'instagram');
  assert.equal(read.searchParams.get('access_token'), 'page-token');

  assert.equal(await app.reply(connected.page!, 'sid-1', 'Hello'), 'm3');
  const body = new URLSearchParams(asked.at(-1)!.body);
  assert.deepEqual(JSON.parse(body.get('recipient')!), { id: 'sid-1' });
  assert.deepEqual(JSON.parse(body.get('message')!), { text: 'Hello' });
  assert.equal(body.get('messaging_type'), 'RESPONSE');
  assert.equal(body.get('access_token'), 'page-token');
});

test('without a Page shared, the connection still comes back, with no Page', async () => {
  const app = instagramApp({
    appId: 'app',
    appSecret: 'secret',
    configId: 'cfg',
    redirectUri: 'https://app.example/instagram/callback',
    fetch: (async (input: string) => {
      const path = new URL(input).pathname;
      if (path.endsWith('/access_token')) return Response.json({ access_token: 'portfolio' });
      if (path.endsWith('/assigned_instagram_accounts'))
        return Response.json({ data: [{ id: '17841', username: 'acmebrand' }] });
      return Response.json({ error: { message: 'Missing permission' } }, { status: 403 });
    }) as typeof fetch,
  });
  assert.deepEqual(await app.connect('code'), {
    token: 'portfolio',
    id: '17841',
    username: 'acmebrand',
    page: null,
  });
});

test('the card lists the replies ready for review, the new ones still to draft, and the time left', async () => {
  const { customer } = await brand();
  await customer.messagesShow('ada', [{ conversation: 'c-ada', text: 'Yes, next door.' }]);
  const inbox = inboxOf({ sent: { to: 'x' }, inbox: await customer.messagesRead() }) as Inbox;
  assert.deepEqual(
    ready(inbox).map((t) => t.with),
    ['ada'],
  );
  assert.equal(summary(inbox), '@acmebrand · 1 reply ready for you');
  assert.equal(sendable(inbox.threads[1]!), false, 'a replied conversation has nothing to send');
  assert.deepEqual(
    undrafted({ ...inbox, threads: inbox.threads.map((t) => ({ ...t, draft: null })) }).map(
      (t) => t.with,
    ),
    ['ada'],
  );
  assert.equal(left(inbox.threads[0]!.closes, T0), '22h left');
  assert.equal(left(new Date(T0 + 30 * 60_000).toISOString(), T0), '30m left');
  assert.equal(left(inbox.threads[2]!.closes, T0), null);
  assert.equal(ago(hours(2), T0), '2h ago');
  assert.equal(ago(hours(48), T0), '2 days ago');
  assert.equal(inboxOf({ nothing: true }), undefined);
});
