import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  describe,
  offerChanges,
  proposedOf,
  sectionChanges,
  targetingChanges,
} from '../apps/brand/view.ts';
import { readyCustomer } from './fixtures.ts';

test('the brand card shows what a change takes out and puts in, section by section, and its offers and targeting', async () => {
  const { customer } = await readyCustomer();
  const proposed = proposedOf(
    await customer.brandChange('ada', {
      base_version: 1,
      reason: 'Shorter voice, a new offer',
      sections: { voice: 'Warm, plain, very short.\n\n- **No** hype', values: 'Kind' },
      offers: [{ id: 'coffee', name: 'Coffee', pattern: 'product' }],
      targeting: { primary: { countries: ['US'], age_min: 25 } },
    }),
  )!;
  assert.ok(proposed);
  assert.equal(proposedOf({ proposal: {} }), undefined);
  const sections = sectionChanges(proposed);
  assert.deepEqual(
    sections.map((s) => s.label),
    ['Values', 'Voice'],
    "only what changes, in the context's order",
  );
  const voice = sections[1]!.parts;
  assert.ok(
    voice.some((p) => p.change === 'added' && p.text.includes('very')),
    'the word put in is marked',
  );
  assert.ok(!voice.some((p) => p.change === 'removed'), 'nothing was taken out');
  assert.equal(
    voice
      .filter((p) => p.change !== 'removed')
      .map((p) => p.text)
      .join(''),
    'Warm, plain, very short.\n\n- **No** hype',
    'the new text is what is kept and put in',
  );
  assert.equal(
    voice
      .filter((p) => p.change !== 'added')
      .map((p) => p.text)
      .join(''),
    'Warm, plain, short.\n\n- **No** hype',
    'the old text is what is kept and taken out',
  );
  assert.deepEqual(sections[0]!.parts, [{ text: 'Kind', change: 'added' }]);
  assert.deepEqual(offerChanges(proposed), [
    { id: 'supper', name: 'Supper', change: 'removed' },
    { id: 'coffee', name: 'Coffee', change: 'added' },
  ]);
  assert.deepEqual(targetingChanges(proposed), [
    { label: 'Primary audience', before: 'None', after: 'in US, ages 25 to 65+' },
  ]);
  assert.equal(
    describe({
      place: { address: '1 Main St, Hudson, NY, US', country: 'US', radius_km: 30 },
      age_min: 18,
      age_max: 45,
      languages: ['English (US)'],
    }),
    'within 30 km of 1 Main St, Hudson, NY, US, ages 18 to 45, English (US)',
  );

  const saved = proposedOf(await customer.brandApprove('ada', proposed.proposal.id))!;
  assert.equal(saved.proposal.saved, 2);
  assert.deepEqual(
    sectionChanges(saved).map((s) => s.label),
    ['Values', 'Voice'],
    'a saved change still shows what it changed',
  );
});

test('a proposed change reads as it stands now by its id, so the brand card seen again shows it saved', async () => {
  const { customer } = await readyCustomer();
  const proposed = proposedOf(
    await customer.brandChange('ada', {
      base_version: 1,
      reason: 'Kinder values',
      sections: { values: 'Kind' },
    }),
  )!;
  assert.deepEqual(
    await customer.brandProposalShow(proposed.proposal.id),
    proposed,
    'waiting, as proposed',
  );
  const saved = await customer.brandApprove('ada', proposed.proposal.id);
  assert.deepEqual(
    await customer.brandProposalShow(proposed.proposal.id),
    saved,
    'saved, as approval left it',
  );
  await assert.rejects(customer.brandProposalShow('c99'), /There is no proposed change c99/);
});
