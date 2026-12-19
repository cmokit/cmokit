// The account page (ADR-0041, ADR-0051): signing in, the brand's home with its connections, the
// Instagram connection page, the waitlist, the account and an invite link, as a creator sees them on a phone.

import { expect, test } from '@playwright/test';
import { APP_ORIGIN, seed, settle, signIn } from './flow.ts';

test('a creator signs in to the account page and looks around', async ({ page, request }) => {
  const brand = await seed(request, 'account');
  const tab = (name: string) =>
    page.getByRole('navigation', { name: 'Account' }).getByRole('link', { name });

  await test.step('Sign in to CMOKit', async () => {
    await signIn(page, brand);
    await expect(page.getByRole('heading', { level: 1, name: 'Brightwater Studio' })).toBeVisible();
    await settle(page);
  });

  await test.step("See the brand's connections", async () => {
    const connections = page.getByRole('heading', { name: 'Connections' });
    await connections.scrollIntoViewIfNeeded();
    await expect(page.getByText('Brightwater events')).toBeVisible();
    await settle(page);
  });

  await test.step('Open the Instagram connection', async () => {
    await page.goto(`${APP_ORIGIN}/instagram/connect?b=${brand.slug}`);
    await expect(page.getByText('@brightwater.studio').first()).toBeVisible();
    await settle(page);
    await page.goto(`${APP_ORIGIN}/`);
  });

  await test.step('See the waitlist', async () => {
    await tab('Waitlist').click();
    await expect(page.getByRole('heading', { level: 1, name: 'Waitlist' })).toBeVisible();
    await expect(page.getByText('5 on the waitlist', { exact: false })).toBeVisible();
    await settle(page);
  });

  await test.step('See the account, and where to delete it', async () => {
    await tab('Account').click();
    await expect(page.getByRole('heading', { level: 1, name: 'Account' })).toBeVisible();
    await expect(page.getByText('sam@brightwater.example').first()).toBeVisible();
    await settle(page);
  });

  await test.step('Make an invite link and copy it', async () => {
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.getByRole('button', { name: 'Invite someone to Brightwater Studio' }).click();
    await expect(
      page.getByRole('heading', { level: 1, name: 'Invite someone to Brightwater Studio' }),
    ).toBeVisible();
    const link = page.locator('pre code');
    await expect(link).toContainText(`${APP_ORIGIN}/invite?b=${brand.slug}&t=`);
    await settle(page);
    await page.getByRole('button', { name: 'Copy link' }).click();
    await expect(page.getByRole('button', { name: 'Copied' })).toBeVisible();
    await settle(page);
  });
});
