---
status: "proposed"
kind: "requirement-driven"
date: 2026-12-07
decision-makers: [maintainer]
---

# ADR-0061: A kept video plays on the card that shows it, from a link CMOKit signs for a few hours

**Requirements served:** `CNT-17`, `CNT-39`, `CNT-40`.

## Context and Problem Statement

The cards ask the person to look at what CMOKit made before they approve or post it: each beat's clip
on the make and brief cards, the week's briefs on the plan card, and the Reel CMOKit renders
(ADR-0060). Until now each showed only a button that opened the file's `/media/` link on the account
page. That link needs the account page's sign-in cookie, which never reaches a card: a card runs in a
sandboxed frame on another origin, and on a phone the link opens in a browser with no session either.
The route also sent each file as a download, with no byte ranges, which a phone's player needs to start
a video. So on a phone the person could not watch anything they were asked to approve, and took it on
trust (`CNT-40`).

## Decision Drivers

* A video the person is asked to look at plays on the card itself, on their phone, with one tap.
* Where a card can't play it, one tap opens a page that plays it at once, with no sign-in.
* A kept file stays readable by the brand's users alone; a link that works without a sign-in names one
  file, can't be altered to reach another, and stops working on its own.
* No new secret, vendor or storage: the files stay in the media bucket ADR-0059 and ADR-0060 use.
* A phone's player starts before the whole file loads, so the file is served in byte ranges.

## Considered Options

* Signed play links: a card-only tool signs each kept video's link for six hours, and the account page
  serves the signed link in byte ranges, inline, with a watch page beside it
* A public link for each file, unguessable, that never expires
* The card fetches the file through a tool call and plays it from memory
* Keep opening the `/media/` link, and ask the person to sign in on their phone first

## Decision Outcome

Chosen option: "Signed play links", because it plays the file where the person already is, keeps it
private to the brand, and needs nothing but the key CMOKit already has.

> Every answer CMOKit's tools give that names a `/media/` link carries, under `plays`, the signed links
> for each, and tells the model to hand the person a watch link, never a `/media/` one, which asks them to
> sign in; the answer still names each file by its `/media/` link, which is what a save keeps. The make,
> brief and plan cards play from those, and call `media_play`, a tool only cards see, with the brand named
> as every call names it, only for a link the answer they hold lacks. For each link on the account page's
> own origin, in the brand, to a video (`.mp4`, `.mov` or `.webm`), signing gives two links: `/play/<brand>/<piece>/<file>` and `/watch/<brand>/<piece>/<file>`, each with an expiry six
> hours on and an HMAC-SHA256 of the file's key and that expiry. The HMAC key is derived by HKDF from
> `CREDENTIAL_KEY`, with its own label, so no secret is added. `/play/` serves the file inline, in byte
> ranges (206, and 416 for a range past its end), to any origin, and as a download with `dl=1`; a link
> altered, expired, for another file or to a file deleted since is refused. `/watch/` is a page with no
> script that plays the file at once, and a Save video link; once expired, or once the file is no
> longer kept, it says to open the card in Claude again, rather than showing a player with nothing to
> play. A video a later render replaced is kept until every link given out to it has lapsed. Each card's resource policy lets it load media from the account page's origin. On the
> card each video is a 9:16 tile with a play button; a tap plays it inline, with the phone's own
> controls, and its length is shown under it. On a brief, on the brief and plan cards, the beats' clips
> sit in a row of smaller tiles right under the script, above Details, so the person sees them before they
> approve; a clip kept elsewhere opens with a tap, a beat with no clip yet shows an empty tile, and the
> row shows only once a beat has a clip.
> A clip that has a player keeps its button, now Save video,
> and the Reel keeps Save video, so either still saves to the phone. A video the card can't play shows
> Watch it, which opens the watch page.

### Consequences

* Good, because the person watches each clip and the Reel on the card they approve it on.
* Good, because a link names one file and lapses on its own; nothing kept is made public.
* Good, because `/media/` is unchanged: still signed in, still a download, for the account page and the
  upload page.
* Bad, because anyone the person forwards a play link to can watch that one file until it lapses.
* Bad, because a card left open longer than six hours shows players whose links have lapsed, until the
  card is opened again.
* Good, because a card plays what its answer carries with no call of its own, so a host that refuses a
  card's call, or a chat whose tool list predates `media_play`, still plays it.
* Bad, because a model can forward a watch link, which plays without a sign-in until it lapses.
* Neutral, because `media_play` names the make card's resource, as every tool here names one, and the
  brief and plan cards call it too; the MCP Apps extension scopes a tool marked for apps to its server,
  not to one card.

### Confirmation

`packages/content/test/play.test.ts` checks signing and lapse, the byte ranges, that the account page
serves a signed link inline and in ranges and refuses one forged, altered, unsigned, for another brand
or to a file since deleted, the watch page with and without a live link, that `media_play` is seen by
cards alone and signs only its brand's videos, that a brief's answer carries the signed links of the
kept clips its beats use and tells the model to give the watch link, an answer with none carries none, and that the make, brief and plan cards' resource policy
lets them load media from the account page. `e2e/render.spec.ts` taps a clip's and the Reel's play
button on the make card and waits until each is playing. `e2e/brief.spec.ts` plays a beat's clip from the
row under the script on the brief card.

## Pros and Cons of the Options

### Signed play links

* Good, because it meets every driver.
* Bad, because a link can be forwarded while it lasts.

### A public link for each file, unguessable, that never expires

Attractive because it is the simplest: no signing, and a link never lapses.

* Good, because a card or a phone plays it with no tool call.
* Bad, because a link that leaks, in a forwarded message or a log, shows the file to anyone, forever,
  and the bucket's files are meant for the brand's users alone (`CNT-38`).

### The card fetches the file through a tool call and plays it from memory

* Good, because the file never has a link outside the signed-in tool call.
* Bad, because a tool call carries the whole file as text, a clip up to 1 GB is far past what a call
  or a card's memory holds, and the player can't start until all of it has arrived.

### Keep opening the `/media/` link, and ask the person to sign in on their phone first

* Good, because nothing is built.
* Bad, because it is the step that failed: the card can't play it, and the person leaves Claude, signs
  in, and comes back, for every clip.

## More Information

**Follow-on obligations.** A new card that shows a kept video keeps the `plays` of each answer it gets,
falls back to `media_play`, and is added to the cards whose resource policy allows the account page's
media. Rotating `CREDENTIAL_KEY` lapses every
play link at once, which only means opening the card again.

**Reversal cost.** Low: removing the tool and the two routes leaves each card's Save video and Open
buttons as they were.

Sources: RFC 9110 on range requests and `416`; RFC 5869 (HKDF); the MCP Apps extension's `_meta.ui.csp`
`resourceDomains`, as installed.

Related: ADR-0059 (uploads), ADR-0060 (the Reel CMOKit makes).

## Revisit when

People forward play links to others as a way to share drafts, a host stops letting one card call
another card's tools, or cards need to play a file longer than six hours after they open.
