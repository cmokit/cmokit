// The brief card (ADR-0049): in the chat, a short card that says what changed, what stays approved and
// what Approve saves, with a line that says to ask Claude in the chat for more changes; Open shows the
// whole storyboard full screen, each unchanged beat folded, with Change to edit its words or how a Reel
// is cut (ADR-0060). Approve, which only the person's tap records, turns the card to the next step and
// what follows. Each beat's clip CMOKit keeps plays beside its words (ADR-0061).

import { type FrameLocator } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { call, seed, seen, settle, showCard } from './flow.ts';

/** Opens the whole brief full screen, from the card in the chat. */
async function open(card: FrameLocator) {
  await card.getByRole('button', { name: 'Open', exact: true }).click();
  await expect(card.getByRole('button', { name: 'Close' })).toBeVisible();
}

/** Once approved, the card lists the steps and leads to the next one. */
async function approved(card: FrameLocator) {
  const steps = card.getByRole('list', { name: 'Steps' });
  await expect(steps).toBeVisible();
  await expect(steps.getByText('Brief approved')).toBeVisible();
}

test('a creator reads a brief, sees where to ask for a change, approves it and the card shows what comes next', async ({
  page,
  request,
}) => {
  const brand = await seed(request, 'brief');
  const id = brand.seeded.drafted;
  const card = await test.step('Claude shows the brief', async () => {
    const card = await showCard(page, brand, 'piece_show', {
      args: { id },
      say: 'Show me the brief for the calm one.',
    });
    await expect(card.getByRole('heading', { name: 'Clay under the nails' })).toBeVisible();
    await settle(page);
    return card;
  });

  await test.step('More changes are asked of Claude in the chat, and Open shows the whole brief', async () => {
    await expect(card.getByText('Open it to read each beat before you approve.')).toBeVisible();
    await expect(
      card.getByText('Still revising? Tell me what to change in the chat'),
    ).toBeVisible();
    await open(card);
    await expect(card.getByRole('region', { name: 'Storyboard' })).toBeVisible();
    await expect(card.getByRole('button', { name: 'Change' })).toBeVisible();
    expect((await seen(page)).messages, 'no message to Claude from the card').toEqual([]);
    expect((await seen(page)).modes, 'Open asked for full screen').toEqual(['fullscreen']);
    await card.getByRole('button', { name: 'Close' }).click();
    await settle(page);
  });

  await test.step('Approve the brief, and the card turns to the next step', async () => {
    await showCard(page, brand, 'piece_show', { args: { id }, say: 'Looks right now.' });
    await card.getByRole('button', { name: 'Approve', exact: true }).click();
    await approved(card);
    const shown = await call<{ piece: { status: string } }>(request, brand, 'piece_show', { id });
    expect(shown.piece.status).toBe('approved');
    const { messages, calls } = await seen(page);
    expect(messages, 'no message to Claude, which some hosts refuse').toEqual([]);
    expect(calls, 'the tap went to CMOKit itself, not through the host').toEqual([]);
    await settle(page);
  });
});

test("a creator watches a beat's clip right beside its words on the storyboard", async ({
  page,
  request,
}) => {
  const brand = await seed(request, 'brief-clips', { render: true });
  const clips = await test.step('Claude shows the brief, each beat with its clip', async () => {
    const card = await showCard(page, brand, 'piece_show', {
      args: { id: brand.seeded.approved },
      say: 'Show me the brief with its clips.',
    });
    await open(card);
    const clips = card.getByRole('region', { name: 'Storyboard' });
    await expect(clips.locator('video')).toHaveCount(2);
    // The clips sit above Details, which stays folded.
    await expect(card.getByRole('group', { name: 'Details' })).not.toHaveAttribute('open', '');
    await settle(page);
    return clips;
  });

  await test.step('Tap a clip and watch it right there', async () => {
    await clips.getByRole('button', { name: 'Play Beat 1' }).click();
    const video = clips.locator('video[aria-label="Beat 1"]');
    await expect
      .poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime), { timeout: 10_000 })
      .toBeGreaterThan(0.3);
    await settle(page);
  });
});

