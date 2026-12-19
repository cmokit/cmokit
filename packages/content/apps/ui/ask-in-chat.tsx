// What a card says when a step needs Claude's thinking (ADR-0049): a line, not a button, that tells the
// person to ask Claude in the chat. Some hosts refuse a card's message to Claude, and a button that may
// do nothing is worse than none, so the conversation stays in the chat, where it always works.
import { cn } from './cn.ts';

/** "Ask Claude in the chat to …", with a speech bubble, in the card's accent. */
export function AskInChat({ to, className }: { to: string; className?: string }) {
  return (
    <p
      className={cn(
        'm-0 flex items-start gap-2 text-sm text-accent [overflow-wrap:anywhere]',
        className,
      )}
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 16 16"
        className="mt-0.5 h-4 w-4 shrink-0"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      >
        <path d="M2.5 3.5h11v7h-6l-3 2.5v-2.5h-2z" />
      </svg>
      <span>Ask Claude in the chat to {to}.</span>
    </p>
  );
}
