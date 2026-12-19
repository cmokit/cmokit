// The messages card (ADR-0049, ADR-0062): the brand's Instagram inbox. Claude drafts the replies, the
// person reviews them one at a time, edits one in place, and only their tap on Send sends it. Past
// Instagram's 24 hours, the conversation opens in Instagram itself.

import { expect, test } from '@playwright/test';
import { call, seed, seen, settle, showCard } from './flow.ts';

test('a creator reviews the replies Claude drafted to their Instagram messages, edits one, and sends it', async ({
  page,
  request,
}) => {
  const brand = await seed(request, 'messages');
  const drafts = [
    { conversation: 'c-ada', text: 'Yes! There is free parking right behind the studio.' },
    { conversation: 'c-bob', text: 'Of course, bring them along. Beginners are welcome.' },
  ];
  const card = await test.step('Claude shows the inbox with two replies drafted', async () => {
    const card = await showCard(page, brand, 'messages_show', {
      args: { drafts },
      say: 'Anything in my DMs?',
    });
    await expect(card.getByRole('heading', { name: 'Instagram messages' })).toBeVisible();
    await expect(card.getByText('2 replies ready for you')).toBeVisible();
    await expect(
      card.getByRole('list', { name: 'Conversations' }).getByRole('listitem'),
    ).toHaveCount(4);
    await settle(page);
    return card;
  });

  await test.step('Review the first reply', async () => {
    await card.getByRole('button', { name: 'Review 2 replies' }).click();
    await expect(card.getByRole('heading', { name: '@ada.moves' })).toBeVisible();
    await expect(card.getByText('1 of 2')).toBeVisible();
    await expect(card.getByText('Is there parking near the studio?')).toBeVisible();
    await settle(page);
  });

  await test.step('Edit it on the card', async () => {
    await card.getByRole('button', { name: 'Edit' }).click();
    await card
      .getByRole('textbox', { name: 'Your reply' })
      .fill('Yes! Free parking right behind the studio, see you there.');
    await card.getByRole('button', { name: 'Save' }).click();
    await expect(
      card.getByText('Free parking right behind the studio, see you there.'),
    ).toBeVisible();
    await settle(page);
  });

  await test.step('Send it, and the next one is ready', async () => {
    await card.getByRole('button', { name: 'Send to @ada.moves' }).click();
    await expect(card.getByRole('heading', { name: 'Sent to @ada.moves' })).toBeVisible();
    await expect(card.getByRole('button', { name: 'Next: @bob_k' })).toBeVisible();
    const inbox = await call<{
      threads: { with: string; state: string; messages: { from: string; text: string }[] }[];
    }>(request, brand, 'messages_read');
    const ada = inbox.threads.find((t) => t.with === 'ada.moves')!;
    expect(ada.state).toBe('replied');
    expect(ada.messages.at(-1)).toEqual(
      expect.objectContaining({
        from: 'brand',
        text: 'Yes! Free parking right behind the studio, see you there.',
      }),
    );
    expect(
      inbox.threads.find((t) => t.with === 'bob_k')!.state,
      'only the reply tapped was sent',
    ).toBe('new');
    expect((await seen(page)).messages, 'no message to Claude from the card').toEqual([]);
    await settle(page);
  });

  await test.step('A conversation past the 24 hours opens in Instagram', async () => {
    await card.getByRole('button', { name: 'All messages' }).click();
    await card.getByRole('button', { name: /@dev\.r/ }).click();
    await expect(card.getByText('The reply window closed.', { exact: false })).toBeVisible();
    await expect(card.getByRole('button', { name: /^Send/ })).toHaveCount(0);
    await card.getByRole('button', { name: 'Reply in Instagram' }).click();
    await expect.poll(async () => (await seen(page)).opened.at(-1)).toBe('https://ig.me/m/dev.r');
    await settle(page);
  });
});
