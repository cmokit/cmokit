// The boost card (ADR-0049, ADR-0054): a proposed boost with the most it can spend, which only the
// person's Approve runs, here against the stand-in Meta.

import { expect, test } from '@playwright/test';
import { POSTED_LINK } from './names.ts';
import { seed, seen, settle, showCard } from './flow.ts';

test('a creator approves a boost and it runs', async ({ page, request }) => {
  const brand = await seed(request, 'boost');
  const end = new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10);
  const card = await test.step('Claude proposes boosting the posted Reel', async () => {
    const card = await showCard(page, brand, 'boost_propose', {
      say: 'Boost the bring-a-friend Reel, $10 a day for a week.',
      args: {
        platform: 'meta',
        post: POSTED_LINK,
        piece: brand.seeded.posted,
        budget: 10,
        per: 'day',
        end,
        spend_limit: 50,
        special_ad_categories: [],
      },
    });
    await expect(card.getByRole('heading', { name: 'Boost' })).toBeVisible();
    await expect(card.getByRole('button', { name: 'Approve and run' })).toBeVisible();
    await settle(page);
    return card;
  });

  await test.step('Approve and run', async () => {
    await card.getByRole('button', { name: 'Approve and run' }).click();
    await expect(card.getByText('Running', { exact: true })).toBeVisible();
    expect((await seen(page)).calls, 'the tap went to CMOKit itself, not through the host').toEqual(
      [],
    );
    await settle(page);
  });
});
