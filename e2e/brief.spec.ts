// The brief card (ADR-0049): a drafted piece's brief as a storyboard, Change, which sends Claude the
// person's words, and Approve, which only the person's tap records; then Make it, which asks for the make
// card. Each beat's clip CMOKit keeps plays beside its words (ADR-0061).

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

test('a creator watches a beat\'s clip right beside its words on the storyboard', async ({ page, request }) => {
  const brand = await seed(request, 'brief-clips', { render: true });
  const clips = await test.step('Claude shows the brief, each beat with its clip', async () => {
    const card = await showCard(page, brand, 'piece_show', { args: { id: brand.seeded.approved }, say: 'Show me the brief with its clips.' });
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
    await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime), { timeout: 10_000 }).toBeGreaterThan(0.3);
    await settle(page);
  });
});

test('a creator approves only what changed since they last approved the brief, all at once', async ({ page, request }) => {
  const brand = await seed(request, 'brief-changes');
  const id = brand.seeded.drafted;
  const card = await test.step('Approve the brief', async () => {
    const card = await showCard(page, brand, 'piece_show', { args: { id }, say: 'Show me the brief for the calm one.' });
    await card.getByRole('button', { name: 'Approve', exact: true }).click();
    await expect(card.getByRole('button', { name: 'Make it' })).toBeVisible();
    await settle(page);
    return card;
  });

  await test.step('Claude changes a beat, and the caption line that repeats it', async () => {
    await call(request, brand, 'piece_save', {
      id, signal: 'edited',
      brief: {
        title: 'Clay under the nails', emotion: 'calm', seconds: 15,
        beats: [{ beat: 1, text: 'Ten minutes in', need: 'the wheel starting' }, { beat: 2, text: 'Nobody checked their phone with hands busy in clay', need: 'a table of four, laughing' }],
      },
      handoff: { hooks: [{ text: 'Ten minutes in, nobody checked their phone' }], caption: 'Thursday wheel night. Phones in the basket, hands busy in clay. Link in bio.' },
    });
    await showCard(page, brand, 'piece_show', { args: { id }, say: 'What changed?' });
    const changes = card.getByRole('region', { name: 'Changes' });
    await expect(changes.getByRole('heading', { name: '1 change since you approved' })).toBeVisible();
    await expect(card.getByRole('region', { name: 'Storyboard' }).locator('ins')).toHaveText('with hands busy in clay');
    await expect(card.getByRole('region', { name: 'Caption' }).getByText('Part of change 1')).toBeVisible();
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
    await expect(card.getByRole('button', { name: 'Make it' })).toBeVisible();
    const shown = await call<{ piece: { status: string } }>(request, brand, 'piece_show', { id });
    expect(shown.piece.status).toBe('approved');
    await settle(page);
  });
});

test('a tap on Approve that saves nothing says why beside the button, and tells Claude', async ({ page, request }) => {
  const brand = await seed(request, 'brief');
  const id = brand.seeded.drafted;
  const card = await test.step('Claude shows the brief, then saves a new one the card has not shown', async () => {
    const card = await showCard(page, brand, 'piece_show', { args: { id }, say: 'Show me the brief for the calm one.' });
    await expect(card.getByRole('heading', { name: 'Clay under the nails' })).toBeVisible();
    await call(request, brand, 'piece_save', {
      id, signal: 'edited',
      brief: {
        title: 'Clay under the nails', emotion: 'calm', seconds: 15,
        beats: [{ beat: 1, text: 'Ten minutes in', need: 'the wheel starting' }, { beat: 2, text: 'Nobody checked their phone', need: 'a table of four, laughing' }],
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
    await expect(page.locator('.user').last()).toContainText('I tapped Approve on "Clay under the nails", and it did not save. The card says: The brief changed');
    const shown = await call<{ piece: { status: string } }>(request, brand, 'piece_show', { id });
    expect(shown.piece.status).toBe('drafted');
    await settle(page);
  });
});

test('a tap on Approve saves even when the host answers the card without asking CMOKit', async ({ page, request }) => {
  const brand = await seed(request, 'brief-unmade');
  const id = brand.seeded.drafted;
  const card = await test.step('Claude shows the brief, in a host that answers card calls itself', async () => {
    const card = await showCard(page, brand, 'piece_show', { args: { id }, say: 'Show me the brief for the calm one.', unmade: true });
    await expect(card.getByRole('button', { name: 'Approve', exact: true })).toBeVisible();
    await settle(page);
    return card;
  });

  await test.step('Approve: the tap goes to CMOKit itself, and the brief is approved', async () => {
    await card.getByRole('button', { name: 'Approve', exact: true }).click();
    await expect(card.getByRole('button', { name: 'Make it' })).toBeVisible();
    expect((await seen(page)).calls, 'the tap went to CMOKit itself, not through the host').toEqual([]);
    const shown = await call<{ piece: { status: string } }>(request, brand, 'piece_show', { id });
    expect(shown.piece.status).toBe('approved');
    await settle(page);
  });
});
