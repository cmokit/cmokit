// How each moment in the catalog is played (ADR-0058): the card shown alone, then one `test.step` begun by clip(),
// which is the clip, paced for a person to read on a phone. A tap like Approve changes only the brand
// on the runner. With no copy, each moment plays against the demo brand, as the pull request gate.

import { expect, test, type APIRequestContext, type FrameLocator, type Locator, type Page } from '@playwright/test';
import type { BrandCopy, BrandProposal, Example, Piece } from '../../packages/content/src/index.ts';
import { settle, showCard, type Brand } from '../flow.ts';
import { POSTED_LINK } from '../names.ts';
import type { MomentName } from './catalog.ts';
import { answer, ask, DEMO_CHAT, question, type Chat } from './chat.ts';
import { DEMO_EXAMPLE, ringed } from './example.ts';
import { fresh } from './frames.ts';

export interface Played {
  page: Page;
  request: APIRequestContext;
  brand: Brand;
  /** The piece the moment shows, when it shows one. */
  id: string;
  /** The copy the brand was loaded from; none for the demo. */
  copy: BrandCopy | undefined;
  /** The conversation a chat moment replays: the beat's own, or the demo's. */
  chat?: Chat;
  /** The week the plan moment shows; the coming week's otherwise. */
  week?: string;
  /** The made-up records the boosts moment shows: the beat's own example, or the demo's. */
  example?: Example;
  /** How long the beat runs; the clip holds its last screen until then. */
  seconds?: number;
}

/** The demo's piece for each moment that shows one. */
export const DEMO: Partial<Record<MomentName, 'drafted' | 'approved' | 'posted'>> = { brief: 'drafted', make: 'approved', boost: 'posted' };

/**
 * The beat's clip: one step, begun once every frame on the page has its fonts and has drawn, and the
 * camera holds a screenshot of that, so no clip opens on a blank or half-drawn screen.
 */
async function clip(page: Page, title: string, run: () => Promise<void>): Promise<void> {
  for (const frame of page.frames()) {
    await frame.evaluate(() => document.fonts.ready.then(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())))))
      .catch(() => undefined);
  }
  await fresh(page);
  await test.step(title, run);
}

/** Scrolls the page smoothly until the target is in the middle of the screen, as a thumb would. */
async function glide(page: Page, target: Locator): Promise<void> {
  const box = await target.boundingBox();
  if (!box) return;
  const by = box.y + box.height / 2 - page.viewportSize()!.height / 2;
  if (Math.abs(by) < 8) return;
  await page.evaluate((top) => window.scrollBy({ top, behavior: 'smooth' }), by);
  await page.waitForTimeout(900);
}

/** Scrolls evenly to `target` over `ms`, slow enough to read along, with no jump at either end. */
async function pan(page: Page, target: Locator, ms: number): Promise<void> {
  const box = await target.boundingBox();
  if (!box) return;
  const by = box.y + box.height / 2 - page.viewportSize()!.height / 2;
  if (Math.abs(by) < 8) return;
  await page.evaluate(([by, ms]) => new Promise<void>((done) => {
    const top = window.scrollY;
    const start = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / ms);
      window.scrollTo(0, top + by * (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2));
      if (t < 1) requestAnimationFrame(step);
      else done();
    };
    requestAnimationFrame(step);
  }), [by, ms] as const);
}

/** Waits until every clip on the card shows its first frame, so a recording opens on the whole card. */
async function framed(card: FrameLocator): Promise<void> {
  for (const video of await card.locator('video').all()) {
    await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.readyState >= 2 || v.error !== null), { timeout: 20_000 }).toBe(true);
  }
}

/** Waits out what is left of `seconds` since `from`, so a clip lasts as long as its beat. */
async function hold(page: Page, from: number, seconds: number | undefined, share = 1): Promise<void> {
  const left = (seconds ?? 0) * 1000 - (Date.now() - from);
  if (left > 0) await page.waitForTimeout(Math.round(left * share));
}

/**
 * Marks the screen as an example: a tag that stays at its top, over the card, so no one takes the
 * made-up numbers for a brand's own, and a ring around the record the beat is about, if it has one.
 */
async function markExample(page: Page, ring: Locator | null): Promise<void> {
  await page.evaluate(() => {
    const tag = document.createElement('div');
    tag.textContent = 'Example';
    tag.setAttribute('aria-hidden', 'true');
    Object.assign(tag.style, {
      position: 'fixed', top: '10px', right: '10px', zIndex: '10', padding: '3px 10px', borderRadius: '999px',
      background: '#18181b', color: '#fff', font: '600 12px/1.4 system-ui, sans-serif', letterSpacing: '0.02em', opacity: '0.88',
    });
    document.body.append(tag);
  });
  await ring?.evaluate((el: HTMLElement) => Object.assign(el.style, { outline: '3px solid #e8590c', outlineOffset: '2px' }));
}

