// How each moment in the catalog is played (ADR-0058): the card shown alone, then one `test.step` begun by clip(),
// which is the clip, paced for a person to read on a phone. A tap like Approve changes only the brand
// on the runner. With no copy, each moment plays against the demo brand, as the pull request gate.

import {
  expect,
  test,
  type APIRequestContext,
  type Frame,
  type FrameLocator,
  type Locator,
  type Page,
} from '@playwright/test';
import type { BrandCopy, BrandProposal, Example, Piece } from '../../packages/content/src/index.ts';
import { PACE, settle, showCard, type Brand } from '../flow.ts';
import { POSTED_LINK } from '../names.ts';
import type { MomentName } from './catalog.ts';
import { answer, ask, DEMO_CHAT, question, type Chat } from './chat.ts';
import { DEMO_EXAMPLE, ringed } from './example.ts';
import { fresh } from './frames.ts';
import { pointsIn, tagProblem, type Layer } from './tag.ts';
import { boostMoves, briefMoves, timeline, type Move, type Pace, type Timed } from './timing.ts';

export interface Played {
  page: Page;
  request: APIRequestContext;
  brand: Brand;
  /** The piece the moment shows, when it shows one. */
  id: string;
  /** The copy the brand was loaded from; none for the demo. */
  copy: BrandCopy | undefined;
  /** The conversation a chat moment replays: the beat's own, or the demo's. */
  chat?: Chat | undefined;
  /** The week the plan moment shows; the coming week's otherwise. */
  week?: string | undefined;
  /** The made-up records the boosts moment shows: the beat's own example, or the demo's. */
  example?: Example | undefined;
  /** How long the beat runs; the clip holds its last screen until then. */
  seconds?: number | undefined;
}

/** The demo's piece for each moment that shows one. */
/** The demo's pieces for each moment that shows one: the moment plays once on each. */
export const DEMO: Partial<Record<MomentName, readonly ('drafted' | 'approved' | 'posted')[]>> = {
  brief: ['drafted', 'approved'],
  make: ['approved'],
  boost: ['posted'],
};

/** How long the recorder's fixed moves take: a reader's pause at the run's pace, and a quick scroll. */
const PACED: Pace = { settle: PACE, glide: 900 };

/**
 * The beat's clip: one step, begun once every frame on the page has its fonts and has drawn, and the
 * camera holds a screenshot of that, so no clip opens on a blank or half-drawn screen. It holds its
 * last screen until the beat's seconds are up.
 */
async function clip(
  page: Page,
  title: string,
  seconds: number | undefined,
  run: () => Promise<void>,
): Promise<void> {
  for (const frame of page.frames()) {
    await frame
      .evaluate(() =>
        document.fonts.ready.then(
          () =>
            new Promise<void>((done) =>
              requestAnimationFrame(() => requestAnimationFrame(() => done())),
            ),
        ),
      )
      .catch(() => undefined);
  }
  await fresh(page);
  await test.step(title, async () => {
    const from = Date.now();
    await run();
    await hold(page, from, seconds);
  });
  await standsClear(page);
}

/**
 * Stops the recording if content shows through the Example tag or paints over it on the clip's last
 * screen (tag.ts). It reads what paints at points over the tag, after the clip, so the clip keeps its length.
 */
async function standsClear(page: Page): Promise<void> {
  // Read now, not waited for: most screens have no tag.
  const box = await page.evaluate(() => {
    const tag = document.querySelector('[data-example="tag"]');
    if (!tag) return null;
    const { x, y, width, height } = tag.getBoundingClientRect();
    return { x, y, width, height };
  });
  if (!box) return;
  const stacks = await page.evaluate(
    (points) =>
      points.map(({ x, y }) =>
        document.elementsFromPoint(x, y).map((el): Layer => {
          if (el.closest('[data-example="tag"]')) return 'tag';
          if (el === document.documentElement || el === document.body) return 'clear';
          const color = getComputedStyle(el).backgroundColor;
          const alpha = /^rgba\(.*,\s*([\d.]+)\)$/.exec(color)?.[1];
          if (el.matches('[data-example="strip"]'))
            return alpha === undefined || Number(alpha) === 1 ? 'cover' : 'clear';
          return 'content';
        }),
      ),
    pointsIn(box),
  );
  const problem = tagProblem(stacks);
  if (problem) throw new Error(problem);
}

