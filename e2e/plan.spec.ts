// The plan card (ADR-0049): next week's plan with the experiment it runs and each piece's brief, which
// only the person's Approve the week starts and approves, together.

import { expect, test } from '@playwright/test';
import { call, seed, seen, settle, showCard } from './flow.ts';

test("a creator approves next week's plan, its experiment and its briefs, in one tap", async ({
  page,
  request,
}) => {
  const brand = await seed(request, 'plan');
  const card = await test.step("Claude shows next week's plan", async () => {
    const card = await showCard(page, brand, 'plan_show', {
      say: 'What is the plan for next week?',
    });
    await expect(card.getByRole('heading', { name: /^Plan for / })).toBeVisible();
    await expect(card.getByRole('region', { name: 'EXP-001' })).toBeVisible();
    await expect(
      card.getByText(/^Approve the week starts EXP-001 and approves all 2 briefs shown\.$/),
    ).toBeVisible();
    await settle(page);
    return card;
  });

  await test.step('Open a piece to read its brief', async () => {
    await card.getByText(/^A friend in the hook · /).click();
    await expect(card.getByText('Bring a friend, leave with two bowls').first()).toBeVisible();
    await settle(page);
  });

  await test.step('Approve the week, and the experiment starts and the briefs are approved', async () => {
    await card.getByRole('button', { name: 'Approve the week' }).click();
    await expect(card.getByText(/^Approved by /)).toBeVisible();
    expect((await seen(page)).calls, 'the tap went to CMOKit itself, not through the host').toEqual(
      [],
    );
    const plan = await call<{
      waiting: { experiments: string[]; briefs: string[] };
      experiments: { id: string; status: string }[];
      pieces: { status: string }[];
    }>(request, brand, 'plan_show');
    expect(plan.waiting).toEqual({ experiments: [], briefs: [] });
    expect(plan.experiments.find((e) => e.id === 'EXP-001')?.status).toBe('running');
    expect(plan.pieces.map((p) => p.status)).toEqual(['approved', 'approved']);
    await settle(page);
  });
});
