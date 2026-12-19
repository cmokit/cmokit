// A piece's brief (ADR-0049, CNT-34), short enough to read on a phone: the hook, the script as it reads
// on screen, the beats' clips CMOKit keeps, each playing in place (ADR-0061), and the caption, with
// everything else (its facts, each beat's shot and media, the values to paste and its notes) folded
// under Details. The brief card shows it to approve one piece, and the plan card shows it under each
// piece so Approve the week approves every brief as the person saw it.
import { useContext, useState, type ReactNode } from 'react';
import { Button } from '../ui/button.tsx';
import { MarkdownText } from '../ui/markdown.tsx';
import { Player, PlaysContext } from '../ui/player.tsx';
import {
  beatHeading,
  beatMedia,
  facts,
  hook,
  mediaLink,
  script,
  values,
  type BriefShown,
  type Fact,
} from './view.ts';

export type Outcome = { tone: 'info' | 'warning' | 'error'; text: string };

export function BriefBody({
  shown,
  open,
  told,
  name,
}: {
  shown: BriefShown;
  /** Opens a link, as a beat's clip, and answers what to tell the person if it did not open. */
  open(url: string): Promise<Outcome | null>;
  /** Tells the person what opening a link came to. */
  told(outcome: Outcome | null): void;
  /** Names the brief's parts after it, where more than one brief is shown. */
  name?: string;
}) {
  const { handoff } = shown;
  const named = (part: string) => (name ? `${name}: ${part.toLowerCase()}` : part);
  const opening = hook(shown);
  const lines = script(shown);
  return (
    <>
      {opening && (
        <Part title="Hook" label={named('Hook')}>
          <p className="m-0 font-medium [overflow-wrap:anywhere]">{opening}</p>
        </Part>
      )}
      {lines.length > 0 && (
        <Part title="Script" label={named('Script')}>
          <ol className="m-0 flex list-none flex-col gap-1 p-0">
            {lines.map((line) => (
              <li key={line.beat} className="[overflow-wrap:anywhere]">
                <span className="text-muted">{line.beat}. </span>
                {line.text}
              </li>
            ))}
          </ol>
        </Part>
      )}
      <Clips shown={shown} label={named('Clips')} open={async (url) => told(await open(url))} />
      {handoff?.caption && (
        <Part title="Caption" label={named('Caption')}>
          <Clamped text={handoff.caption} />
        </Part>
      )}
      <Details shown={shown} open={open} told={told} name={name} />
    </>
  );
}

/** Everything else in the brief, folded: its facts, each beat's shot and media, the values to paste and its notes. */
export function Details({
  shown,
  open,
  told,
  name,
  summary = 'Details: test, shots, values to paste and notes',
}: {
  shown: BriefShown;
  open(url: string): Promise<Outcome | null>;
  told(outcome: Outcome | null): void;
  name?: string | undefined;
  /** What the fold says while closed. */
  summary?: string;
}) {
  const { brief, beats, handoff } = shown;
  const named = (part: string) => (name ? `${name}: ${part.toLowerCase()}` : part);
  const plays = useContext(PlaysContext);
  return (
    <details aria-label={named('Details')} className="group border-t border-line pt-2 text-sm">
      <summary className="cursor-pointer text-muted">{summary}</summary>
      <div className="mt-2 flex flex-col gap-3">
        <Facts lines={facts(shown)} label={named('The brief')} />
        {handoff && handoff.hooks.length > 0 && (
          <Section
            title={handoff.hooks.length === 1 ? 'Hook' : 'Hooks'}
            label={named(handoff.hooks.length === 1 ? 'Hook in full' : 'Hooks')}
          >
            {handoff.hooks.map((h, i) => (
              <div key={i} className="flex flex-col gap-0.5 text-sm">
                <p className="m-0 font-medium">
                  {handoff.hooks.length > 1 ? `${i + 1}. ` : ''}
                  {h.text}
                </p>
                {h.line && <p className="m-0 text-muted">Said: {h.line}</p>}
                {h.frame && <p className="m-0 text-muted">First frame: {h.frame}</p>}
              </div>
            ))}
          </Section>
        )}
        {beats.length > 0 && (
          <Section title="Beats" label={named('Beats')}>
            {beats.map((beat) => {
              const media = beatMedia(beat);
              const link = mediaLink(media);
              return (
                <div
                  key={beat.beat}
                  className="flex flex-col gap-0.5 border-t border-line pt-2 text-sm first:border-t-0 first:pt-0"
                >
                  <p className="m-0 text-xs font-medium text-muted">{beatHeading(beat)}</p>
                  {beat.need && <p className="m-0">{beat.need}</p>}
                  {beat.text && (
                    <p className="m-0">
                      <span className="text-muted">On screen: </span>
                      {beat.text}
                    </p>
                  )}
                  {beat.line && (
                    <p className="m-0">
                      <span className="text-muted">Said: </span>
                      {beat.line}
                    </p>
                  )}
                  {media && !link && (
                    <p className="m-0 [overflow-wrap:anywhere]">
                      <span className="text-muted">Use: </span>
                      {media}
                    </p>
                  )}
                  {link && (
                    <p className="m-0 flex items-center gap-2">
                      <span className="text-muted">Use: the clip</span>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={async () => told(await open(link))}
                      >
                        {plays[link] ? 'Save video' : 'Open'}
                      </Button>
                    </p>
                  )}
                </div>
              );
            })}
          </Section>
        )}
        <Facts lines={values(shown)} label={named('To paste')} />
        {brief.notes && (
          <Section title="Notes" label={named('Notes')}>
            <MarkdownText text={brief.notes} className="text-sm" />
          </Section>
        )}
      </div>
    </details>
  );
}

