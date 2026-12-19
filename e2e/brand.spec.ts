// The brand card (ADR-0049): a proposed change to the brand context, before and after, which only the
// person's Approve saves as a new version.

import { expect, test } from '@playwright/test';
import { call, seed, seen, settle, showCard } from './flow.ts';

const VOICE =
  'Warm, plain and a little wry. Short sentences.\n\n- **No** craft jargon\n- Show hands and clay, not the room\n- Invite a friend in every hook';

test('a creator approves a change to the brand context', async ({ page, request }) => {
  const brand = await seed(request, 'brand');
  const card = await test.step('Claude proposes a change to the voice', async () => {
    const card = await showCard(page, brand, 'brand_change', {
      say: 'Most people sign up in pairs. Can the voice always invite a friend?',
      args: {
        base_version: brand.seeded.version,
        reason: 'Most sign-ups come in pairs, so every hook invites a friend',
        sections: { voice: VOICE },
      },
    });
    await expect(card.getByRole('heading', { name: 'Brand context change' })).toBeVisible();
    await expect(card.getByText('Invite a friend in every hook')).toBeVisible();
    await settle(page);
    return card;
  });

  await test.step('Approve it, and it is saved as a new version', async () => {
    await card.getByRole('button', { name: 'Approve' }).click();
    await expect(
      card.getByText(`Saved as version ${brand.seeded.version + 1}.`, { exact: false }),
    ).toBeVisible();
    expect((await seen(page)).calls, 'the tap went to CMOKit itself, not through the host').toEqual(
      [],
    );
    const read = await call<{ version: number; context: { sections: { voice: string } } }>(
      request,
      brand,
      'brand_read',
    );
    expect(read.version).toBe(brand.seeded.version + 1);
    expect(read.context.sections.voice).toBe(VOICE);
    await settle(page);
  });
});
