// The setup card (ADR-0019, ADR-0049): what is connected and what is left, and Connect, which opens
// the account page's own connection page, where Meta ads connects through Meta's sign-in.

import { expect, test } from '@playwright/test';
import { APP_ORIGIN, call, seed, seen, settle, showCard, signIn } from './flow.ts';

test('a creator connects Meta ads from the setup card', async ({ page, request }) => {
  const brand = await seed(request, 'setup', { meta: false });
  const metaRow = () =>
    page.frameLocator('iframe[title="Card"]').getByRole('listitem').filter({ hasText: 'Meta ads' });

  await test.step('Ask Claude what is left to set up', async () => {
    const card = await showCard(page, brand, 'account_status', { say: 'What is left to set up?' });
    await expect(card.getByRole('heading', { name: 'Setup' })).toBeVisible();
    const instagram = card
      .getByRole('listitem')
      .filter({ has: card.getByText('Instagram', { exact: true }) });
    await expect(instagram.getByText('Ready')).toBeVisible();
    await expect(instagram.getByText('Disconnect')).toBeVisible();
    await expect(card.getByText('Instagram messages', { exact: true })).toHaveCount(0);
    await expect(metaRow().getByText('Missing')).toBeVisible();
    await settle(page);
  });

  let link = '';
  await test.step('Tap Connect on Meta ads', async () => {
    await metaRow().getByRole('button', { name: 'Connect' }).click();
    await expect(page.getByText(/^Opened /)).toBeVisible();
    link = (await seen(page)).opened.at(-1) ?? '';
    expect(link).toBe(`${APP_ORIGIN}/meta/connect?b=${brand.slug}`);
    await settle(page);
  });

  await test.step('Sign in to CMOKit', async () => {
    await signIn(page, brand);
    await settle(page);
  });

  await test.step('Connect Meta ads on the account page', async () => {
    await page.goto(link);
    await page.getByRole('button', { name: 'Connect Meta ads' }).click();
    await expect(page.getByRole('heading', { name: 'Meta (stand-in)' })).toBeVisible();
    await settle(page);
    await page.getByRole('link', { name: 'Continue' }).click();
    await page.waitForURL(`${APP_ORIGIN}/?meta=connected`);
    await expect(page.getByText('Meta ads connected.')).toBeVisible();
    await settle(page);
  });

  await test.step('Back in Claude, Meta ads is ready', async () => {
    await showCard(page, brand, 'account_status', { say: 'Done. What is left now?' });
    await expect(metaRow().getByText('Ready')).toBeVisible();
    const status = await call<{ missing: { what: string }[] }>(request, brand, 'account_status');
    expect(status.missing.map((m) => m.what)).not.toContain('meta ads');
    await settle(page);
  });
});
