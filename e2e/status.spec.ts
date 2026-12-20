// The status card (ADR-0049): what is left to do, the next thing first, the rest opened in place from
// Show more, and a step's button, such as a brief's Open brief, which opens the step's own card in place.

import { expect, test } from './fixtures.ts';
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

  await test.step('Tap the next step, and its card opens in place', async () => {
    await card
      .getByRole('region', { name: 'Next' })
      .getByRole('button', { name: 'Open plan' })
      .click();
    await expect(card.getByRole('region', { name: 'EXP-001', exact: true })).toBeVisible();
    await expect(card.getByRole('heading', { name: 'To do' })).toHaveCount(0);
    const { messages, calls } = await seen(page);
    expect(messages, 'no message to Claude, which some hosts refuse').toEqual([]);
    expect(calls, 'the tap went to CMOKit itself, not through the host').toEqual([]);
    await settle(page);
  });
});

test("a creator opens a Reel's brief from what is left to do", async ({ page, request }) => {
  const brand = await seed(request, 'status-brief');
  const card = await test.step('Ask Claude what is left to do, and show it all', async () => {
    const shown = await showCard(page, brand, 'work_status', { say: 'What still needs me?' });
    await expect(shown.getByRole('heading', { name: 'To do' })).toBeVisible();
    const more = shown.getByRole('button', { name: /^Show \d+ more$/ });
    if (await more.isVisible()) await more.click();
    await settle(page);
    return shown;
  });

  await test.step('Tap Open brief, and the brief opens in place, ready to approve', async () => {
    await card.getByRole('button', { name: 'Open brief' }).first().click();
    await expect(card.getByRole('button', { name: 'Approve', exact: true })).toBeVisible();
    await expect(card.getByRole('heading', { name: 'To do' })).toHaveCount(0);
    const { messages, calls } = await seen(page);
    expect(messages, 'no message to Claude, which some hosts refuse').toEqual([]);
    expect(calls, 'the tap went to CMOKit itself, not through the host').toEqual([]);
    await settle(page);
  });
});
