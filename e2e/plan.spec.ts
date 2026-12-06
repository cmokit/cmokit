// The plan card (ADR-0049): next week's plan with the experiment it runs, which only the person's
// Approve starts.

import { expect, test } from '@playwright/test';
import { call, seed, seen, settle, showCard } from './flow.ts';

test('a creator approves next week\'s plan and starts its experiment', async ({ page, request }) => {
  const brand = await seed(request, 'plan');
  const card = await test.step('Claude shows next week\'s plan', async () => {
    const card = await showCard(page, brand, 'plan_show', { say: 'What is the plan for next week?' });
    await expect(card.getByRole('heading', { name: /^Plan for / })).toBeVisible();
    await expect(card.getByRole('region', { name: 'EXP-001' })).toBeVisible();
    await settle(page);
    return card;
  });

  await test.step('Approve it, and the experiment starts', async () => {
    await card.getByRole('button', { name: 'Approve' }).click();
    await expect(card.getByText(/^Started by /)).toBeVisible();
    expect((await seen(page)).calls.map((c) => c.name)).toEqual(['experiments_start']);
    const plan = await call<{ waiting: string[]; experiments: { id: string; status: string }[] }>(request, brand, 'plan_show');
    expect(plan.waiting).toEqual([]);
    expect(plan.experiments.find((e) => e.id === 'EXP-001')?.status).toBe('running');
    await settle(page);
  });
});
