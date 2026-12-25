// What every recorded flow shares (ADR-0057): seeding a demo brand of its own, showing a card in the
// stand-in host, reading records back over MCP, and the pacing that lets a person follow the video.

import { expect, type APIRequestContext, type FrameLocator, type Page } from '@playwright/test';
import { APP_ORIGIN, MCP_ORIGIN, type Seeded } from './names.ts';
import type { Example } from '../packages/content/src/index.ts';

export { APP_ORIGIN };

// A pause on each screen so a person watching the recording can read it, and typing a person can
// see; neither in a run nobody watches.
export const PACE = Number(process.env.E2E_PACE ?? '0');
export const settle = (page: Page) => (PACE > 0 ? page.waitForTimeout(PACE) : Promise.resolve());

export interface Brand {
  token: string;
  slug: string;
  seeded: Seeded;
}

/**
 * A demo brand of the flow's own, seeded on the stack; without Meta when `meta` is false; with `render`, on a
 * server that renders Reels, its approved Reel's clips uploaded (ADR-0060). With `copy`,
 * the brand is loaded from the copy the stack was started with instead (ADR-0058). With `also`, its
 * person also uses a second, empty brand of that name. With `test`, it also has a paid test of two
 * Reels, the first posted (ADR-0090).
 */
export async function seed(
  request: APIRequestContext,
  flow: string,
  options: {
    meta?: boolean;
    copy?: boolean;
    render?: boolean;
    example?: { piece: string | null; example: Example };
    also?: string;
    test?: boolean;
    retakes?: boolean;
  } = {},
): Promise<Brand> {
  const response = await request.post(`${MCP_ORIGIN}/stand-in/brands`, {
    data: {
      flow,
      meta: options.meta !== false,
      copy: options.copy === true,
      render: options.render === true,
      ...(options.example ? { example: options.example } : {}),
      ...(options.also ? { also: options.also } : {}),
      ...(options.test ? { test: true } : {}),
      ...(options.retakes ? { retakes: true } : {}),
    },
  });
  expect(response.ok()).toBe(true);
  return (await response.json()) as Brand;
}

/** Calls a tool as the brand's person, as Claude would, and gives its structured result. */
export async function call<T = Record<string, unknown>>(
  request: APIRequestContext,
  brand: Brand,
  name: string,
  args: object = {},
): Promise<T> {
  const response = await request.post(`${MCP_ORIGIN}/mcp`, {
    headers: {
      authorization: `Bearer ${brand.token}`,
      accept: 'application/json, text/event-stream',
    },
    data: { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } },
  });
  const { result } = (await response.json()) as {
    result: { content: { text: string }[]; structuredContent?: T; isError?: boolean };
  };
  const [{ text } = { text: '' }] = result.content;
  expect(result.isError, text).toBeFalsy();
  return result.structuredContent ?? (JSON.parse(text) as T);
}

/**
 * Shows the card a tool's result names in the stand-in host, after the person's words that led to
 * it, and gives the card's frame once the card has its result. `bare` shows the card alone; `unmade`
 * stands in for a host that answers the card's tool calls without making them.
 */
export async function showCard(
  page: Page,
  brand: Brand,
  tool: string,
  options: { args?: object; say?: string; bare?: boolean; unmade?: boolean } = {},
): Promise<FrameLocator> {
  const query = new URLSearchParams({
    tool,
    token: brand.token,
    args: JSON.stringify(options.args ?? {}),
    ...(options.say ? { say: options.say } : {}),
    ...(options.bare ? { bare: '1' } : {}),
    ...(options.unmade ? { calls: 'unmade' } : {}),
  });
  await page.goto(`${MCP_ORIGIN}/host?${query}`);
  await page.waitForFunction(
    () => (window as unknown as { host?: { ready: boolean } }).host?.ready === true,
  );
  return page.frameLocator('iframe[title="Card"]');
}

/** What the card asked of the host: messages sent, links opened and display modes. */
export function seen(page: Page): Promise<{
  calls: { name: string; arguments: Record<string, unknown> }[];
  messages: string[];
  opened: string[];
  modes: string[];
}> {
  return page.evaluate(() => {
    const { calls, messages, opened, modes } = (
      window as unknown as {
        host: { calls: never[]; messages: string[]; opened: string[]; modes: string[] };
      }
    ).host;
    return { calls, messages, opened, modes };
  });
}

/** Signs in to the account page as the brand's person, through the stand-in sign-in. */
export async function signIn(page: Page, brand: Brand): Promise<void> {
  await page.goto(`${MCP_ORIGIN}/stand-in/as?token=${brand.token}`);
  await expect(page.getByRole('heading', { name: 'Sign in (stand-in)' })).toBeVisible();
  await settle(page);
  await page.getByRole('link', { name: 'Continue' }).click();
  await page.waitForURL(`${APP_ORIGIN}/`);
}
