// A chat replayed on a phone's screen (ADR-0058), for the beats of a Reel that show a conversation:
// the question typed and held on the cursor, the question typed and sent, and the answer coming in
// with a choice tapped under it. It is a page of the recorder's own, drawn in plain chat style with no
// app's name or logo, fed the words the beat keeps, so a run never signs in to or drives any chat app.

import type { Page } from '@playwright/test';
import type { Piece } from '../../packages/content/src/index.ts';

export type Chat = NonNullable<Piece['beats'][number]['chat']>;

/** The demo brand's conversation, for a run with no copy. */
export const DEMO_CHAT: Chat = {
  title: 'studio-marketing',
  asked: 'What should the first Reel about the spring workshop show?',
  answer:
    'Show the clay, not the room. Hands opening a bag of clay, a first pinch pot, and the shelf of finished pieces at the end.\n\nOne line on screen per beat, and the date last.',
  tap: 'Draft it',
};

const escape = (text: string) =>
  text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/**
 * The page: the conversation's name at the top, the messages, and the box to type in. With `sent`, the
 * question is already in the conversation; otherwise the box holds `typed`. The typed question and the
 * tapped choice stay in the middle of the screen, clear of what Instagram lays over a Reel's top and bottom.
 */
function screen(
  chat: Chat,
  { typed = '', sent = false, empty = false }: { typed?: string; sent?: boolean; empty?: boolean },
): string {
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<style>
  :root { --bg: #faf9f5; --ink: #1f1e1d; --muted: #73726c; --bubble: #f0eee6; --line: #dedcd4; --accent: #c96442; --chip: #faece4; }
  * { box-sizing: border-box; }
  html, body { margin: 0; background: var(--bg); color: var(--ink); font-family: system-ui, "Liberation Sans", sans-serif; -webkit-font-smoothing: antialiased; }
  header { position: sticky; top: 0; z-index: 2; height: 50px; display: flex; align-items: center; justify-content: center; background: var(--bg); border-bottom: 1px solid var(--line); font-weight: 500; font-size: 15px; }
  main { padding: 12px 18px 300px; }
  main.empty { padding-bottom: 24px; }
  .hello { font-family: Georgia, "Liberation Serif", serif; font-size: 26px; text-align: center; margin: 124px 0 24px; }
  .asked { margin: 8px 0 18px auto; max-width: 85%; width: fit-content; background: var(--bubble); border-radius: 18px; padding: 10px 14px; font-size: 16px; line-height: 1.45; }
  .answer { font-family: Georgia, "Liberation Serif", serif; font-size: 17px; line-height: 1.55; }
  .answer p { margin: 0 0 14px; }
  .chip { display: inline-block; margin-top: 4px; padding: 9px 16px; border: 2px solid var(--accent); border-radius: 20px; background: var(--chip); color: var(--accent); font: 500 15px system-ui, "Liberation Sans", sans-serif; position: relative; }
  .chip.tapped::after { content: ""; position: absolute; left: 50%; top: 50%; width: 44px; height: 44px; margin: -22px 0 0 -22px; border: 2px solid var(--ink); border-radius: 50%; animation: tap .5s ease-out; }
  .chip.tapped { background: var(--accent); color: #fff; transition: background .2s, color .2s; }
  @keyframes tap { from { transform: scale(.4); opacity: 1; } to { transform: scale(1); opacity: .9; } }
  .box { margin: 0 14px; background: #fff; border: 1px solid var(--line); border-radius: 18px; padding: 14px 52px 14px 16px; position: relative; min-height: 120px; }
  .box.bottom { position: fixed; left: 0; right: 0; bottom: 14px; min-height: 60px; }
  textarea { width: 100%; border: 0; outline: 0; resize: none; font: 16px/24px system-ui, "Liberation Sans", sans-serif; color: var(--ink); caret-color: var(--ink); background: transparent; height: 104px; }
  .box.bottom textarea { height: 28px; }
  textarea::placeholder { color: var(--muted); }
  .send { position: absolute; right: 12px; bottom: 10px; width: 32px; height: 32px; border-radius: 50%; border: 0; background: var(--accent); color: #fff; font-size: 18px; line-height: 32px; }
</style></head><body>
<header>${escape(chat.title ?? '')}</header>
<main${empty ? ' class="empty"' : ''}>${empty ? `<div class="hello">What's on your mind?</div>` : ''}${sent ? `<div class="asked">${escape(chat.asked)}</div>` : ''}<div class="answer"></div></main>
<div class="box${empty ? '' : ' bottom'}"><textarea aria-label="Message" placeholder="Reply...">${escape(typed)}</textarea><button class="send" aria-label="Send">&#8593;</button></div>
</body></html>`;
}

/** Holds the screen for `ms` of the clip. */
const hold = (page: Page, ms: number) => page.waitForTimeout(ms);

/** The question typed in a new conversation, the cursor blinking after it. */
export async function question(
  page: Page,
  chat: Chat,
  step: (run: () => Promise<void>) => Promise<void>,
): Promise<void> {
  await page.setContent(screen(chat, { typed: chat.asked, empty: true }));
  await focusEnd(page);
  await step(() => hold(page, 3500));
}

/** The question typed letter by letter in a new conversation, then sent. */
export async function ask(
  page: Page,
  chat: Chat,
  step: (run: () => Promise<void>) => Promise<void>,
): Promise<void> {
  await page.setContent(screen(chat, { empty: true }));
  await focusEnd(page);
  await step(async () => {
    await hold(page, 500);
    // About eight seconds in all, whatever the question's length.
    await page
      .getByRole('textbox', { name: 'Message' })
      .pressSequentially(chat.asked, { delay: Math.min(60, Math.round(5500 / chat.asked.length)) });
    await hold(page, 700);
    await page.getByRole('button', { name: 'Send' }).click();
    await page.evaluate((asked) => {
      document.querySelector('.hello')?.remove();
      const box = document.querySelector('.box')!;
      box.classList.add('bottom');
      (box.querySelector('textarea') as HTMLTextAreaElement).value = '';
      const bubble = document.createElement('div');
      bubble.className = 'asked';
      bubble.textContent = asked;
      document.querySelector('main')!.prepend(bubble);
    }, chat.asked);
    await hold(page, 1300);
  });
}

/** The answer coming in under the question, then the choice under it tapped. */
export async function answer(
  page: Page,
  chat: Chat,
  step: (run: () => Promise<void>) => Promise<void>,
): Promise<void> {
  if (!chat.answer) throw new Error('The chat has no answer to replay.');
  await page.setContent(screen(chat, { sent: true }));
  const words = chat.answer.split(/(\s+)/);
  await step(async () => {
    await hold(page, 400);
    // The answer in about four seconds, the screen following its last line as it comes in.
    const per = Math.max(8, Math.round(4000 / words.length));
    await page.evaluate(
      async ({ words, per }) => {
        const answer = document.querySelector('.answer')!;
        let shown = '';
        for (const word of words) {
          shown += word;
          answer.replaceChildren(
            ...shown.split(/\n\s*\n/).map((text) => {
              const p = document.createElement('p');
              p.textContent = text.trim();
              return p;
            }),
          );
          window.scrollTo({
            top: Math.max(
              0,
              answer.getBoundingClientRect().bottom + window.scrollY - window.innerHeight * 0.6,
            ),
          });
          await new Promise((r) => setTimeout(r, per));
        }
      },
      { words, per },
    );
    if (chat.tap) {
      await page.evaluate((tap) => {
        const chip = document.createElement('button');
        chip.className = 'chip';
        chip.textContent = tap;
        document.querySelector('.answer')!.append(chip);
      }, chat.tap);
      const chip = page.getByRole('button', { name: chat.tap });
      // The choice in the middle of the screen, then tapped.
      await page.evaluate(() => {
        const chip = document.querySelector('.chip')!.getBoundingClientRect();
        window.scrollBy({
          top: chip.top + chip.height / 2 - window.innerHeight / 2,
          behavior: 'smooth',
        });
      });
      await hold(page, 1200);
      await chip.click();
      await page.evaluate(() => document.querySelector('.chip')!.classList.add('tapped'));
    }
    await hold(page, 1200);
  });
}

/** Puts the cursor at the end of what is typed, so it blinks there. */
async function focusEnd(page: Page): Promise<void> {
  await page.evaluate(() => {
    const field = document.querySelector('textarea')!;
    field.focus();
    field.setSelectionRange(field.value.length, field.value.length);
  });
}
