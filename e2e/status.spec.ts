// The status card (ADR-0049): what is done and left this week, the whole list in full screen, and a
// step's button there, which sends Claude the step's own words and puts the card back in the chat.

import { expect, test } from '@playwright/test';
import { seed, seen, settle, showCard } from './flow.ts';

test('a creator sees what is done and left, and starts the next step', async ({ page, request }) => {
  const brand = await seed(request, 'status');
  const card = await test.step('Ask Claude what is done and what is left', async () => {
    const card = await showCard(page, brand, 'work_status', { say: 'Where are we this week?' });
    await expect(card.getByRole('heading', { name: 'Done and left' })).toBeVisible();
    await expect(card.getByRole('region', { name: 'Next' })).toBeVisible();
    await settle(page);
    return card;
  });

  await test.step('See everything', async () => {
    await card.getByRole('button', { name: 'See everything' }).click();
    await expect(page.locator('body.fullscreen')).toBeVisible();
    expect((await seen(page)).modes).toEqual(['fullscreen']);
    await settle(page);
  });

  await test.step('Tap a step, and Claude gets its words', async () => {
    await card.getByRole('list', { name: 'Left' }).getByRole('button').first().click();
    await expect(page.locator('body.fullscreen')).toHaveCount(0);
    const { messages, modes } = await seen(page);
    expect(modes).toEqual(['fullscreen', 'inline']);
    expect(messages).toHaveLength(1);
    await expect(page.locator('.user').last()).toHaveText(messages[0]);
    await settle(page);
  });
});
