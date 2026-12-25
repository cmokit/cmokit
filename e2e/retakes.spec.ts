// Recording only the beat that differs (ADR-0091): a Reel of an experiment whose lines after the first
// are another Reel's, word for word, takes that Reel's recording of them. On its upload page the person
// records beat 1 alone on the teleprompter, plays it back on into beat 2, and saves it; the voiceover
// is then that take and the other Reel's, beat by beat, and the make card's voice step is done.

import { expect, test } from './fixtures.ts';
import { APP_ORIGIN, call, seed, settle, signIn } from './flow.ts';

test('a creator records only the first beat of a second hook, on their phone', async ({
  page,
  request,
}) => {
  const brand = await seed(request, 'retakes', { render: true, retakes: true });
  const { first, second } = brand.seeded.retakes!;
  const card = () => page.getByRole('region', { name: 'Voiceover' });

  await test.step("The voice step asks for beat 1 alone, the rest from the first hook's recording", async () => {
    const making = await call<{ steps: { step: string; does: string }[] }>(
      request,
      brand,
      'piece_make',
      { id: second },
    );
    expect(making.steps.find((s) => s.step === 'voice')!.does).toBe(
      'Record beat 1 with the teleprompter. Beats 2 and 3 use your recording for The wobble in the hook.',
    );
  });

  await test.step('Open the voiceover: beat 1 is new, beats 2 and 3 use the first recording', async () => {
    await signIn(page, brand);
    await page.goto(`${APP_ORIGIN}/upload?b=${brand.slug}&p=${second}&step=voice`);
    await expect(card().getByRole('heading', { name: 'Record beat 1' })).toBeVisible();
    await expect(
      card().getByText(
        'Beats 2 and 3 say the same as The wobble in the hook, so they use that recording.',
      ),
    ).toBeVisible();
    await expect(card().getByText('New line, to record')).toBeVisible();
    await expect(card().getByText('Uses your recording for The wobble in the hook')).toHaveCount(2);
    // The list fits the phone: nothing runs off its side.
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      page.viewportSize()!.width,
    );
    await settle(page);
  });

  await test.step('Practice beat 1 alone on the teleprompter', async () => {
    await card().getByRole('button', { name: 'Record beat 1' }).click();
    await expect(card().getByText('Practice, not recording')).toBeVisible();
    await expect(card().getByText('Beat 1 of 3')).toBeVisible();
    const done = card().getByRole('heading', { name: 'Practice done' });
    for (let pressed = 0; pressed < 5 && !(await done.isVisible()); pressed++)
      await card().getByRole('button', { name: 'Next', exact: true }).click();
    await expect(done).toBeVisible();
    await expect(
      card().getByText('Record where you recorded the rest, so it sounds the same.'),
    ).toBeVisible();
    await settle(page);
  });

  await test.step('Record beat 1, play it back on into beat 2, and save it', async () => {
    await card().getByRole('button', { name: 'Record beat 1' }).click();
    await expect(card().getByText(/^Recording 0:0[1-9]$/)).toBeVisible({ timeout: 10_000 });
    await card().getByRole('button', { name: 'Stop recording' }).click();
    await expect(card().getByRole('heading', { name: 'Play your recording' })).toBeVisible();
    await expect(
      card().getByText(
        'Plays beat 1, then on into beat 2 from The wobble in the hook, as the video will sound.',
      ),
    ).toBeVisible();
    await settle(page);
    await card().getByRole('button', { name: 'Save beat 1' }).click();
    await expect(card().getByRole('heading', { name: 'Your voiceover' })).toBeVisible();
    await expect(card().getByText(/^Recorded [A-Z][a-z]{2} \d{1,2}$/)).toBeVisible();
    await expect(card().getByText('From The wobble in the hook')).toHaveCount(2);
    await expect(card().getByRole('button', { name: 'Redo' })).toHaveCount(3);
    await settle(page);
  });

  await test.step("The voice step is done, and the first hook's recording is kept for both", async () => {
    const making = await call<{ steps: { step: string; does: string; done: string | null }[] }>(
      request,
      brand,
      'piece_make',
      { id: second },
    );
    const voice = making.steps.find((s) => s.step === 'voice')!;
    expect(voice.does).toBe('Your recording is in. CMOKit puts it under the clips.');
    expect(voice.done).not.toBeNull();
    const other = await call<{ steps: { step: string; done: string | null }[] }>(
      request,
      brand,
      'piece_make',
      { id: first },
    );
    expect(other.steps.find((s) => s.step === 'voice')!.done).not.toBeNull();
  });
});
