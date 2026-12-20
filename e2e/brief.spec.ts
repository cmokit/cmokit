// The brief card (ADR-0049): a drafted piece's brief as a storyboard, Change to edit its words or how a
// Reel is cut (ADR-0060) on the card, a line that says to ask Claude in the chat for a bigger change, and Approve, which only the
// person's tap records, and which turns the card into the make card in place, so the person sees the
// video being made and what comes next (ADR-0060). Each beat's clip CMOKit keeps plays beside its words
// (ADR-0061).

import { type FrameLocator } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { call, seed, seen, settle, showCard } from './flow.ts';

test('a creator reads a brief, sees where to ask for a change, approves it and the card goes on to making it', async ({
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

  await test.step('Words are changed on the card, and a bigger change is asked of Claude in the chat', async () => {
    await expect(card.getByRole('button', { name: 'Change' })).toBeVisible();
    await expect(
      card.getByText('Ask Claude in the chat to rework the brief for "Clay under the nails".'),
    ).toBeVisible();
    expect((await seen(page)).messages, 'no message to Claude from the card').toEqual([]);
    await settle(page);
  });

  await test.step('Approve the brief, and the make card opens in place', async () => {
    await showCard(page, brand, 'piece_show', { args: { id }, say: 'Looks right now.' });
    await card.getByRole('button', { name: 'Approve' }).click();
    await expect(card.getByRole('list', { name: 'Steps' })).toBeVisible();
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
    await expect(card.getByRole('list', { name: 'Steps' })).toBeVisible();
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
    const changes = card.getByRole('region', { name: 'Changes' });
    await expect(
      changes.getByRole('heading', { name: '1 change since you approved' }),
    ).toBeVisible();
    await expect(card.getByRole('region', { name: 'Storyboard' }).locator('ins')).toHaveText(
      'with hands busy in clay',
    );
    await expect(
      card.getByRole('region', { name: 'Caption' }).getByText('Part of change 1'),
    ).toBeVisible();
    await settle(page);
  });

  await test.step('Flip through it in context', async () => {
    await card.getByRole('button', { name: 'Flip through' }).click();
    await expect(card.getByRole('heading', { name: 'Comes with it, one approval' })).toBeVisible();
    await settle(page);
    await card.getByRole('button', { name: 'Storyboard' }).click();
  });

  await test.step('Approve all', async () => {
    await card.getByRole('button', { name: 'Approve all' }).click();
    await expect(card.getByRole('list', { name: 'Steps' })).toBeVisible();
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
    // Beats of 7 and 8 seconds, each split into shots of at most 2.5 seconds: 3 and 4.
    await expect(cut(card).getByText('Tight', { exact: true })).toBeVisible();
    await expect(cut(card).getByText('2 beats, 7 shots, 15 seconds')).toBeVisible();
    await card.getByRole('button', { name: 'Approve', exact: true }).click();
    await expect(card.getByRole('list', { name: 'Steps' })).toBeVisible();
    await settle(page);
    return card;
  });

  await test.step('Change, and pick Natural', async () => {
    await showCard(page, brand, 'piece_show', { args: { id }, say: 'Show me the brief again.' });
    await card.getByRole('button', { name: 'Change' }).click();
    await expect(card.getByRole('radio', { name: /^Tight/ })).toBeChecked();
    await card.getByRole('radio', { name: /^Natural/ }).check();
    await settle(page);
  });

  await test.step('Save, and the cut waits as a change to approve', async () => {
    await card.getByRole('button', { name: 'Save' }).click();
    await expect(
      card
        .getByRole('region', { name: 'Changes' })
        .getByRole('heading', { name: '1 change since you approved' }),
    ).toBeVisible();
    await expect(cut(card).getByText('2 beats, 2 shots, longer by your pauses')).toBeVisible();
    await settle(page);
  });

  await test.step('Approve all', async () => {
    await card.getByRole('button', { name: 'Approve all' }).click();
    await expect(card.getByRole('list', { name: 'Steps' })).toBeVisible();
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
    await expect(card.getByRole('list', { name: 'Steps' })).toBeVisible();
    await settle(page);
    return card;
  });

  await test.step("Change, and the brief's words open for editing", async () => {
    await showCard(page, brand, 'piece_show', { args: { id }, say: 'Show me the brief again.' });
    await card.getByRole('button', { name: 'Change' }).click();
    await expect(card.getByText('Editing')).toBeVisible();
    await expect(card.getByRole('button', { name: 'Save' })).toBeDisabled();
    await card.getByLabel(/^Beat 2/).fill('Nobody checked their phone all night');
    await settle(page);
  });

  await test.step('Save, and the edit waits as a change to approve', async () => {
    await card.getByRole('button', { name: 'Save' }).click();
    await expect(
      card
        .getByRole('region', { name: 'Changes' })
        .getByRole('heading', { name: '1 change since you approved' }),
    ).toBeVisible();
    await expect(card.getByRole('region', { name: 'Storyboard' }).locator('ins')).toHaveText(
      'all night',
    );
    expect((await seen(page)).messages, 'no message to Claude from the card').toEqual([]);
    await settle(page);
  });

  await test.step('Approve all', async () => {
    await card.getByRole('button', { name: 'Approve all' }).click();
    await expect(card.getByRole('list', { name: 'Steps' })).toBeVisible();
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
    await expect(card.getByRole('list', { name: 'Steps' })).toBeVisible();
    expect((await seen(page)).calls, 'the tap went to CMOKit itself, not through the host').toEqual(
      [],
    );
    const shown = await call<{ piece: { status: string } }>(request, brand, 'piece_show', { id });
    expect(shown.piece.status).toBe('approved');
    await settle(page);
  });
});
