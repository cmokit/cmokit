// The make card (ADR-0049): an approved piece's steps one at a time, Done on each, and Done on the post
// step, which finds the post on the brand's Instagram and records it; then a boost for it.

import { expect, test } from '@playwright/test';
import { CAPTIONS } from './names.ts';
import { call, seed, seen, settle, showCard } from './flow.ts';

test('a creator makes and posts an approved Reel, step by step', async ({ page, request }) => {
  const brand = await seed(request, 'make');
  const id = brand.seeded.approved;
  const card = await test.step('Ask Claude to make the approved Reel', async () => {
    const card = await showCard(page, brand, 'piece_make', { args: { id }, say: 'Let\'s make the wobble Reel.' });
    await expect(card.getByRole('heading', { name: 'Make and post' })).toBeVisible();
    await expect(card.getByRole('region', { name: /^Step 1 of \d+$/ })).toBeVisible();
    await settle(page);
    return card;
  });

  await test.step('Mark each step done', async () => {
    for (let i = 0; i < 12; i++) {
      const posting = card.getByRole('button', { name: 'Done, it\'s posted' });
      if (await posting.isVisible()) break;
      const done = card.getByRole('button', { name: 'Done', exact: true });
      if (await done.isVisible()) await done.click();
      else await card.getByRole('button', { name: 'Next' }).click();
      await settle(page);
    }
    await expect(card.getByRole('button', { name: 'Done, it\'s posted' })).toBeVisible();
  });

  await test.step('Post it, and CMOKit finds the post on Instagram', async () => {
    await card.getByRole('button', { name: 'Done, it\'s posted' }).click();
    // The card moves on to the Story step; the post found shows on the post step, one back.
    await expect(card.getByRole('heading', { name: 'Share it to your Story' })).toBeVisible();
    await settle(page);
    await card.getByRole('button', { name: 'Back' }).click();
    await expect(card.getByRole('region', { name: 'Your post' })).toBeVisible();
    const made = await call<{ piece: { status: string; url: string | null } }>(request, brand, 'piece_show', { id });
    expect(made.piece.status).toBe('posted');
    await expect(card.getByText(CAPTIONS.made)).toBeVisible();
    await settle(page);
  });

  await test.step('Propose a boost for it', async () => {
    await card.getByRole('region', { name: 'Your post' }).getByRole('button', { name: 'Propose a boost' }).click();
    await expect(page.locator('.user').last()).toHaveText(`Propose the boost for ${id}.`);
    expect((await seen(page)).messages).toEqual([`Propose the boost for ${id}.`]);
    await settle(page);
  });
});
