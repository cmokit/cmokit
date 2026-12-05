// The waitlist card (ADR-0049): the most engaged people waiting, activating them with a second tap to
// confirm, and the full list in full screen, where they now show under Activated.

import { expect, test } from '@playwright/test';
import { call, seed, seen, settle, showCard } from './flow.ts';

test('a creator activates the most engaged people on the waitlist', async ({ page, request }) => {
  const brand = await seed(request, 'waitlist');
  const card = await test.step('Ask Claude who is waiting', async () => {
    const card = await showCard(page, brand, 'waitlist_list', { say: 'Who is on the waitlist?' });
    await expect(card.getByRole('heading', { name: 'Waitlist' })).toBeVisible();
    await expect(card.getByText(/^5 waiting/)).toBeVisible();
    await settle(page);
    return card;
  });

  await test.step('Activate them, and confirm', async () => {
    await card.getByRole('button', { name: /^Activate (these \d+|this 1)$/ }).click();
    await settle(page);
    await card.getByRole('button', { name: /^Confirm: activate \d+$/ }).click();
    await expect(card.getByText(/^Activated \d+ (person|people)\./)).toBeVisible();
    const activated = (await seen(page)).calls.filter((c) => c.name === 'waitlist_activate');
    expect(activated.length).toBeGreaterThan(0);
    const list = await call<{ people: { email: string; activated: string | null }[] }>(request, brand, 'waitlist_list');
    for (const { arguments: { email } } of activated) expect(list.people.find((p) => p.email === email)?.activated).toBeTruthy();
    await settle(page);
  });

  await test.step('Open the full list', async () => {
    await card.getByRole('button', { name: 'Open full list' }).click();
    await expect(page.locator('body.fullscreen')).toBeVisible();
    await settle(page);
    await card.getByRole('group', { name: 'Show' }).getByRole('button', { name: /^Activated/ }).click();
    await expect(card.getByText('sam@example.com')).toBeVisible();
    await settle(page);
  });
});