/** The moment's moves, timed to the beat (timing.ts); a beat they can't fit stops the recording with why. */
function planned(seconds: number | undefined, moves: Move<Locator>[]): Timed<Locator>[] {
  const line = timeline(seconds, moves, PACED);
  if ('problem' in line) throw new Error(line.problem);
  return line.moves;
}

/** Plays timed moves in order. The last read is the clip's own hold, which also takes up the browser's own time. */
async function play(page: Page, moves: Timed<Locator>[]): Promise<void> {
  for (const [i, move] of moves.entries()) {
    if (move.kind === 'glide') await glide(page, move.to, move.ms);
    else if (move.kind === 'pan') await pan(page, move.to, move.ms);
    else if (move.kind === 'tap') await move.to.click();
    else if (move.ms > 0 && !(move.kind === 'read' && i === moves.length - 1))
      await page.waitForTimeout(move.ms);
  }
}

/** Scrolls the page smoothly until the target is in the middle of the screen, as a thumb would. */
async function glide(page: Page, target: Locator, ms = PACED.glide): Promise<void> {
  const box = await target.boundingBox();
  if (!box) return;
  const by = box.y + box.height / 2 - page.viewportSize()!.height / 2;
  if (Math.abs(by) < 8) return;
  await (
    await scroller(page, target)
  ).evaluate((top) => window.scrollBy({ top, behavior: 'smooth' }), by);
  await page.waitForTimeout(ms);
}

/**
 * What scrolls to bring `target` into view: the card's own page when the host shows the card full
 * screen and the card scrolls inside its frame, or the host's page when the frame is as tall as the card.
 */
async function scroller(page: Page, target: Locator): Promise<Page | Frame> {
  const frame = await (await target.elementHandle())?.ownerFrame();
  if (!frame) return page;
  const scrolls = await frame.evaluate(() => {
    const top = document.scrollingElement;
    return top !== null && top.scrollHeight > top.clientHeight + 1;
  });
  return scrolls ? frame : page;
}

/** How far the page scrolls to put `target` in the middle of the screen, in CSS pixels. */
async function distance(page: Page, target: Locator): Promise<number> {
  const box = await target.boundingBox();
  return box ? box.y + box.height / 2 - page.viewportSize()!.height / 2 : 0;
}

/** Scrolls evenly to `target` over `ms`, slow enough to read along, with no jump at either end. */
async function pan(page: Page, target: Locator, ms: number): Promise<void> {
  const by = await distance(page, target);
  if (Math.abs(by) < 8) return;
  await (
    await scroller(page, target)
  ).evaluate(
    ([by, ms]) =>
      new Promise<void>((done) => {
        const top = window.scrollY;
        const start = performance.now();
        const step = (now: number) => {
          const t = Math.min(1, (now - start) / ms);
          window.scrollTo(0, top + by * (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2));
          if (t < 1) requestAnimationFrame(step);
          else done();
        };
        requestAnimationFrame(step);
      }),
    [by, ms] as const,
  );
}

/** Waits until every clip on the card shows its first frame, so a recording opens on the whole card. */
async function framed(card: FrameLocator): Promise<void> {
  for (const video of await card.locator('video').all()) {
    await expect
      .poll(() => video.evaluate((v: HTMLVideoElement) => v.readyState >= 2 || v.error !== null), {
        timeout: 20_000,
      })
      .toBe(true);
  }
}

/** Waits out what is left of `seconds` since `from`, so a clip lasts as long as its beat. */
async function hold(page: Page, from: number, seconds: number | undefined): Promise<void> {
  const left = (seconds ?? 0) * 1000 - (Date.now() - from);
  if (left > 0) await page.waitForTimeout(Math.round(left));
}

/**
 * Marks the screen as an example: a tag that stays at its top, so no one takes the made-up numbers for
 * a brand's own, and a ring around the record the beat is about, if it has one. The tag sits on a strip
 * as wide as the screen, with the page's own background, and the page starts below the strip, so the
 * card scrolls under the strip and nothing on it is ever covered by the tag.
 */