test('a creator approves only what changed since they last approved the brief, all at once', async ({
  page,
  request,
}) => {
  const brand = await seed(request, 'brief-changes');
  const id = brand.seeded.drafted;
  const card = await test.step('Approve the brief', async () => {
    const card = await showCard(page, brand, 'piece_show', {
      args: { id },
      say: 'Show me the brief for the calm one.',
    });
    await card.getByRole('button', { name: 'Approve', exact: true }).click();
    await approved(card);
    await settle(page);
    return card;
  });

  await test.step('Claude changes a beat, and the caption line that repeats it', async () => {
    await call(request, brand, 'piece_save', {
      id,
      signal: 'edited',
      brief: {
        title: 'Clay under the nails',
        emotion: 'calm',
        seconds: 15,
        beats: [
          { beat: 1, text: 'Ten minutes in', need: 'the wheel starting' },
          {
            beat: 2,
            text: 'Nobody checked their phone with hands busy in clay',
            need: 'a table of four, laughing',
          },
        ],
      },
      handoff: {
        hooks: [{ text: 'Ten minutes in, nobody checked their phone' }],
        caption: 'Thursday wheel night. Phones in the basket, hands busy in clay. Link in bio.',
      },
    });
    await showCard(page, brand, 'piece_show', { args: { id }, say: 'What changed?' });
    await expect(card.getByText('1 to approve')).toBeVisible();
    await expect(card.getByText('Beat 2 changed: what is on screen.')).toBeVisible();
    await settle(page);
  });

  await test.step('Open it, and only the changed beat is open, with the caption it carries', async () => {
    await open(card);
    await expect(card.getByText('1 change.')).toBeVisible();
    await expect(
      card.getByRole('button', { name: /^Beat 1 · .*approved, unchanged/ }),
    ).toBeVisible();
    await expect(card.getByRole('region', { name: 'Storyboard' }).locator('ins')).toHaveText(
      'with hands busy in clay',
    );
    await expect(
      card.getByRole('region', { name: 'Caption' }).getByText('Part of change 1'),
    ).toBeVisible();
    await settle(page);
  });

  await test.step('Approve the change, and the card closes to the next step', async () => {
    await card.getByRole('button', { name: 'Approve 1 change' }).click();
    await approved(card);
    const shown = await call<{ piece: { status: string } }>(request, brand, 'piece_show', { id });
    expect(shown.piece.status).toBe('approved');
    await settle(page);
  });
});

test('a creator picks how the Reel is cut on the card, and approves the change', async ({
  page,
  request,
}) => {
  const brand = await seed(request, 'brief-cut', { render: true });
  const id = brand.seeded.drafted;
  const cut = (card: FrameLocator) => card.getByRole('region', { name: 'How this Reel is cut' });
  const card = await test.step('The brief shows its cut, tight, and is approved', async () => {
    const card = await showCard(page, brand, 'piece_show', {
      args: { id },
      say: 'Show me the brief for the calm one.',
    });
    await open(card);
    // Beats of 7 and 8 seconds, each split into shots of at most 2.5 seconds: 3 and 4.
    await expect(cut(card).getByText('Tight', { exact: true })).toBeVisible();
    await expect(cut(card).getByText('2 beats, 7 shots, 15 seconds')).toBeVisible();
    await card.getByRole('button', { name: 'Approve', exact: true }).click();
    await approved(card);
    await settle(page);
    return card;
  });

  await test.step('Change, and pick Natural', async () => {
    await showCard(page, brand, 'piece_show', { args: { id }, say: 'Show me the brief again.' });
    await open(card);
    await card.getByRole('button', { name: 'Change' }).click();
    await expect(card.getByRole('radio', { name: /^Tight/ })).toBeChecked();
    await card.getByRole('radio', { name: /^Natural/ }).check();
    await settle(page);
  });

  await test.step('Save, says it sends the brief back for approval, and the cut waits as a change', async () => {
    await card.getByRole('button', { name: 'Save' }).click();
    await expect(card.getByText('This sends the brief back for approval.')).toBeVisible();
    await card.getByRole('button', { name: 'Save the change' }).click();
    await expect(card.getByText('1 change.')).toBeVisible();
    await expect(cut(card).getByText('2 beats, 2 shots, longer by your pauses')).toBeVisible();
    await settle(page);
  });

  await test.step('Approve the change', async () => {
    await card.getByRole('button', { name: 'Approve 1 change' }).click();
    await approved(card);
    const shown = await call<{ piece: { status: string }; brief: { cut?: string } }>(
      request,
      brand,
      'piece_show',
      { id },
    );
    expect(shown.piece.status).toBe('approved');
    expect(shown.brief.cut).toBe('natural');
    await settle(page);
  });
});

