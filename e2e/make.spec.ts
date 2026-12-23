// The make card (ADR-0049): an approved piece by its title, its steps listed in order, each opening in
// place under its line, the clips step first with Got it on each beat, then each step in turn with Done,
// or Skip on the optional track, and Done on the post step, which finds the post on the brand's
// Instagram and records it; then Propose a boost, whose
// form opens the boost card in place, where only Approve spends. The voiceover step shows its script whole.

import { expect, test } from './fixtures.ts';
import { CAPTIONS } from './names.ts';
import { call, seed, seen, settle, showCard } from './flow.ts';

test('a creator makes and posts an approved Reel, step by step', async ({ page, request }) => {
  const brand = await seed(request, 'make');
  const id = brand.seeded.approved;
  const card = await test.step('Ask Claude to make the approved Reel', async () => {
    const card = await showCard(page, brand, 'piece_make', {
      args: { id },
      say: "Let's make the wobble Reel.",
    });
    await expect(card.getByRole('heading', { name: 'Your first bowl will wobble' })).toBeVisible();
    await expect(card.getByRole('list', { name: 'Steps' }).locator(':scope > li')).toHaveCount(6);
    await expect(card.getByRole('region', { name: 'Get your clips' })).toBeVisible();
    await settle(page);
    return card;
  });

  await test.step("Get each beat's clip, one beat at a time", async () => {
    const clips = card.getByRole('list', { name: 'Clips' });
    await expect(clips.getByRole('button')).toHaveCount(2);
    await expect(card.getByText('Beat 1 of 2')).toBeVisible();
    const beat = (n: number) => card.getByRole('region', { name: `Beat ${n}` });
    await expect(beat(1)).toContainText('Film it on your phone');
    await expect(beat(1).getByText('SHOW THIS')).toBeVisible();
    await beat(1).getByRole('button', { name: 'Got it' }).click();
    // Got it goes on to the next beat still to get, and the strip shows the first one ready.
    await expect(card.getByText('Beat 2 of 2')).toBeVisible();
    await expect(clips.getByRole('button', { name: 'Beat 1, ready' })).toBeVisible();
    await expect(beat(2)).toContainText('Use yours, from your camera roll.');
    await settle(page);
    await beat(2).getByRole('button', { name: 'Got it' }).click();
    // With every clip ready, the next step opens on its own, and the clips step's line counts them all ready.
    await expect(card.getByRole('region', { name: 'Put it together in Edits' })).toBeVisible();
    await expect(
      card.getByRole('list', { name: 'Steps' }).getByRole('button', { name: /Get your clips/ }),
    ).toContainText('2 of 2 ready');
    await settle(page);
  });

  await test.step('Mark each step done', async () => {
    for (let i = 0; i < 12; i++) {
      const posting = card.getByRole('button', { name: "Done, it's posted" });
      if (await posting.isVisible()) break;
      if (await card.getByRole('heading', { name: 'Record the voiceover' }).isVisible()) {
        // The script shows whole, to read before recording: a box that scrolls inside the card
        // doesn't scroll on every phone.
        const script = card.locator('pre', { hasText: 'Your first bowl will wobble.' });
        await expect(script).toBeVisible();
        expect(await script.evaluate((el) => getComputedStyle(el).maxHeight)).toBe('none');
      }
      const skip = card.getByRole('button', { name: 'Skip' });
      const done = card.getByRole('button', { name: 'Done', exact: true });
      if (await skip.isVisible()) await skip.click();
      else await done.click();
      await settle(page);
    }
    await expect(card.getByRole('button', { name: "Done, it's posted" })).toBeVisible();
  });

  await test.step('Post it, and CMOKit finds the post on Instagram', async () => {
    await card.getByRole('button', { name: "Done, it's posted" }).click();
    // The card moves on to the Story step; the post found shows on the post step, one up.
    await expect(card.getByRole('heading', { name: 'Share it to your Story' })).toBeVisible();
    // The post found opens in Instagram, where Share and the link sticker are.
    await expect(card.getByRole('button', { name: 'Open your Reel in Instagram' })).toBeVisible();
    await settle(page);
    await card
      .getByRole('list', { name: 'Steps' })
      .getByRole('button', { name: /Post it$/ })
      .click();
    await expect(card.getByRole('region', { name: 'Your post' })).toBeVisible();
    const made = await call<{ piece: { status: string; url: string | null } }>(
      request,
      brand,
      'piece_show',
      { id },
    );
    expect(made.piece.status).toBe('posted');
    await expect(card.getByText(CAPTIONS.made)).toBeVisible();
    await settle(page);
  });

  await test.step('Propose a boost, and the form asks only for what it needs', async () => {
    await card
      .getByRole('region', { name: 'Your post' })
      .getByRole('button', { name: 'Propose a boost' })
      .click();
    const form = card.getByRole('form', { name: 'Boost this post' });
    await expect(form).toBeVisible();
    await expect(form.getByRole('button', { name: 'Propose' })).toBeDisabled();
    await form.getByLabel(/^Budget/).fill('10');
    await form.getByLabel(/^Spend limit/).fill('50');
    await expect(form.getByRole('button', { name: 'Propose' })).toBeEnabled();
    await settle(page);
  });

  await test.step('Propose, and the boost card opens in place, where only Approve spends', async () => {
    await card.getByRole('button', { name: 'Propose' }).click();
    await expect(card.getByRole('heading', { name: 'Boost' })).toBeVisible();
    await expect(card.getByRole('button', { name: 'Approve and run' })).toBeVisible();
    const { messages, calls } = await seen(page);
    expect(messages, 'no message to Claude from the card').toEqual([]);
    expect(calls, 'the taps went to CMOKit itself, not through the host').toEqual([]);
    await settle(page);
  });
});
