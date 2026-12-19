// The upload probe's card: a throwaway test that a card can pick a video and send it to CMOKit, which
// counts what arrived and keeps nothing.

import { expect, test } from '@playwright/test';
import { seed, settle, showCard } from './flow.ts';

test('a person picks a clip on the card and sees all of it arrive', async ({ page, request }) => {
  const brand = await seed(request, 'probe');
  const card = await showCard(page, brand, 'upload_probe', {
    say: 'Test uploading a clip from the card',
  });
  await expect(card.getByRole('heading', { name: 'Upload test' })).toBeVisible();
  const clip = Buffer.alloc(12 * 1024 * 1024, 7);
  await card
    .locator('input[type=file]')
    .setInputFiles({ name: 'beat-1.mov', mimeType: 'video/quicktime', buffer: clip });
  await expect(card.getByText('beat-1.mov')).toBeVisible();
  await card.getByRole('button', { name: 'Upload it' }).click();
  await expect(card.getByText('It worked: CMOKit got all 12.0 MB')).toBeVisible();
  await settle(page);
});
