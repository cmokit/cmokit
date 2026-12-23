// A paid test's Reels are boosted together (ADR-0090): Done on the last Reel's post step finds it on
// Instagram, the step then says all the test's Reels are posted and offers Propose the test, and the
// boost card shows every Reel in the test with one Approve and run, here against the stand-in Meta.

import { expect, test } from './fixtures.ts';
import { seed, seen, settle, showCard } from './flow.ts';

test("a creator proposes a paid test's Reels together and approves them as one test", async ({
  page,
  request,
}) => {
  const brand = await seed(request, 'boost-test', { test: true });
  const { experiment, pieces } = brand.seeded.test!;
  const card = await test.step('Post the last Reel of the paid test', async () => {
    const shown = await showCard(page, brand, 'piece_make', {
      args: { id: pieces[1] },
      say: "The second hook Reel is up. Let's boost the test.",
    });
    // Its brief has no beats to film, so posting is its one step, open from the start.
    const steps = shown.getByRole('list', { name: 'Steps' });
    await shown.getByRole('button', { name: "Done, it's posted" }).click();
    await expect(shown.getByRole('button', { name: "Done, it's posted" })).toHaveCount(0);
    if (!(await shown.getByRole('region', { name: 'Your post' }).isVisible()))
      await steps.getByRole('button', { name: /Post it$/ }).click();
    const post = shown.getByRole('region', { name: 'Your post' });
    await expect(post.getByText(`All 2 Reels in ${experiment} are posted`)).toBeVisible();
    await expect(post.getByRole('button', { name: 'Propose a boost' })).toHaveCount(0);
    await settle(page);
    return shown;
  });

  await test.step('Propose the test, and the form sets the budget for each Reel', async () => {
    await card
      .getByRole('region', { name: 'Your post' })
      .getByRole('button', { name: 'Propose the test' })
      .click();
    const form = card.getByRole('form', { name: 'Boost the test' });
    await expect(form).toBeVisible();
    await form.getByLabel(/^Budget for each/).fill('10');
    await form.getByLabel(/^Spend limit/).fill('200');
    await expect(form.getByText(/All 2 together can spend at most/)).toBeVisible();
    await settle(page);
  });

  await test.step('The boost card shows both Reels, with one Approve and run', async () => {
    await card.getByRole('button', { name: 'Propose the test' }).click();
    await expect(card.getByRole('heading', { name: 'Boost 2 Reels as one test' })).toBeVisible();
    await expect(
      card.getByRole('list', { name: 'Posts in the test' }).locator(':scope > li'),
    ).toHaveCount(2);
    await expect(card.getByRole('button', { name: 'Approve and run' })).toHaveCount(1);
    await settle(page);
  });

  await test.step('Approve and run starts both together', async () => {
    await card.getByRole('button', { name: 'Approve and run' }).click();
    await expect(card.getByText(/The test is running on Meta/)).toBeVisible();
    expect(
      (await seen(page)).calls,
      'the taps went to CMOKit itself, not through the host',
    ).toEqual([]);
    await settle(page);
  });
});