test("a creator edits the brief's words on the card, and approves the change", async ({
  page,
  request,
}) => {
  const brand = await seed(request, 'brief-edit');
  const id = brand.seeded.drafted;
  const card = await test.step('Approve the brief', async () => {
    const card = await showCard(page, brand, 'piece_show', {
      args: { id },
      say: 'Show me the brief for the calm one.',
    });
    await card.getByRole('button', { name: 'Approve', exact: true }).click();
    await approved(card);
    await settle(page);
    return card;
  });

  await test.step("Change, and the brief's words open for editing", async () => {
    await showCard(page, brand, 'piece_show', { args: { id }, say: 'Show me the brief again.' });
    await open(card);
    await card.getByRole('button', { name: 'Change' }).click();
    await expect(card.getByText('Editing')).toBeVisible();
    await expect(card.getByRole('button', { name: 'Save' })).toBeDisabled();
    await card.getByLabel(/^Beat 2/).fill('Nobody checked their phone all night');
    await settle(page);
  });

  await test.step('Save, and the edit waits as a change to approve', async () => {
    await card.getByRole('button', { name: 'Save' }).click();
    await expect(
      card.getByText('Only beat 2 waits for your Approve. Beat 1 stays approved.', {
        exact: false,
      }),
    ).toBeVisible();
    await card.getByRole('button', { name: 'Save the change' }).click();
    await expect(card.getByText('1 change.')).toBeVisible();
    await expect(card.getByRole('region', { name: 'Storyboard' }).locator('ins')).toHaveText(
      'all night',
    );
    expect((await seen(page)).messages, 'no message to Claude from the card').toEqual([]);
    await settle(page);
  });

  await test.step('Approve the change', async () => {
    await card.getByRole('button', { name: 'Approve 1 change' }).click();
    await approved(card);
    const shown = await call<{ piece: { status: string }; beats: { text: string }[] }>(
      request,
      brand,
      'piece_show',
      { id },
    );
    expect(shown.piece.status).toBe('approved');
    expect(shown.beats[1]!.text).toBe('Nobody checked their phone all night');
    await settle(page);
  });
});

test('a tap on Approve that saves nothing says why beside the button', async ({
  page,
  request,
}) => {
  const brand = await seed(request, 'brief');
  const id = brand.seeded.drafted;
  const card =
    await test.step('Claude shows the brief, then saves a new one the card has not shown', async () => {
      const card = await showCard(page, brand, 'piece_show', {
        args: { id },
        say: 'Show me the brief for the calm one.',
      });
      await expect(card.getByRole('heading', { name: 'Clay under the nails' })).toBeVisible();
      await call(request, brand, 'piece_save', {
        id,
        signal: 'edited',
        brief: {
          title: 'Clay under the nails',
          emotion: 'calm',
          seconds: 15,
          beats: [
            { beat: 1, text: 'Ten minutes in', need: 'the wheel starting' },
            { beat: 2, text: 'Nobody checked their phone', need: 'a table of four, laughing' },
          ],
        },
      });
      await settle(page);
      return card;
    });

  await test.step('Approve on the old card: the reason shows right above the button', async () => {
    const approve = card.getByRole('button', { name: 'Approve', exact: true });
    await approve.click();
    const why = card.getByText('The brief changed after this card showed it.', { exact: false });
    await expect(why).toBeVisible();
    const [said, button] = [await why.boundingBox(), await approve.boundingBox()];
    expect(said && button && button.y - said.y).toBeGreaterThan(0);
    expect(said && button && button.y - said.y).toBeLessThan(200);
    expect((await seen(page)).messages, 'no message to Claude, which some hosts refuse').toEqual(
      [],
    );
    const shown = await call<{ piece: { status: string } }>(request, brand, 'piece_show', { id });
    expect(shown.piece.status).toBe('drafted');
    await settle(page);
  });
});

