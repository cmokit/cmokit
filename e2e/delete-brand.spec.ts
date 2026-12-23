// Deleting a brand (HST-13, HST-21): on the account page, a creator with two brands switches to the
// one they no longer want, sees what goes with it, types delete, and lands on the brand they keep.

import { expect, test } from './fixtures.ts';
import { seed, settle, signIn } from './flow.ts';

test('a creator deletes a brand they no longer want, and keeps their other one', async ({
  page,
  request,
}) => {
  const also = 'Brightwater Pop-up';
  const brand = await seed(request, 'delete-brand', { also });
  const tab = (name: string) =>
    page.getByRole('navigation', { name: 'Account' }).getByRole('link', { name });

  await test.step('Switch to the brand to delete', async () => {
    await signIn(page, brand);
    await tab('Account').click();
    await page.getByRole('button', { name: 'Switch' }).click();
    await tab('Account').click();
    await expect(page.getByText(`${also} (shown on this page)`)).toBeVisible();
    await settle(page);
  });

  await test.step('See what goes with it', async () => {
    await page.getByRole('link', { name: `Delete ${also}` }).click();
    await expect(page.getByRole('heading', { level: 1, name: `Delete ${also}?` })).toBeVisible();
    await expect(page.getByText('Your other brands and your sign-in stay.')).toBeVisible();
    await settle(page);
  });

  await test.step('Confirm by typing delete', async () => {
    await page.getByRole('link', { name: 'Continue' }).click();
    await expect(
      page.getByRole('heading', { level: 1, name: "This can't be undone" }),
    ).toBeVisible();
    await page.getByLabel('Type delete to confirm.').fill('delete');
    await settle(page);
    await page.getByRole('button', { name: 'Delete brand' }).click();
  });

  await test.step('Land on the brand they keep', async () => {
    await expect(page.getByRole('heading', { level: 1, name: `${also} is deleted` })).toBeVisible();
    await settle(page);
    await page.getByRole('link', { name: 'Go to Brightwater Studio' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Brightwater Studio' })).toBeVisible();
    await settle(page);
  });
});
