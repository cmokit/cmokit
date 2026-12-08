// The status card (ADR-0049): what is left to do, the next thing first, the rest opened in place from
// Show more, and a step's button, which sends Claude the step's own words.

import { expect, test } from '@playwright/test';
import { seed, seen, settle, showCard } from './flow.ts';

test('a creator sees what is left to do, and starts the next step', async ({ page, request }) => {
  const brand = await seed(request, 'status');
  const card = await test.step('Ask Claude what is left to do', async () => {
    const card = await showCard(page, brand, 'work_status', { say: 'Where are we this week?' });
    await expect(card.getByRole('heading', { name: 'To do' })).toBeVisible();
    await expect(card.getByRole('region', { name: 'Next' })).toBeVisible();
    await settle(page);
    return card;
  });

  await test.step('Show the rest in place', async () => {
    const more = card.getByRole('button', { name: /^Show \d+ more$/ });
    if (await more.isVisible()) {
      const list = card.getByRole('list', { name: 'Also to do' }).getByRole('listitem');
      const before = await list.count();
      await more.click();
      await expect(card.getByRole('button', { name: 'Show less' })).toBeVisible();
      expect(await list.count()).toBeGreaterThan(before);
      expect((await seen(page)).modes).toEqual([]);
      await settle(page);
    }
  });

  await test.step('Tap the next step, and Claude gets its words', async () => {
    await card.getByRole('region', { name: 'Next' }).getByRole('button').click();
    // The message goes to Claude after the click, so wait for it to land.
    await expect.poll(async () => (await seen(page)).messages.length).toBe(1);
    const { messages } = await seen(page);
    await expect(page.locator('.user').last()).toHaveText(messages[0]);
    await settle(page);
  });
});