/** One beat's tile in the row of clips: one that plays here, a link to open, or none yet. */
type Tile = { beat: number; play: string | null; open: string | null };

/**
 * The beats' clips, in a row under the script: a clip CMOKit keeps plays in place, a clip kept
 * elsewhere opens with a tap, and a beat with no clip yet shows an empty tile. Nothing when no beat
 * has a clip.
 */
function Clips({
  shown,
  label,
  open,
}: {
  shown: BriefShown;
  label: string;
  open(url: string): void;
}) {
  const plays = useContext(PlaysContext);
  const tiles: Tile[] = shown.beats.flatMap((beat): Tile[] => {
    const media = beatMedia(beat);
    if (media && plays[media]) return [{ beat: beat.beat, play: media, open: null }];
    const link = mediaLink(media);
    if (!link) return [{ beat: beat.beat, play: null, open: null }];
    // A kept clip not yet signed would ask the person to sign in, so it waits for its signed link.
    return /\/media\//.test(new URL(link).pathname)
      ? []
      : [{ beat: beat.beat, play: null, open: link }];
  });
  if (!tiles.some((t) => t.play || t.open)) return null;
  return (
    <section
      aria-label={label}
      className="flex flex-col gap-2 rounded-md border border-accent px-3 py-2 text-sm"
    >
      <h3 className="m-0 text-xs font-semibold text-accent-strong">Clips · tap one to watch</h3>
      <ul className="m-0 flex list-none gap-2.5 overflow-x-auto p-0">
        {tiles.map((t) => (
          <li key={t.beat} aria-label={`Beat ${t.beat}`} className="shrink-0">
            {t.play ? (
              <Player link={t.play} label={`Beat ${t.beat}`} small open={open} />
            ) : (
              <figure className="m-0 flex flex-col gap-1.5">
                {t.open ? (
                  <button
                    type="button"
                    aria-label={`Open beat ${t.beat}'s clip`}
                    onClick={() => open(t.open!)}
                    className="flex aspect-[9/16] w-[90px] cursor-pointer items-center justify-center rounded-md border border-line bg-sunk p-2 text-center text-xs text-ink"
                  >
                    Open the clip
                  </button>
                ) : (
                  <div className="flex aspect-[9/16] w-[90px] items-center justify-center rounded-md border border-dashed border-line p-2 text-center text-xs text-muted">
                    No clip yet
                  </div>
                )}
                <figcaption className="text-xs text-muted">Beat {t.beat}</figcaption>
              </figure>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** One of the brief's main parts: a small label over its words. */
function Part({ title, label, children }: { title: string; label: string; children: ReactNode }) {
  return (
    <section aria-label={label} className="flex flex-col gap-0.5 text-sm">
      <h3 className="m-0 text-xs font-medium text-muted">{title}</h3>
      {children}
    </section>
  );
}

/** Long text cut to two lines, with More to show the rest. */
export function Clamped({ text }: { text: string }) {
  const [all, setAll] = useState(false);
  const long = text.length > 120 || text.includes('\n');
  return (
    <div className="flex flex-col items-start gap-1">
      <p
        className={`m-0 whitespace-pre-line [overflow-wrap:anywhere] ${all || !long ? '' : 'line-clamp-2'}`}
      >
        {text}
      </p>
      {long && (
        <button
          type="button"
          className="cursor-pointer border-0 bg-transparent p-0 text-xs text-muted underline"
          onClick={() => setAll(!all)}
        >
          {all ? 'Less' : 'More'}
        </button>
      )}
    </div>
  );
}

export function Section({
  title,
  label,
  children,
}: {
  title: string;
  label?: string;
  children: ReactNode;
}) {
  return (
    <section
      aria-label={label ?? title}
      className="flex flex-col gap-2 rounded-md border border-line bg-surface px-3 py-2"
    >
      <h3 className="m-0 text-sm font-semibold">{title}</h3>
      {children}
    </section>
  );
}

export function Facts({ lines, label }: { lines: Fact[]; label: string }) {
  if (!lines.length) return null;
  return (
    <dl aria-label={label} className="m-0 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
      {lines.map((line) => (
        <div key={line.label} className="contents">
          <dt className="text-muted">{line.label}</dt>
          <dd className="m-0 [overflow-wrap:anywhere]">{line.value}</dd>
        </div>
      ))}
    </dl>
  );
}
