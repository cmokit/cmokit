// A piece's upload page (ADR-0059): opened from the make card's clips step, it takes each beat's clip
// from the phone and the Reel's voiceover, and the make card then shows those beats uploaded and ready.

import { expect, test } from '@playwright/test';
import { APP_ORIGIN, call, seed, settle, signIn } from './flow.ts';

/** A few bytes standing in for a phone's clip or recording: the server keeps what it is sent. */
const file = (name: string, mimeType: string) => ({ name, mimeType, buffer: Buffer.from(`stand-in ${name}`) });

test('a creator uploads a Reel\'s clips and voiceover from their phone', async ({ page, request }) => {
  const brand = await seed(request, 'upload');
  const id = brand.seeded.approved;
  const link = await test.step('The make card links the upload page', async () => {
    const making = await call<{ steps: { step: string; items: { label: string; open?: string }[] }[] }>(request, brand, 'piece_make', { id });
    const open = making.steps.find((s) => s.step === 'clips')!.items.find((i) => i.label === 'Upload page')!.open!;
    expect(open).toBe(`${APP_ORIGIN}/upload?b=${brand.slug}&p=${id}`);
    return open;
  });

  await test.step('Sign in and open the upload page', async () => {
    await signIn(page, brand);
    await page.goto(link);
    await expect(page.getByRole('heading', { level: 1, name: 'Your first bowl will wobble' })).toBeVisible();
    await expect(page.getByText('0 of 2 clips ready')).toBeVisible();
    await settle(page);
  });

  const beat = (n: number) => page.getByRole('list', { name: 'Clips' }).getByRole('listitem').nth(n - 1);
  await test.step('Upload each beat\'s clip', async () => {
    await beat(1).locator('input[type=file]').setInputFiles(file('clay.mov', 'video/quicktime'));
    await expect(beat(1).getByText('Uploaded')).toBeVisible();
    await expect(beat(1).getByRole('link', { name: 'Download the clip' })).toBeVisible();
    await settle(page);
    await beat(2).locator('input[type=file]').setInputFiles(file('bowl.mp4', 'video/mp4'));
    await expect(beat(2).getByText('Uploaded')).toBeVisible();
    await expect(page.getByText('2 of 2 clips ready')).toBeVisible();
    await settle(page);
  });

  await test.step('Add the voiceover', async () => {
    const voice = page.getByRole('heading', { name: 'Voiceover' });
    await voice.scrollIntoViewIfNeeded();
    await expect(page.getByText('Your first bowl will wobble. That is the point.')).toBeVisible();
    await page.locator('section', { has: voice }).locator('input[type=file]').setInputFiles(file('voice.m4a', 'audio/mp4'));
    await expect(page.getByRole('link', { name: 'Download your recording' })).toBeVisible();
    await settle(page);
  });

  await test.step('The make card shows the clips ready', async () => {
    const making = await call<{ steps: { step: string; beats?: { how: string; ready: boolean }[]; items: { label: string }[] }[] }>(request, brand, 'piece_make', { id });
    expect(making.steps.find((s) => s.step === 'clips')!.beats!.map((b) => [b.how, b.ready])).toEqual([['uploaded', true], ['uploaded', true]]);
    expect(making.steps.find((s) => s.step === 'voice')!.items.map((i) => i.label)).toEqual(['Script', 'Your recording']);
  });
});