async function markExample(page: Page, ring: Locator | null): Promise<void> {
  await page.evaluate(() => {
    const height = 40;
    const strip = document.createElement('div');
    strip.setAttribute('aria-hidden', 'true');
    strip.dataset.example = 'strip';
    Object.assign(strip.style, {
      position: 'fixed',
      top: '0',
      left: '0',
      right: '0',
      height: `${height}px`,
      zIndex: '10',
      boxSizing: 'border-box',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'flex-end',
      padding: '0 10px',
      background:
        [getComputedStyle(document.body).backgroundColor].find(
          (c) => c !== 'rgba(0, 0, 0, 0)' && c !== 'transparent',
        ) ?? '#fff',
    });
    const tag = document.createElement('div');
    tag.textContent = 'Example';
    tag.dataset.example = 'tag';
    Object.assign(tag.style, {
      padding: '3px 10px',
      borderRadius: '999px',
      background: '#18181b',
      color: '#fff',
      font: '600 12px/1.4 system-ui, sans-serif',
      letterSpacing: '0.02em',
      opacity: '0.88',
    });
    strip.append(tag);
    document.body.append(strip);
    document.body.style.paddingTop = `${height}px`;
  });
  await ring?.evaluate((el: HTMLElement) =>
    Object.assign(el.style, { outline: '3px solid #e8590c', outlineOffset: '2px' }),
  );
}

/** The card's frame, once its heading shows. */
async function shown(
  page: Page,
  brand: Brand,
  tool: string,
  heading: string | RegExp,
  args: object = {},
): Promise<FrameLocator> {
  const card = await showCard(page, brand, tool, { args, bare: true });
  await expect(card.getByRole('heading', { name: heading }).first()).toBeVisible();
  return card;
}

/** The brand change waiting on the copied brand's Approve, proposed again as it was; the demo's own otherwise. */
function waitingChange(copy: BrandCopy | undefined, version: number): object {
  if (!copy) {
    return {
      base_version: version,
      reason: 'Most sign-ups come in pairs, so every hook invites a friend',
      sections: {
        voice:
          'Warm, plain and a little wry. Short sentences.\n\n- **No** craft jargon\n- Show hands and clay, not the room\n- Invite a friend in every hook',
      },
    };
  }
  const waiting = (copy.tables.brand_proposals ?? [])
    .map((row) => JSON.parse(row.record as string) as BrandProposal)
    .filter((p) => p.saved === null && p.base_version === version)
    .sort((a, b) => b.at.localeCompare(a.at))[0];
  if (!waiting) throw new Error('No brand change is waiting on the brand card.');
  if (waiting.restored_from !== null)
    return {
      base_version: version,
      reason: waiting.reason,
      signals: waiting.signals,
      restore: waiting.restored_from,
    };
  return {
    base_version: version,
    reason: waiting.reason,
    signals: waiting.signals,
    sections: waiting.context.sections,
    offers: waiting.context.offers,
    ...(waiting.context.targeting ? { targeting: waiting.context.targeting } : {}),
  };
}

/** A piece's first Instagram post in the copy, or the demo's posted Reel. */
function postOf(copy: BrandCopy | undefined, id: string): string {
  if (!copy) return POSTED_LINK;
  const row = (copy.tables.pieces ?? []).find((r) => r.id === id);
  const url = row
    ? (JSON.parse(row.record as string) as Piece).posts.find(
        (p) => p.platform === 'instagram' && p.url,
      )?.url
    : undefined;
  if (!url) throw new Error(`Piece ${id} has no Instagram post to boost.`);
  return url;
}

/** The moments played in a browser: every one but those cut from stock clips. */
export type PlayedName = Exclude<MomentName, 'stock'>;

