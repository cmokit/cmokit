// A cmokit.config.ts written in JavaScript, or typed loosely, can leave out any field. Each one left
// out is reported as a problem, never thrown, and each check names the field it found wrong.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  EVENT_NAME,
  FIRST_COOKIE,
  TEMPLATE,
  bareUrl,
  delayMs,
  parseTemplate,
  problems,
  referralCode,
  resolve,
  variantCookie,
  type Config,
} from '../src/index.ts';

const analytics = { posthog: { key: 'phc_test' } };
const messaging = {
  from: 'hello@site.example',
  address: '1 Main St',
  sendgrid: { unsubscribeGroup: 42 },
};
/** A configuration as a JavaScript file would give it, so a field the types require can be left out. */
function loose(value: object): Config {
  const parsed: Config = JSON.parse(JSON.stringify(value));
  return parsed;
}

test('an experiment with no goal or variants says so for each', () => {
  const flag = 'bare';
  assert.deepEqual(
    problems(loose({ analytics, experiments: [{ flag, path: '/', status: 'running' }] })),
    [
      `experiment "${flag}": goal must be an event name matching ${EVENT_NAME}`,
      `experiment "${flag}": needs at least one variant besides the control`,
    ],
  );
});

test('a split with no variants must name the control alone', () => {
  const flag = 'solo';
  const found = problems(
    loose({
      analytics,
      experiments: [{ flag, path: '/', goal: 'signup', status: 'draft', split: { control: 100 } }],
    }),
  );
  assert.deepEqual(found, [`experiment "${flag}": needs at least one variant besides the control`]);
  const extra = problems(
    loose({
      analytics,
      experiments: [
        { flag, path: '/', goal: 'signup', status: 'draft', split: { control: 50, b: 50 } },
      ],
    }),
  );
  assert.equal(extra[0], `experiment "${flag}": split must name exactly control`);
});

test('a negative share is refused even when the shares sum to 100', () => {
  const experiment = {
    flag: 'neg',
    path: '/',
    goal: 'signup',
    status: 'draft' as const,
    variants: { b: '/b' },
  };
  assert.deepEqual(
    problems({ analytics, experiments: [{ ...experiment, split: { control: 110, b: -10 } }] }),
    [`experiment "${experiment.flag}": split must be whole percentages summing to 100`],
  );
});

test('a waitlist with no fields names each one', () => {
  assert.deepEqual(problems(loose({ analytics, messaging, waitlist: {} })), [
    `waitlist.event must be an event name matching ${EVENT_NAME}`,
    `waitlist.template must match ${TEMPLATE}`,
    'waitlist.link must be an https address',
  ]);
});

test('a subscription with no processor, or a trial out of range, names each', () => {
  assert.deepEqual(problems(loose({ analytics, subscription: { trialDays: 0 } })), [
    'subscription.stripe.price must be a price id, such as price_1Abc',
  ]);
  for (const trialDays of [-1, 731])
    assert.deepEqual(
      problems({ analytics, subscription: { trialDays, stripe: { price: 'price_1' } } }),
      ['subscription.trialDays must be a whole number of days from 0 to 730'],
    );
  for (const trialDays of [0, 730])
    assert.deepEqual(
      problems({ analytics, subscription: { trialDays, stripe: { price: 'price_1' } } }),
      [],
    );
});

test('messaging with no fields names each one', () => {
  assert.deepEqual(problems(loose({ analytics, messaging: {} })), [
    'messaging.from must be an email address',
    'messaging.address must be the postal address messages carry',
    "messaging.sendgrid.unsubscribeGroup must be the group's numeric id",
  ]);
});

test('a sequence with no fields names each one', () => {
  assert.deepEqual(problems(loose({ analytics, messaging, sequences: [{ messages: [{}] }] })), [
    'sequence "undefined": name must match /^[a-z0-9][a-z0-9_-]{0,63}$/',
    `sequence "undefined": start must be an event name matching ${EVENT_NAME}`,
    `sequence "undefined": message 1's template must match ${TEMPLATE}`,
    'sequence "undefined": message 1\'s after must be like 0m, 12h or 3d',
  ]);
  assert.deepEqual(
    problems(loose({ analytics, messaging, sequences: [{ name: 'quiet', start: 'signup' }] })),
    ['sequence "quiet": needs at least one message'],
  );
});

test("a sequence can't take the waitlist's name or another's, nor stop on a bad event", () => {
  const message = { template: 'hello', after: '1h' };
  const name = 'waitlist';
  const stop = 'Bad Stop';
  assert.deepEqual(
    problems({
      analytics,
      messaging,
      sequences: [
        { name, start: 'joined', stop: [stop], messages: [message] },
        { name, start: 'other', messages: [message] },
      ],
    }),
    [
      `sequence "${name}": "waitlist" is the waitlist's own name`,
      `sequence "${name}": stop "${stop}" must be an event name matching ${EVENT_NAME}`,
      `sequence "${name}": "waitlist" is the waitlist's own name`,
      `sequence "${name}": name is used twice`,
    ],
  );
});

