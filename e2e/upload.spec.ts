// A piece's upload page (ADR-0059): opened from the make card's clips step, it shows one card for each
// beat and one for the voiceover (read whole, or practiced and recorded on its teleprompter with a stand-in microphone), stepped through with the arrows, Next beat or a tap on the strip, and
// kept in the page's link. It takes each beat's clip from the phone and the Reel's voiceover, and the
// make card then shows those beats uploaded and ready. Edit text changes a beat's on-screen text
// or the script, approved by that save. Ask Claude keeps the person's question on the piece, with a
// link back to the card they asked it from.

import { expect, test } from './fixtures.ts';
import { APP_ORIGIN, call, seed, settle, signIn } from './flow.ts';

/** A few bytes standing in for a phone's clip or recording: the server keeps what it is sent. */
const file = (name: string, mimeType: string) => ({
  name,
  mimeType,
  buffer: Buffer.from(`stand-in ${name}`),
});

test("a creator uploads a Reel's clips and voiceover from their phone", async ({
  page,
  request,
}) => {
  const brand = await seed(request, 'upload');
  const id = brand.seeded.approved;
  const link = await test.step('The make card links the upload page', async () => {
    const making = await call<{
      steps: { step: string; items: { label: string; open?: string }[] }[];
    }>(request, brand, 'piece_make', { id });
    const open = making.steps
      .find((s) => s.step === 'clips')!
      .items.find((i) => i.label === 'Upload page')!.open!;
    expect(open).toBe(`${APP_ORIGIN}/upload?b=${brand.slug}&p=${id}`);
    return open;
  });

  const steps = page.getByRole('list', { name: 'Clips' });
  const card = (name: string) => page.getByRole('region', { name });
  await test.step('Sign in and open the upload page on the first beat', async () => {
    await signIn(page, brand);
    await page.goto(link);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Your first bowl will wobble' }),
    ).toBeVisible();
    await expect(page.getByText('Beat 1 of 2')).toBeVisible();
    await expect(steps.getByRole('button')).toHaveCount(3);
    await expect(card('Beat 1').getByText('SHOW THIS')).toBeVisible();
    // The cards out of view stay in their row: the page is no wider than the phone, so it never zooms out.
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      page.viewportSize()!.width,
    );
    await expect(page).toHaveURL(/[?&]beat=1(&|$)/);
    await settle(page);
  });

  await test.step("Upload each beat's clip, stepping on with Next beat", async () => {
    await card('Beat 1')
      .locator('input[type=file]')
      .setInputFiles(file('clay.mov', 'video/quicktime'));
    await expect(steps.getByRole('button', { name: 'Beat 1, ready' })).toBeVisible();
    await expect(card('Beat 1').getByText('Uploaded', { exact: true })).toBeVisible();
    await expect(card('Beat 1').getByText('Looks right? On to beat 2.')).toBeVisible();
    await expect(card('Beat 1').getByText('Record it again')).toBeVisible();
    await settle(page);
    await card('Beat 1').getByRole('button', { name: 'Next beat' }).click();
    await expect(page.getByText('Beat 2 of 2')).toBeVisible();
    await expect(page).toHaveURL(/[?&]beat=2(&|$)/);
    await card('Beat 2').locator('input[type=file]').setInputFiles(file('bowl.mp4', 'video/mp4'));
    await expect(steps.getByRole('button', { name: 'Beat 2, ready' })).toBeVisible();
    await settle(page);
  });

  await test.step('A reload comes back to the same beat, its clip in the frame, and the arrow steps back', async () => {
    await page.reload();
    await expect(page.getByText('Beat 2 of 2')).toBeVisible();
    await expect(card('Beat 2').getByLabel(/^Your clip of /)).toHaveAttribute('src', /[?&]play=1$/);
    await expect(card('Beat 2').getByText('Looks right? On to the voiceover.')).toBeVisible();
    await page.getByRole('button', { name: 'Previous beat' }).click();
    await expect(page.getByText('Beat 1 of 2')).toBeVisible();
    await settle(page);
  });

  await test.step("Edit a beat's on-screen text, and the save keeps the piece approved", async () => {
    await card('Beat 1').getByRole('button', { name: 'Edit text' }).click();
    await card('Beat 1').getByLabel('Text on screen').fill('First bowls wobble');
    await card('Beat 1').getByRole('button', { name: 'Save', exact: true }).click();
    await expect(card('Beat 1').getByText('Saved.', { exact: true })).toBeVisible();
    const shown = await call<{
      piece: { status: string };
      beats: { beat: number; text: string | null }[];
    }>(request, brand, 'piece_show', { id });
    expect(shown.piece.status).toBe('approved');
    expect(shown.beats.find((b) => b.beat === 1)!.text).toBe('First bowls wobble');
    await settle(page);
  });

  await test.step('Ask Claude about a beat, and the question waits on the piece', async () => {
    await card('Beat 1').getByRole('button', { name: 'Ask Claude' }).click();
    await card('Beat 1').getByLabel("What's on your mind?").fill('Should the bowl be wet or dry?');
    await card('Beat 1').getByRole('button', { name: 'Save and go to Claude' }).click();
    await expect(
      card('Beat 1').getByText('Saved. Go back to Claude, and it will pick up from here.'),
    ).toBeVisible();
    const making = await call<{ left?: { step: number; text: string; back?: string } }>(
      request,
      brand,
      'piece_make',
      { id },
    );
    expect([making.left?.step, making.left?.text]).toEqual([1, 'Should the bowl be wet or dry?']);
    expect(making.left?.back).toBe(`${link}&beat=1`);
    await settle(page);
  });

  await test.step('Tap the last step to add the voiceover', async () => {
    await steps.getByRole('button', { name: 'Voiceover' }).click();
    await expect(page).toHaveURL(/[?&]step=voice(&|$)/);
    await expect(
      card('Voiceover').getByText('Your first bowl will wobble. That is the point.'),
    ).toBeVisible();
    await settle(page);
  });

  await test.step('Practice the script on the teleprompter, which records nothing', async () => {
    await card('Voiceover').getByRole('switch', { name: 'Teleprompter' }).click();
    await expect(card('Voiceover').getByText('Practice, not recording')).toBeVisible();
    // Nothing moves until Play; the controls start over, go back and go on.
    for (const name of ['Start over', 'Back', 'Play', 'Next']) {
      await expect(card('Voiceover').getByRole('button', { name, exact: true })).toBeVisible();
    }
    for (const name of ['Back', 'Start over']) {
      await card('Voiceover').getByRole('button', { name, exact: true }).click();
    }
    await card('Voiceover')
      .getByRole('slider', { name: /^Speed/ })
      .fill('125');
    await card('Voiceover')
      .getByRole('slider', { name: /^Text size/ })
      .fill('130');
    // Play counts down 3, 2, 1 first; Cancel stops the count.
    await card('Voiceover').getByRole('button', { name: 'Play', exact: true }).click();
    await expect(card('Voiceover').getByText(/^Starting in [1-3]$/)).toBeVisible();
    await card('Voiceover').getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(
      card('Voiceover').getByRole('button', { name: 'Play', exact: true }),
    ).toBeVisible();
    // Counted down, it plays; a tap on the text pauses it, and another plays it on.
    await card('Voiceover').getByRole('button', { name: 'Play', exact: true }).click();
    await expect(card('Voiceover').getByText('Tap the text to pause', { exact: true })).toBeVisible(
      {
        timeout: 5_000,
      },
    );
    await card('Voiceover').getByRole('button', { name: 'Tap the text to pause' }).click();
    await expect(card('Voiceover').getByText('Paused. Tap to play.')).toBeVisible();
    await card('Voiceover').getByRole('button', { name: 'Tap the text to play' }).click();
    await expect(card('Voiceover').getByRole('heading', { name: 'Practice done' })).toBeVisible({
      timeout: 20_000,
    });
    await expect(card('Voiceover').getByRole('button', { name: 'Practice again' })).toBeVisible();
    await settle(page);
    // Practiced again, Next goes on a line at a time to the end of the script.
    await card('Voiceover').getByRole('button', { name: 'Practice again' }).click();
    const done = card('Voiceover').getByRole('heading', { name: 'Practice done' });
    for (let pressed = 0; pressed < 20 && !(await done.isVisible()); pressed++) {
      await card('Voiceover').getByRole('button', { name: 'Next', exact: true }).click();
    }
    await expect(done).toBeVisible();
  });

  await test.step('Record the voiceover on the teleprompter, play it back and save it', async () => {
    await card('Voiceover').getByRole('button', { name: 'Record the voiceover' }).click();
    await expect(card('Voiceover').getByText('Get ready')).toBeVisible();
    await expect(card('Voiceover').getByText(/^Recording 0:0[2-9]$/)).toBeVisible({
      timeout: 10_000,
    });
    // Pause holds the take, and Resume carries it on; a tap on the text does the same.
    await card('Voiceover').getByRole('button', { name: 'Pause', exact: true }).click();
    await expect(card('Voiceover').getByText(/^Paused 0:0\d$/)).toBeVisible();
    await card('Voiceover').getByRole('button', { name: 'Resume', exact: true }).click();
    await expect(card('Voiceover').getByText(/^Recording 0:\d\d$/)).toBeVisible();
    await card('Voiceover').getByRole('button', { name: 'Tap the text to pause' }).click();
    await expect(card('Voiceover').getByText(/^Paused 0:\d\d$/)).toBeVisible();
    await card('Voiceover').getByRole('button', { name: 'Tap the text to play' }).click();
    await expect(card('Voiceover').getByText(/^Recording 0:\d\d$/)).toBeVisible();
    await card('Voiceover').getByRole('button', { name: 'Stop recording' }).click();
    await expect(
      card('Voiceover').getByRole('heading', { name: 'Play your recording' }),
    ).toBeVisible();
    await settle(page);
    await card('Voiceover').getByRole('button', { name: 'Save this recording' }).click();
    await expect(card('Voiceover').getByRole('heading', { name: 'Read it through' })).toBeVisible();
    await expect(
      card('Voiceover').getByRole('link', { name: 'Download your recording' }),
    ).toBeVisible();
    await settle(page);
  });

  await test.step('Choose a recording in its place', async () => {
    await card('Voiceover')
      .locator('input[type=file]')
      .setInputFiles(file('voice.m4a', 'audio/mp4'));
    await expect(
      card('Voiceover').getByRole('link', { name: 'Download your recording' }),
    ).toBeVisible();
    await expect(page.getByText('All set. Go back to Claude to make the Reel.')).toBeVisible();
    await settle(page);
  });

  await test.step('The make card shows the clips ready', async () => {
    const making = await call<{
      steps: {
        step: string;
        beats?: { how: string; ready: boolean }[];
        items: { label: string }[];
      }[];
    }>(request, brand, 'piece_make', { id });
    expect(
      making.steps.find((s) => s.step === 'clips')!.beats!.map((b) => [b.how, b.ready]),
    ).toEqual([
      ['uploaded', true],
      ['uploaded', true],
    ]);
    expect(making.steps.find((s) => s.step === 'voice')!.items.map((i) => i.label)).toEqual([
      'Script',
      'Your recording',
    ]);
  });
});