test('a tap on Approve saves even when the host answers the card without asking CMOKit', async ({
  page,
  request,
}) => {
  const brand = await seed(request, 'brief-unmade');
  const id = brand.seeded.drafted;
  const card =
    await test.step('Claude shows the brief, in a host that answers card calls itself', async () => {
      const card = await showCard(page, brand, 'piece_show', {
        args: { id },
        say: 'Show me the brief for the calm one.',
        unmade: true,
      });
      await expect(card.getByRole('button', { name: 'Approve', exact: true })).toBeVisible();
      await settle(page);
      return card;
    });

  await test.step('Approve: the tap goes to CMOKit itself, and the brief is approved', async () => {
    await card.getByRole('button', { name: 'Approve', exact: true }).click();
    await approved(card);
    expect((await seen(page)).calls, 'the tap went to CMOKit itself, not through the host').toEqual(
      [],
    );
    const shown = await call<{ piece: { status: string } }>(request, brand, 'piece_show', { id });
    expect(shown.piece.status).toBe('approved');
    await settle(page);
  });
});

test('approved with a clip still to upload, the card says which beat needs one and opens it', async ({
  page,
  request,
}) => {
  const brand = await seed(request, 'brief', { render: true });
  const id = brand.seeded.drafted;
  const card =
    await test.step('Beat 1 is to be filmed and beat 2 is a text card, so only beat 1 waits', async () => {
      await call(request, brand, 'piece_save', {
        id,
        signal: 'media',
        beats: [
          {
            beat: 1,
            options: [
              {
                media: 'film the wheel starting',
                source: 'film',
                state: 'picked',
                why: 'Real hands',
              },
            ],
          },
          {
            beat: 2,
            options: [
              {
                media: 'Text card: Phones in the basket',
                source: 'card',
                state: 'picked',
                why: 'Says it plainly',
              },
            ],
          },
        ],
      });
      const shown = await showCard(page, brand, 'piece_show', {
        args: { id },
        say: 'Show me the brief for the calm one.',
      });
      await expect(shown.getByRole('heading', { name: 'Clay under the nails' })).toBeVisible();
      await settle(page);
      return shown;
    });

  await test.step('Approve, and the card leads to the missing clip, not the voiceover', async () => {
    await card.getByRole('button', { name: 'Approve', exact: true }).click();
    await approved(card);
    const steps = card.getByRole('list', { name: 'Steps' });
    await expect(steps.getByText('Upload your clips · 1 of 2 ready')).toBeVisible();
    await expect(
      card.getByText('Next: upload the clip for beat 1. Beat 2 is ready.'),
    ).toBeVisible();
    await expect(card.getByRole('button', { name: 'Record the voiceover' })).toHaveCount(0);
    await settle(page);
    await card.getByRole('button', { name: 'Upload your clips' }).click();
    await expect.poll(async () => (await seen(page)).opened).toHaveLength(1);
    const [opened] = (await seen(page)).opened;
    expect(new URL(opened ?? '').searchParams.get('beat'), 'it opens beat 1, the missing one').toBe(
      '1',
    );
    await settle(page);
  });
});