test('a template takes its subject from the front matter, quoted or not', () => {
  for (const [line, subject] of [
    ['subject: Hello there', 'Hello there'],
    ['subject: "Hello there"', 'Hello there'],
    ["subject: 'It''s here'", "It''s here"],
  ] as const)
    assert.deepEqual(parseTemplate(`---\n${line}\n---\n\nBody text.\n`), {
      subject,
      body: 'Body text.',
    });
  assert.deepEqual(parseTemplate('---\r\nsubject: Hi\r\n---\r\nBody'), {
    subject: 'Hi',
    body: 'Body',
  });
  assert.deepEqual(parseTemplate('---\ntitle: Hi\n---\nBody'), {
    problem: 'needs a subject in its front matter',
  });
  assert.deepEqual(parseTemplate('---\nsubject: ""\n---\nBody'), {
    problem: 'needs a subject in its front matter',
  });
  assert.deepEqual(parseTemplate('No front matter'), {
    problem: 'needs front matter between --- lines, with a subject',
  });
});

test('a waitlist resolves with its referral parameter, ref unless it names one', () => {
  const waitlist = { event: 'joined', template: 'in', link: 'https://app.site.example/' };
  const plain = resolve({ analytics, messaging, waitlist });
  assert.equal(plain.waitlist?.referral, 'ref');
  assert.ok(plain.analytics.params.includes('ref'));
  const named = resolve({ analytics, messaging, waitlist: { ...waitlist, referral: 'invite' } });
  assert.equal(named.waitlist?.referral, 'invite');
  assert.ok(named.analytics.params.includes('invite') && !named.analytics.params.includes('ref'));
  assert.equal(resolve({ analytics }).waitlist, undefined);
  assert.equal(resolve({ analytics }).messaging, undefined);
});

test('a sender name resolves as given, a given split is kept, and a stop list is copied', () => {
  const split = { control: 80, b: 20 };
  const stop = ['bought'];
  const site = resolve({
    analytics,
    messaging: { ...messaging, fromName: 'Ada' },
    experiments: [
      { flag: 'x', path: '/', variants: { b: '/b' }, goal: 'signup', status: 'draft', split },
    ],
    sequences: [{ name: 'w', start: 'signup', stop, messages: [{ template: 'w', after: '2h' }] }],
  });
  assert.equal(site.messaging?.fromName, 'Ada');
  assert.deepEqual(site.experiments[0]?.split, split);
  assert.notEqual(site.experiments[0]?.split, split);
  assert.deepEqual(site.sequences[0]?.stop, stop);
  assert.notEqual(site.sequences[0]?.stop, stop);
  assert.equal(site.sequences[0]?.messages[0]?.afterMs, delayMs('2h'));
});

test('delays are minutes, hours or days, up to four digits', () => {
  assert.equal(delayMs('5m'), 5 * 60_000);
  assert.equal(delayMs('5h'), 5 * 3_600_000);
  assert.equal(delayMs('5d'), 5 * 86_400_000);
  assert.equal(delayMs('9999d'), 9999 * 86_400_000);
  for (const bad of ['10000d', '5w', 'd', '', '1.5h']) assert.equal(delayMs(bad), undefined, bad);
});

test('a bare URL keeps its origin and path, and leaves what is no URL as it is', () => {
  const page = 'https://site.example/pricing';
  assert.equal(bareUrl(`${page}?utm_source=a#top`), page);
  assert.equal(bareUrl('/pricing?x=1'), '/pricing?x=1');
});

test('a referral code is ten hex digits, the same for the same key and different for another', async () => {
  const code = await referralCode('lead-1');
  assert.match(code, /^[0-9a-f]{10}$/);
  assert.equal(await referralCode('lead-1'), code);
  assert.notEqual(await referralCode('lead-2'), code);
});

test("a variant's cookie is named for its flag, apart from the first-visit cookie", () => {
  const flag = 'pricing';
  assert.ok(variantCookie(flag).endsWith(flag));
  assert.notEqual(variantCookie(flag), FIRST_COOKIE);
});

test("a variant is a path of the site's own, and not the page under experiment", () => {
  const flag = 'v';
  const at = (variants: Record<string, string>) =>
    problems({
      analytics,
      experiments: [{ flag, path: '/p', variants, goal: 'signup', status: 'draft' }],
    });
  assert.deepEqual(at({ b: 'https://elsewhere.example/b' }), [
    `experiment "${flag}": variant "b" must be a path starting with /`,
  ]);
  assert.deepEqual(at({ b: '/p/' }), [
    `experiment "${flag}": variant "b" is the page under experiment`,
  ]);
  assert.deepEqual(at({ b: '/p/b' }), []);
});
