// A Reel CMOKit makes (ADR-0060, CNT-39): the make card says who makes it and switches it in one tap; once
// the clips are uploaded and the voiceover is done, Make it renders the video on the server, and the card
// then offers each hook's video to save, Redo with a note, and the steps to finish it in Edits. Each clip
// and video plays right on the card (ADR-0061, CNT-40).

import { expect, test, type Locator } from '@playwright/test';
import { call, seed, seen, settle, showCard } from './flow.ts';

/** Taps a video's play button on the card and waits until it is playing there. */
async function playIt(scope: Locator, label: string) {
  await scope.getByRole('button', { name: `Play ${label}` }).click();
  const video = scope.locator(`video[aria-label="${label}"]`);
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime), { timeout: 10_000 }).toBeGreaterThan(0.3);
}

test('CMOKit makes a Reel from its uploaded clips', async ({ page, request }) => {
  const brand = await seed(request, 'render', { render: true });
  const id = brand.seeded.approved;
  const card = await test.step('Ask Claude to make the approved Reel', async () => {
    const card = await showCard(page, brand, 'piece_make', { args: { id }, say: 'Let\'s make the wobble Reel.' });
    await expect(card.getByText('CMOKit puts this one together from your clips.')).toBeVisible();
    // The clips are uploaded already, so the card opens on the voiceover; step 1 shows them ready.
    await expect(card.getByRole('heading', { name: 'Record the voiceover' })).toBeVisible();
    await card.getByRole('list', { name: 'Steps' }).getByRole('button', { name: /Upload your clips/ }).click();
    const clips = card.getByRole('list', { name: 'Clips' });
    await expect(clips.getByRole('listitem', { name: 'Beat 1' }).getByText('Ready')).toBeVisible();
    await expect(clips.getByRole('listitem', { name: 'Beat 2' }).getByText('Ready')).toBeVisible();
    await expect(card.getByRole('button', { name: 'Got it' })).toHaveCount(0);
    // Each uploaded clip plays right here.
    await playIt(clips.getByRole('listitem', { name: 'Beat 1' }), 'hands on wet clay, close');
    await settle(page);
    return card;
  });

  await test.step('Switch it to Edits and back', async () => {
    await card.getByRole('button', { name: 'Make this one in Edits' }).click();
    await expect(card.getByText('You put this one together in Edits.')).toBeVisible();
    await settle(page);
    await card.getByRole('button', { name: 'Have CMOKit make this one' }).click();
    await expect(card.getByText('CMOKit puts this one together from your clips.')).toBeVisible();
    await settle(page);
  });

  await test.step('Record the voiceover, then make the video', async () => {
    await card.getByRole('button', { name: 'Next' }).click();
    await expect(card.getByRole('heading', { name: 'Record the voiceover' })).toBeVisible();
    await card.getByRole('button', { name: 'Done', exact: true }).click();
    await expect(card.getByRole('heading', { name: /^Make the videos?$/ })).toBeVisible();
    await settle(page);
    await card.getByRole('button', { name: 'Make it' }).click();
    await expect(card.getByRole('list', { name: 'Videos' }).getByRole('button', { name: 'Save video' })).toBeVisible({ timeout: 20_000 });
    await settle(page);
  });

  await test.step('Watch the video right on the card', async () => {
    await playIt(card.getByRole('list', { name: 'Videos' }), 'Your first bowl will wobble');
    await settle(page);
  });

  await test.step('Save the video, and see the steps to finish it in Edits', async () => {
    // A double tap, as a phone's ghost click sends, still asks Claude to open the video once.
    await card.getByRole('list', { name: 'Videos' }).getByRole('button', { name: 'Save video' }).dblclick();
    const made = await call<{ steps: { step: string; render?: { videos: { link: string }[] } }[] }>(request, brand, 'piece_make', { id });
    const link = made.steps.find((s) => s.step === 'render')!.render!.videos[0]!.link;
    await expect.poll(async () => (await seen(page)).opened).toContain(link);
    await page.waitForTimeout(500);
    expect((await seen(page)).opened.filter((l) => l === link)).toHaveLength(1);
    await card.getByRole('button', { name: 'Finish in Edits' }).click();
    await expect(card.getByRole('list', { name: 'Finish in Edits' }).getByRole('listitem')).toHaveCount(3);
    await settle(page);
  });

  await test.step('A change to the video is asked of Claude in the chat', async () => {
    await expect(card.getByText('Ask Claude in the chat to change this video.')).toBeVisible();
    await expect(card.getByRole('button', { name: 'Redo with this note' })).toHaveCount(0);
    expect((await seen(page)).messages, 'no message to Claude from the card').toEqual([]);
    await settle(page);
  });
});
