// The brief card's edit form (ADR-0049, CNT-34): the person changes a beat's on-screen text, what is said
// over it, or the caption, in place, and Save records it through piece_edit, a tool only this card calls.
// A saved edit is a change to the brief like any other: it shows on the card as changes waiting for their
// Approve, and approving them starts the new video where CMOKit makes it. A change that needs Claude's
// thinking, such as a new beat or another angle, is still asked of Claude in the chat, as the card says.
import { useState, type ReactNode } from 'react';
import { Button } from '../ui/button.tsx';
import { Input, Label, Textarea } from '../ui/input.tsx';
import { beatHeading, draftOf, editOf, type BriefShown, type Draft } from './view.ts';

export function EditForm({ shown, busy, save, cancel, said }: {
  shown: BriefShown;
  busy: boolean;
  /** Saves what the person changed; the card goes back to the storyboard once it is saved. */
  save(edit: NonNullable<ReturnType<typeof editOf>>): void;
  cancel(): void;
  /** What came of the last Save, shown above its button. */
  said: ReactNode;
}) {
  const [draft, setDraft] = useState<Draft>(() => draftOf(shown));
  const edit = editOf(shown, draft);
  const beat = (index: number, part: 'text' | 'line', value: string) =>
    setDraft((d) => ({ ...d, beats: d.beats.map((b, i) => (i === index ? { ...b, [part]: value } : b)) }));
  const headings = new Map(shown.beats.map((b) => [b.beat, beatHeading(b)]));

  return (
    <form aria-label="Edit the brief" className="flex flex-col gap-3"
      onSubmit={(event) => { event.preventDefault(); if (edit) save(edit); }}>
      {draft.beats.map((b, i) => (
        <div key={b.beat} className="flex flex-col gap-1.5">
          <Label htmlFor={`beat-${b.beat}`} className="text-xs font-medium text-muted">{headings.get(b.beat)}</Label>
          <Input id={`beat-${b.beat}`} value={b.text} maxLength={300} placeholder="On-screen text" disabled={busy}
            onChange={(event) => beat(i, 'text', event.currentTarget.value)} />
          {b.line !== null && (
            <Textarea aria-label={`Said over beat ${b.beat}`} value={b.line} rows={2} maxLength={300} placeholder="Said over it" disabled={busy}
              onChange={(event) => beat(i, 'line', event.currentTarget.value)} />
          )}
        </div>
      ))}
      {draft.caption !== null && (
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="caption" className="text-xs font-medium text-muted">Caption</Label>
          <Textarea id="caption" value={draft.caption} rows={4} maxLength={2200} disabled={busy}
            onChange={(event) => { const caption = event.currentTarget.value; setDraft((d) => ({ ...d, caption })); }} />
        </div>
      )}
      {said}
      <div className="flex gap-2">
        <Button type="submit" variant="primary" size="md" className="flex-1" disabled={busy || !edit}>{busy ? 'Saving…' : 'Save'}</Button>
        <Button variant="outline" size="md" className="flex-1" disabled={busy} onClick={cancel}>Cancel</Button>
      </div>
      <p className="m-0 text-xs text-muted">Saved edits show as changes to approve.{shown.render ? ' Approving starts the new video.' : ''}</p>
    </form>
  );
}
