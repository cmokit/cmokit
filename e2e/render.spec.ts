// A Reel CMOKit makes (ADR-0060, CNT-39): the make card says who makes it and switches it in one tap; once
// the clips are uploaded and the voiceover is done, Make it renders the video on the server while the card
// says the person can leave and what comes next, and the card then plays each hook's video with Post to
// Instagram, Save video, Change and the steps to finish it in Edits. Post to Instagram shows the caption,
// which the person can change, and only Post now posts it (ADR-0028). Each clip and video plays right on
// the card (ADR-0061, CNT-40).

import { type Locator } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { call, seed, seen, settle, showCard } from './flow.ts';

/** Taps a video's play button on the card and waits until it is playing there. */
async function playIt(scope: Locator, label: string) {
  await scope.getByRole('button', { name: `Play ${label}` }).click();
  const video = scope.locator(`video[aria-label="${label}"]`);
  await expect
    .poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime), { timeout: 10_000 })
    .toBeGreaterThan(0.3);
}

test('CMOKit makes a Reel from its uploaded clips', async ({ page, request }) => {
  const brand = await seed(request, 'render', { render: true });
  const id = brand.seeded.approved;
  const card = await test.step('Ask Claude to make the approved Reel', async () => {
    const card = await showCard(page, brand, 'piece_make', {
      args: { id },
      say: "Let's make the wobble Reel.",
    });
    await expect(card.getByText('CMOKit puts this one together from your clips.')).toBeVisible();
    // The clips are uploaded already, so the card opens on the voiceover; step 1 shows them ready.
    await expect(card.getByRole('heading', { name: 'Record the voiceover' })).toBeVisible();
    await card
      .getByRole('list', { name: 'Steps' })
      .getByRole('button', { name: /Upload your clips/ })
      .click();
    const clips = card.getByRole('list', { name: 'Clips' });
    await expect(clips.getByRole('button', { name: 'Beat 1, ready, shown' })).toBeVisible();
    await expect(clips.getByRole('button', { name: 'Beat 2, ready' })).toBeVisible();
    await expect(card.getByRole('button', { name: 'Got it' })).toHaveCount(0);
    await expect(card.getByRole('button', { name: 'Upload it' })).toHaveCount(0);
    // Each uploaded clip plays right here, in place of what the beat shows.
    await playIt(card.getByRole('region', { name: 'Beat 1' }), 'hands on wet clay, close');
    await expect(
      card
        .getByRole('region', { name: 'Beat 1' })
        .getByRole('button', { name: 'Upload a new one' }),
    ).toBeVisible();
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
    await card
      .getByRole('list', { name: 'Steps' })
      .getByRole('button', { name: /Record the voiceover$/ })
      .click();
    await expect(card.getByRole('heading', { name: 'Record the voiceover' })).toBeVisible();
    await card.getByRole('button', { name: 'Done', exact: true }).click();
    await expect(card.getByRole('heading', { name: /^Make the videos?$/ })).toBeVisible();
    await settle(page);
    await card.getByRole('button', { name: 'Make it' }).click();
    // While it is made, the card says so, that the person can leave, and what comes next.
    await expect(card.getByRole('progressbar', { name: 'Making the video' })).toBeVisible();
    await expect(card.getByRole('list', { name: 'Then' }).getByRole('listitem').first()).toHaveText(
      'Watch it, and change it if you like',
    );
    await settle(page);
    // The card checks on its own, and plays the video once it is made.
    await expect(
      card.getByRole('list', { name: 'Videos' }).getByRole('button', { name: 'Save video' }),
    ).toBeVisible({ timeout: 20_000 });
    await expect(card.getByText('Video ready', { exact: true })).toBeVisible();
    await settle(page);
  });

  await test.step('Watch the video right on the card', async () => {
    await playIt(card.getByRole('list', { name: 'Videos' }), 'Your first bowl will wobble');
    await settle(page);
  });

  await test.step('Save the video, and see the steps to finish it in Edits', async () => {
    // A double tap, as a phone's ghost click sends, still asks Claude to open the video once.
    await card
      .getByRole('list', { name: 'Videos' })
      .getByRole('button', { name: 'Save video' })
      .dblclick();
    const made = await call<{ steps: { step: string; render?: { videos: { link: string }[] } }[] }>(
      request,
      brand,
      'piece_make',
      { id },
    );
    const link = made.steps.find((s) => s.step === 'render')!.render!.videos[0]!.link;
    await expect.poll(async () => (await seen(page)).opened).toContain(link);
    await page.waitForTimeout(500);
    expect((await seen(page)).opened.filter((l) => l === link)).toHaveLength(1);
    await card.getByRole('button', { name: 'Finish in Edits' }).click();
    await expect(
      card.getByRole('list', { name: 'Finish in Edits' }).getByRole('listitem'),
    ).toHaveCount(3);
    await card.getByRole('button', { name: 'Finish in Edits' }).click();
    await settle(page);
  });

  await test.step("Change shows each clip's text and the voiceover, each with what changes it", async () => {
    await card.getByRole('button', { name: 'Change', exact: true }).click();
    const clips = card.getByRole('region', { name: 'Clips' });
    await expect(clips.getByRole('button', { name: 'Upload a new one' }).first()).toBeVisible();
    await expect(
      card
        .getByRole('region', { name: 'Said over it' })
        .getByRole('button', { name: 'Record again' }),
    ).toBeVisible();
    expect((await seen(page)).messages, 'no message to Claude from the card').toEqual([]);
    await settle(page);
    await card.getByRole('button', { name: 'Back' }).click();
  });

  await test.step('Post to Instagram: change the caption, then Post now', async () => {
    await card
      .getByRole('list', { name: 'Videos' })
      .getByRole('button', { name: 'Post to Instagram' })
      .click();
    const post = card.getByRole('region', { name: 'Post to Instagram' });
    await expect(post.getByText(/^Posts to @\S+ now, where anyone can see it\.$/)).toBeVisible();
    await post.getByRole('button', { name: 'Change' }).click();
    const caption = 'Your first bowl will wobble. Come anyway. Link in bio.';
    await post.getByRole('textbox', { name: 'Caption' }).fill(caption);
    await post.getByRole('button', { name: 'Save' }).click();
    await expect(post.getByText(caption)).toBeVisible();
    await settle(page);
    await post.getByRole('button', { name: 'Post now' }).click();
    await expect(card.getByText('Posted', { exact: true })).toBeVisible({ timeout: 20_000 });
    const shown = await call<{ piece: { status: string } }>(request, brand, 'piece_show', { id });
    expect(shown.piece.status).toBe('posted');
    const { messages, calls } = await seen(page);
    expect(messages, 'no message to Claude from the card').toEqual([]);
    expect(calls, 'the taps went to CMOKit itself, not through the host').toEqual([]);
    await settle(page);
  });
});
