// The brand card's view of a proposed brand context change (ADR-0023, CNT-34), kept apart from the card
// so a test reads it: what changes in each section, word by word, and in the offers and the targeting.
import { diffWordsWithSpace } from 'diff';
import type { BrandContext, BrandProposed, Targeting } from '../../src/customer.ts';

export type { BrandProposed } from '../../src/customer.ts';

/** What brand_change and brand_approve answer, or undefined for anything else. */
export const proposedOf = (data: unknown): BrandProposed | undefined => {
  const value = data as Partial<BrandProposed> | undefined;
  return value?.proposal?.id && value.before && value.after ? value as BrandProposed : undefined;
};

const SECTIONS: Record<string, string> = {
  positioning: 'Positioning', audiences: 'Audiences', values: 'Values', voice: 'Voice', examples: 'Examples', ai_tells: 'AI tells',
};

/** A run of a section's text: kept as it was, taken out, or put in. */
export interface Part { text: string; change: 'same' | 'removed' | 'added' }

/** Each section the change touches, in the brand context's order, with its text word by word. */
export function sectionChanges(proposed: BrandProposed): { section: string; label: string; parts: Part[] }[] {
  const { before, after } = proposed;
  return Object.keys(SECTIONS)
    .filter((s) => (before.sections[s as keyof BrandContext['sections']] ?? '') !== (after.sections[s as keyof BrandContext['sections']] ?? ''))
    .map((s) => {
      const was = before.sections[s as keyof BrandContext['sections']] ?? '';
      const now = after.sections[s as keyof BrandContext['sections']] ?? '';
      const parts = diffWordsWithSpace(was, now).map((c): Part => ({ text: c.value, change: c.added ? 'added' : c.removed ? 'removed' : 'same' }));
      return { section: s, label: SECTIONS[s]!, parts };
    });
}

/** Each offer added, removed or changed, by name. */
export interface OfferChange { id: string; name: string; change: 'added' | 'removed' | 'changed' }

export function offerChanges(proposed: BrandProposed): OfferChange[] {
  const { before, after } = proposed;
  const ids = [...new Set([...before.offers.map((o) => o.id), ...after.offers.map((o) => o.id)])];
  return ids.flatMap((id): OfferChange[] => {
    const was = before.offers.find((o) => o.id === id);
    const now = after.offers.find((o) => o.id === id);
    if (!was) return [{ id, name: now!.name, change: 'added' }];
    if (!now) return [{ id, name: was.name, change: 'removed' }];
    return JSON.stringify(was) === JSON.stringify(now) ? [] : [{ id, name: now.name, change: 'changed' }];
  });
}

const AUDIENCES: Record<string, string> = { primary: 'Primary audience', secondary: 'Secondary audience' };

/** An audience's targeting in a line. */
export function describe(aim: Targeting | undefined): string {
  if (!aim) return 'None';
  const where = aim.place ? `within ${aim.place.radius_km} km of ${aim.place.address}` : aim.countries?.length ? `in ${aim.countries.join(', ')}` : 'anywhere';
  const ages = `ages ${aim.age_min ?? 18} to ${aim.age_max === undefined || aim.age_max === 65 ? '65+' : aim.age_max}`;
  return [where, ages, aim.languages?.length ? aim.languages.join(', ') : null].filter(Boolean).join(', ');
}

/** Each audience whose targeting changes, before and after. */
export function targetingChanges(proposed: BrandProposed): { label: string; before: string; after: string }[] {
  const was = proposed.before.targeting ?? {};
  const now = proposed.after.targeting ?? {};
  return Object.keys(AUDIENCES)
    .filter((a) => JSON.stringify(was[a as keyof typeof was]) !== JSON.stringify(now[a as keyof typeof now]))
    .map((a) => ({ label: AUDIENCES[a]!, before: describe(was[a as keyof typeof was]), after: describe(now[a as keyof typeof now]) }));
}

/** The message Change sends Claude, in the person's words. */
export const changeMessage = (text: string): string => `Change the proposed brand context change: ${text.trim()}`;