/** The card's frame, once its heading shows. */
async function shown(page: Page, brand: Brand, tool: string, heading: string | RegExp, args: object = {}): Promise<FrameLocator> {
  const card = await showCard(page, brand, tool, { args, bare: true });
  await expect(card.getByRole('heading', { name: heading }).first()).toBeVisible();
  return card;
}

/** The brand change waiting on the copied brand's Approve, proposed again as it was; the demo's own otherwise. */
function waitingChange(copy: BrandCopy | undefined, version: number): object {
  if (!copy) {
    return {
      base_version: version, reason: 'Most sign-ups come in pairs, so every hook invites a friend',
      sections: { voice: 'Warm, plain and a little wry. Short sentences.\n\n- **No** craft jargon\n- Show hands and clay, not the room\n- Invite a friend in every hook' },
    };
  }
  const waiting = (copy.tables.brand_proposals ?? [])
    .map((row) => JSON.parse(row.record as string) as BrandProposal)
    .filter((p) => p.saved === null && p.base_version === version)
    .sort((a, b) => b.at.localeCompare(a.at))[0];
  if (!waiting) throw new Error('No brand change is waiting on the brand card.');
  if (waiting.restored_from !== null) return { base_version: version, reason: waiting.reason, signals: waiting.signals, restore: waiting.restored_from };
  return {
    base_version: version, reason: waiting.reason, signals: waiting.signals, sections: waiting.context.sections, offers: waiting.context.offers,
    ...(waiting.context.targeting ? { targeting: waiting.context.targeting } : {}),
  };
}

/** A piece's first Instagram post in the copy, or the demo's posted Reel. */
function postOf(copy: BrandCopy | undefined, id: string): string {
  if (!copy) return POSTED_LINK;
  const row = (copy.tables.pieces ?? []).find((r) => r.id === id);
  const url = row ? (JSON.parse(row.record as string) as Piece).posts.find((p) => p.platform === 'instagram' && p.url)?.url : undefined;
  if (!url) throw new Error(`Piece ${id} has no Instagram post to boost.`);
  return url;
}

/** The moments played in a browser: every one but those cut from stock clips. */
export type PlayedName = Exclude<MomentName, 'stock'>;