export const MOMENTS: Record<PlayedName, { title: string; play(played: Played): Promise<void> }> = {
  status: {
    title: 'What is left to do',
    async play({ page, brand, seconds }) {
      const card = await shown(page, brand, 'work_status', 'To do');
      await clip(page, this.title, seconds, async () => {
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
    title: "The week's plan and its experiments",
    async play({ page, brand, week, seconds }) {
      const card = await shown(page, brand, 'plan_show', /^Plan for /, week ? { week } : {});
      await clip(page, this.title, seconds, async () => {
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
    async play({ page, brand, seconds }) {
      const card = await shown(page, brand, 'account_status', 'Setup');
      await clip(page, this.title, seconds, async () => {
        await settle(page);
        await glide(page, card.getByRole('listitem').last());
        await settle(page);
      });
    },
  },
  brand: {
    title: 'A brand change, then Approve',
    async play({ page, brand, copy, seconds }) {
      const card = await shown(
        page,
        brand,
        'brand_change',
        'Brand context change',
        waitingChange(copy, brand.seeded.version),
      );
      await clip(page, this.title, seconds, async () => {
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
      const beats = card.getByRole('heading', { name: 'Beats' });
      const approve = card.getByRole('button', { name: 'Approve' });
      const drafted = (await approve.isVisible()) && (await approve.isEnabled());
      // Approved, the card shows its next step; Open shows the whole storyboard, which the clip pans
      // down to its last beat. The clip begins on the storyboard, so it never shows the next step.
      if (!drafted) {
        await card.getByRole('button', { name: 'Open', exact: true }).click();
        await expect(card.getByRole('region', { name: 'Storyboard' })).toBeVisible();
        await framed(card);
      }
      const last = card.getByRole('region', { name: 'Storyboard' }).locator(':scope > *').last();
      const panning = !drafted && (await last.isVisible());
      const moves = briefMoves(
        {
          approve: drafted ? approve : undefined,
          beats: drafted && (await beats.isVisible()) ? beats : undefined,
          last: panning ? last : undefined,
          px: panning ? await distance(page, last) : undefined,
        },
        PACED,
      );
      const timed = planned(seconds, moves);
      await clip(page, this.title, seconds, async () => {
        await play(page, timed);
        if (drafted) await expect(card.getByRole('list', { name: 'Steps' })).toBeVisible();
      });
    },
  },
  make: {
    title: 'Making it, step by step',
    async play({ page, brand, id, seconds }) {
      const card = await shown(page, brand, 'piece_make', /./, { id });
      await clip(page, this.title, seconds, async () => {
        await settle(page);
        // Got it on each beat still to get; each one pressed goes on to the next beat still to get.
        const got = card.getByRole('button', { name: 'Got it' });
        for (let i = 0; i < 12 && (await got.isVisible()); i++) {
          await glide(page, got);
          await got.click();
          await settle(page);
        }
        for (let i = 0; i < 12; i++) {
          if (await card.getByRole('button', { name: "Done, it's posted" }).isVisible()) break;
          const skip = card.getByRole('button', { name: 'Skip' });
          const done = card.getByRole('button', { name: 'Done', exact: true });
          if (await skip.isVisible()) await skip.click();
          else if (await done.isVisible()) await done.click();
          else break;
          await settle(page);
        }
      });
    },
  },
  boost: {
    title: 'A boost, proposed',
    async play({ page, brand, id, copy, seconds }) {
      const end = new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10);
      const card = await shown(page, brand, 'boost_propose', 'Boost', {
        platform: 'meta',
        post: postOf(copy, id),
        piece: id,
        budget: 10,
        per: 'day',
        end,
        spend_limit: 70,
        special_ad_categories: [],
      });
      await clip(page, this.title, seconds, async () => {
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
      const moves = boostMoves(
        boost,
        about.status === 'proposed'
          ? {
              tracked: boost.getByText('Tracked link', { exact: true }),
              approve: boost.getByRole('button', { name: 'Approve and run' }),
            }
          : about.change
            ? { change: boost.getByRole('button', { name: 'Approve change' }) }
            : undefined,
        PACED,
      );
      const timed = planned(seconds, moves);
      await clip(page, this.title, seconds, () => play(page, timed));
    },
  },
  question: {
    title: 'The question typed, the cursor blinking',
    async play({ page, seconds, chat = DEMO_CHAT }) {
      await question(page, chat, (run) => clip(page, this.title, seconds, run));
    },
  },
  ask: {
    title: 'The question typed and sent',
    async play({ page, seconds, chat = DEMO_CHAT }) {
      await ask(page, chat, (run) => clip(page, this.title, seconds, run));
    },
  },
  answer: {
    title: 'The answer, then a choice tapped',
    async play({ page, seconds, chat = DEMO_CHAT }) {
      await answer(page, chat, (run) => clip(page, this.title, seconds, run));
    },
  },
};
