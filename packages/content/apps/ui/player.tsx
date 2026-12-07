// A brand's kept video playing on the card that shows it (ADR-0061, CNT-40): a clip a beat uses, or a
// Reel's video, so the person sees what CMOKit made before they approve or post it. The card asks
// CMOKit's card-only tool for links signed for a few hours, since no sign-in reaches a card, and plays
// each in place, inline on a phone. Where the card cannot play one, Watch it opens it on a page of its
// own, which plays it at once.
import { type App } from '@modelcontextprotocol/ext-apps';
import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { withBrand } from './brand.ts';
import { Button } from './button.tsx';

/** A kept video's signed links: one the card plays, one that opens it on a page of its own. */
export type Play = { play: string; watch: string };
/** The card's signed links, by the link to the kept file each plays. */
export type Plays = Record<string, Play>;

/** The signed links a card got, for the players inside it. */
export const PlaysContext = createContext<Plays>({});

type Result = { structuredContent?: { plays?: unknown }; isError?: boolean };

/**
 * Signed links for the kept files among `links`, asked for again whenever the links change. Links to
 * anything else get none, and the card shows them as it did before.
 */
export function usePlays(app: App | null | undefined, links: (string | null | undefined)[]): Plays {
  const [plays, setPlays] = useState<Plays>({});
  const asked = [...new Set(links.filter((l): l is string => !!l && /^https?:\/\/\S+\/media\//.test(l)))].sort();
  const key = asked.join('\n');
  useEffect(() => {
    if (!app || asked.length === 0) return;
    let current = true;
    app.callServerTool(withBrand({ name: 'media_play', arguments: { links: asked } }))
      .then((result) => {
        const got = (result as Result).structuredContent?.plays;
        if (current && !(result as Result).isError && got && typeof got === 'object') setPlays(got as Plays);
      })
      .catch(() => undefined);
    return () => { current = false; };
  }, [app, key]);
  return plays;
}

/** Seconds as a clock, such as 0:14. */
export function clock(seconds: number): string {
  const whole = Math.round(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

/**
 * The video a link names, playing on the card: a tile with a play button until tapped, then the
 * phone's own player, inline. Nothing when the card has no signed link for it.
 */
export function Player({ link, label, big = false, open }: {
  link: string;
  /** What the video is, shown under it with its length once known. */
  label: string;
  /** The Reel itself, shown larger than a beat's clip. */
  big?: boolean;
  /** Opens a page outside Claude, which Claude confirms with the person. */
  open(url: string): void;
}) {
  const play = useContext(PlaysContext)[link];
  const video = useRef<HTMLVideoElement>(null);
  const [started, setStarted] = useState(false);
  const [failed, setFailed] = useState(false);
  const [seconds, setSeconds] = useState<number | null>(null);
  if (!play) return null;
  const caption = seconds ? `${label}, ${clock(seconds)}` : label;

  if (failed) {
    return (
      <div className="flex items-center gap-2 rounded-md bg-sunk px-3 py-2">
        <p className="m-0 min-w-0 flex-1 text-sm [overflow-wrap:anywhere]">{caption}</p>
        <Button variant="primary" onClick={() => open(play.watch)}>Watch it</Button>
      </div>
    );
  }

  const start = () => {
    setStarted(true);
    // Called within the tap, so a phone lets it play with its sound.
    void video.current?.play().catch(() => undefined);
  };

  return (
    <figure className="m-0 flex flex-col gap-1.5">
      <div className={`relative aspect-[9/16] overflow-hidden rounded-md bg-[#000] ${big ? 'w-full max-w-[240px]' : 'w-32'}`}>
        <video ref={video} src={`${play.play}#t=0.1`} preload="metadata" playsInline controls={started} aria-label={label}
          onLoadedMetadata={(event) => { const d = event.currentTarget.duration; if (Number.isFinite(d) && d > 0) setSeconds(d); }}
          onError={() => setFailed(true)} className="h-full w-full object-contain" />
        {!started && (
          <button type="button" aria-label={`Play ${label}`} onClick={start}
            className="absolute inset-0 flex cursor-pointer flex-col items-center justify-center gap-2 border-0 bg-[#0005] p-0 text-[#fff]">
            <span aria-hidden="true" className="flex h-12 w-12 items-center justify-center rounded-full bg-[#fffe] pl-1 text-lg text-[#1f1c18]">▶</span>
            {big && <span className="text-xs font-medium">Tap to play here</span>}
          </button>
        )}
      </div>
      <figcaption className="text-xs text-muted [overflow-wrap:anywhere]">{caption}</figcaption>
    </figure>
  );
}
