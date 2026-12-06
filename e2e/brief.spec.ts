// The brief card (ADR-0049): a drafted piece's brief, Change, which sends Claude the person's words,
// and Approve, which only the person's tap records; then Make it, which asks for the make card.

import { expect, test } from '@playwright/test';
import { call, seed, seen, settle, showCard, type } from './flow.ts';

test('a creator reads a brief, asks for a change, approves it and starts making it', async ({ page, request }) => {
  const brand = await seed(request, 'brief');
  const id = brand.seeded.drafted;
  const card = await test.step('Claude shows the brief', async () => {
    const card = await showCard(page, brand, 'piece_show', { args: { id }, say: 'Show me the brief for the calm one.' });
    await expect(card.getByRole('heading', { name: 'Clay under the nails' })).toBeVisible();
    await settle(page);
    return card;
  });

  await test.step('Ask for a change in your own words', async () => {
    await card.getByRole('button', { name: 'Change' }).click();
    await type(card.getByRole('textbox'), 'Open on the wheel, not the table.');
    await card.getByRole('button', { name: 'Send to Claude' }).click();
    await expect(page.locator('.user').last()).toContainText('Open on the wheel, not the table.');
    await settle(page);
  });

  await test.step('Approve the brief', async () => {
    await showCard(page, brand, 'piece_show', { args: { id }, say: 'Looks right now.' });
    await card.getByRole('button', { name: 'Approve' }).click();
    await expect(card.getByRole('button', { name: 'Make it' })).toBeVisible();
    const shown = await call<{ piece: { status: string } }>(request, brand, 'piece_show', { id });
    expect(shown.piece.status).toBe('approved');
    await settle(page);
  });

  await test.step('Make it', async () => {
    await card.getByRole('button', { name: 'Make it' }).click();
    await expect(page.locator('.user').last()).toHaveText(`Open the make card for Clay under the nails (piece ${id}).`);
    expect((await seen(page)).messages).toEqual([`Open the make card for Clay under the nails (piece ${id}).`]);
    await expect(card.getByRole('button', { name: 'Sent' })).toBeDisabled();
    await expect(card.getByText('Sent to Claude. It answers in the chat.')).toBeVisible();
    await settle(page);
  });
});
