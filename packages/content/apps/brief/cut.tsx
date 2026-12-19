// How a Reel CMOKit makes is cut (ADR-0060, CNT-34), on the brief card: tight, the default, or natural, each
// drawn as the Reel's beats split into the shots the video gives them. The shots are worked out the way the
// video is made (view.ts, from pace.ts), so the card shows what the person will get. The person picks the
// cut on the card's edit form, saved as a change that waits for their Approve like any other.
import { Chip } from './storyboard.tsx';
import {
  CUT_TEXT,
  changeNumber,
  cutOf,
  cutSummary,
  partChange,
  timeline,
  type BriefShown,
  type CutBeat,
} from './view.ts';

/** The section's heading and the change's label, as the person sees them. */
export const CUT_HEADING = 'How this Reel is cut';

/** The Reel's beats in a bar, each as wide as the brief makes it and split into its shots, with its number under it. */
export function CutTimeline({ beats }: { beats: CutBeat[] }) {
  let shot = 0;
  return (
    <div aria-hidden="true" className="flex flex-col gap-1">
      <div className="flex h-[22px] gap-[3px]">
        {beats.map((b) => (
          <div key={b.beat} className="flex min-w-0 gap-px" style={{ flex: `${b.seconds} 1 0` }}>
            {Array.from({ length: b.shots }, (_, i) => (
              <div
                key={i}
                className={`min-w-0 flex-1 rounded-[2px] ${shot++ % 2 ? 'bg-accent/70' : 'bg-accent'}`}
              />
            ))}
          </div>
        ))}
      </div>
      <div className="flex gap-[3px] text-[11px] leading-none text-muted">
        {beats.map((b) => (
          <span key={b.beat} className="min-w-0 text-center" style={{ flex: `${b.seconds} 1 0` }}>
            {b.beat}
          </span>
        ))}
      </div>
    </div>
  );
}

/** The brief's cut, for a Reel CMOKit makes: its name, what it does, its timeline and what it comes to. */
export function CutSection({ shown }: { shown: BriefShown }) {
  const cut = cutOf(shown);
  const beats = timeline(shown, cut);
  if (!beats) return null;
  const change = partChange(shown, CUT_HEADING);
  return (
    <section
      aria-label={CUT_HEADING}
      className={`flex flex-col gap-2 rounded-md border p-2.5 text-sm ${change ? 'border-accent' : 'border-line'}`}
    >
      <div className="flex items-center gap-2">
        <h2 className="m-0 flex flex-1 items-center gap-1.5 text-xs font-semibold text-muted">
          {CUT_HEADING}
          {change && <Chip>Change {changeNumber(shown, change)}</Chip>}
        </h2>
        <span className="text-sm font-semibold">{CUT_TEXT[cut].name}</span>
      </div>
      <p className="m-0 text-xs text-muted">{CUT_TEXT[cut].line}</p>
      <CutTimeline beats={beats} />
      <p className="m-0 text-xs text-muted">{cutSummary(beats, cut)}</p>
    </section>
  );
}
