// The brief card (ADR-0049): a drafted piece's brief, Change, which sends Claude the person's words,
// and Approve, which only the person's tap records; then Make it, which asks for the make card. The
// beats' clips CMOKit keeps play in a row under the script (ADR-0061).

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

test('a creator watches a beat\'s clip right under the brief\'s script', async ({ page, request }) => {
  const brand = await seed(request, 'brief-clips', { render: true });
  const clips = await test.step('Claude shows the brief, its clips under the script', async () => {
    const card = await showCard(page, brand, 'piece_show', { args: { id: brand.seeded.approved }, say: 'Show me the brief with its clips.' });
    const clips = card.getByRole('region', { name: 'Clips' });
    await expect(clips.getByRole('listitem')).toHaveCount(2);
    // The clips sit above Details, which stays folded.
    await expect(card.getByRole('group', { name: 'Details' })).not.toHaveAttribute('open', '');
    await settle(page);
    return clips;
  });

  await test.step('Tap a clip and watch it right there', async () => {
    await clips.getByRole('button', { name: 'Play Beat 1' }).click();
    const video = clips.locator('video[aria-label="Beat 1"]');
    await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime), { timeout: 10_000 }).toBeGreaterThan(0.3);
    await settle(page);
  });
});