export const MOMENTS: Record<PlayedName, { title: string; play(played: Played): Promise<void> }> = {
  status: {
    title: 'What is left to do',
    async play({ page, brand }) {
      const card = await shown(page, brand, 'work_status', 'To do');
      await clip(page, this.title, async () => {
        await settle(page);
        const more = card.getByRole('button', { name: /^Show \d+ more$/ });
        if (await more.isVisible()) {
          await more.click();
          await expect(card.getByRole('button', { name: 'Show less' })).toBeVisible();
          await settle(page);
        }
      });
    },
  },
  plan: {
    title: 'The week\'s plan and its experiments',
    async play({ page, brand, week }) {
      const card = await shown(page, brand, 'plan_show', /^Plan for /, week ? { week } : {});
      await clip(page, this.title, async () => {
        await settle(page);
        // Each experiment's pieces, not its design: a design is a wall of words on a phone, and the
        // pieces are the week's plan. An experiment with no pieces yet is shown as it is.
        for (const experiment of await card.getByRole('region', { name: /^EXP-/ }).all()) {
          const pieces = experiment.locator('summary, p').filter({ hasText: ' · ' });
          await glide(page, (await pieces.count()) ? pieces.last() : experiment);
          await settle(page);
        }
        // Long enough to read the plan, even one with nothing to scroll to.
        await settle(page);
        await settle(page);
      });
    },
  },
  setup: {
    title: 'What is connected and what is left',
    async play({ page, brand }) {
      const card = await shown(page, brand, 'account_status', 'Setup');
      await clip(page, this.title, async () => {
        await settle(page);
        await glide(page, card.getByRole('listitem').last());
        await settle(page);
      });
    },
  },
  brand: {
    title: 'A brand change, then Approve',
    async play({ page, brand, copy }) {
      const card = await shown(page, brand, 'brand_change', 'Brand context change', waitingChange(copy, brand.seeded.version));
      await clip(page, this.title, async () => {
        await settle(page);
        const approve = card.getByRole('button', { name: 'Approve' });
        await glide(page, approve);
        await settle(page);
        await approve.click();
        await expect(card.getByText(/Saved as version/)).toBeVisible();
        await settle(page);
      });
    },
  },
  brief: {
    title: 'The brief, its beats, then Approve',
    async play({ page, brand, id, seconds }) {
      const card = await shown(page, brand, 'piece_show', /./, { id });
      await framed(card);
      await clip(page, this.title, async () => {
        const from = Date.now();
        await settle(page);
        const beats = card.getByRole('heading', { name: 'Beats' });
        if (await beats.isVisible()) {
          await glide(page, beats);
          await settle(page);
        }
        const approve = card.getByRole('button', { name: 'Approve' });
        if (await approve.isVisible() && await approve.isEnabled()) {
          await glide(page, approve);
          await settle(page);
          await approve.click();
          await expect(card.getByRole('button', { name: 'Make it' })).toBeVisible();
        } else {
          // An approved brief is its beats: one even pan down through them to the last, which the clip
          // ends on, not on the buttons under them, timed to finish inside the beat's seconds.
          const last = card.getByRole('button', { name: /^Open beat \d+$/ }).last();
          if (await last.isVisible()) await pan(page, last, Math.max(2000, ((seconds ?? 8) * 1000 - (Date.now() - from)) * 0.75));
        }
        await settle(page);
        await hold(page, from, seconds);
      });
    },
  },
  make: {
    title: 'Making it, step by step',
    async play({ page, brand, id }) {
      const card = await shown(page, brand, 'piece_make', 'Make and post', { id });
      await clip(page, this.title, async () => {
        await settle(page);
        // Got it on each beat still to get; each one pressed turns Ready, so the first left is the next.
        const got = card.getByRole('list', { name: 'Clips' }).getByRole('button', { name: 'Got it' }).first();
        for (let i = 0; i < 12 && await got.isVisible(); i++) {
          await glide(page, got);
          await got.click();
          await settle(page);
        }
        for (let i = 0; i < 12; i++) {
          if (await card.getByRole('button', { name: 'Done, it\'s posted' }).isVisible()) break;
          const skip = card.getByRole('button', { name: 'Skip' });
          const done = card.getByRole('button', { name: 'Done', exact: true });
          const next = card.getByRole('button', { name: 'Next' });
          if (await skip.isVisible()) await skip.click();
          else if (await done.isVisible()) await done.click();
          else if (await next.isVisible()) await next.click();
          else break;
          await settle(page);
        }
      });
    },
  },
  boost: {
    title: 'A boost, proposed',
    async play({ page, brand, id, copy }) {
      const end = new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10);
      const card = await shown(page, brand, 'boost_propose', 'Boost', {
        platform: 'meta', post: postOf(copy, id), piece: id, budget: 10, per: 'day', end, spend_limit: 70, special_ad_categories: [],
      });
      await clip(page, this.title, async () => {
        await settle(page);
        await glide(page, card.getByRole('button', { name: 'Approve and run' }));
        await settle(page);
      });
    },
  },
  boosts: {
    title: 'Boosts and their results, with the one the beat is about',
    async play({ page, brand, seconds, example = DEMO_EXAMPLE }) {
      const card = await shown(page, brand, 'boost_results', 'Boosts');
      const i = ringed(example);
      const about = example.boosts[i]!;
      const boost = card.locator(`section[aria-label="Boost bexample${i + 1}"]`);
      await markExample(page, example.boosts.some((b) => b.ring) ? boost : null);
      await clip(page, this.title, async () => {
        const from = Date.now();
        await settle(page);
        await glide(page, boost);
        await settle(page);
        if (about.status === 'proposed') {
          // Where its visits go, tags and all, read before what it costs.
          await glide(page, boost.getByText('Tracked link', { exact: true }));
          await settle(page);
          await hold(page, from, seconds, 0.6);
          await glide(page, boost.getByRole('button', { name: 'Approve and run' }));
        } else if (about.change) {
          await glide(page, boost.getByRole('button', { name: 'Approve change' }));
        }
        await settle(page);
        await hold(page, from, seconds);
      });
    },
  },
  question: {
    title: 'The question typed, the cursor blinking',
    async play({ page, chat = DEMO_CHAT }) {
      await question(page, chat, (run) => clip(page, this.title, run));
    },
  },
  ask: {
    title: 'The question typed and sent',
    async play({ page, chat = DEMO_CHAT }) {
      await ask(page, chat, (run) => clip(page, this.title, run));
    },
  },
  answer: {
    title: 'The answer, then a choice tapped',
    async play({ page, chat = DEMO_CHAT }) {
      await answer(page, chat, (run) => clip(page, this.title, run));
    },
  },
};
