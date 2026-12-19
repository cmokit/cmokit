// A block of text to paste somewhere else, such as a form for a site, with a button that copies it.
// Without the clipboard, or before the page's script runs, the text is still there to select.
// whole shows all the text, for something to read first, like a voiceover's script: a box that
// scrolls inside a card doesn't scroll on every phone, and cut text can't be read there.
import { useState } from 'react';
import { Button } from './button.tsx';
import { cn } from './cn.ts';

export function CopyBlock({
  text,
  label = 'Copy',
  whole = false,
  className,
}: {
  text: string;
  label?: string;
  whole?: boolean;
  className?: string;
}) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };
  return (
    <div className={cn('overflow-hidden rounded-md border border-line bg-sunk', className)}>
      <pre
        className={cn(
          'm-0 px-4 py-3 text-xs leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere]',
          !whole && 'max-h-64 overflow-auto',
        )}
      >
        <code className="font-mono">{text}</code>
      </pre>
      <div className="flex justify-end border-t border-line bg-surface px-2 py-1.5">
        <Button onClick={copy} aria-live="polite">
          {copied ? 'Copied' : label}
        </Button>
      </div>
    </div>
  );
}
