---
status: "proposed"
kind: "requirement-driven"
date: 2026-12-05
decision-makers: [maintainer]
---

# ADR-0028: Posting stays with the person's own tools, and so does editing when they make a Reel in Edits; CMOKit records what was posted

**Requirements served:** `CNT-14`, `CNT-16`, `CNT-17`, `CNT-18`, `CNT-22`, `CNT-39`.

## Context and Problem Statement

Nothing is posted without a person's approval, nothing is posted automatically and no direct message
is automated (`CNT-16`). Each approved piece is handed off in a form the person's own editing and
posting tools take, or, for a Reel CMOKit makes, as a video made from the person's own clips, and what
was posted, where and when, is recorded so its results can be attributed (`CNT-17`). Who puts a Reel
together, CMOKit or the person in Edits, is the brand's default and each Reel's switch (`CNT-39`);
CMOKit's way is ADR-0060, and this record is the person's way and the posting both share. Music rights and AI disclosure are reminders, not CMOKit's to enforce (`CNT-18`).

Posting through the platforms' APIs is gated. On Instagram, publishing needs
`instagram_business_content_publish` (or `instagram_content_publish`) with Advanced Access, which
needs App Review and, for accounts the app does not own, Business Verification, and only professional
accounts can be published to. On TikTok, "all content posted by unaudited clients will be restricted
to private viewing mode" until the client passes an audit, and an unaudited client can let up to five
users post in 24 hours. Music for businesses is limited on both: TikTok's Commercial Music Library and
Meta's Sound Collection are what a business account may use, and both platforms ask for AI-generated
content to be labelled when posting. On Instagram, a Reel with copyrighted music cannot be boosted,
and licensed music cannot run as a partnership ad, so a piece that may be promoted needs a
royalty-free track.

## Decision Drivers

* A person approves and posts every piece (`CNT-16`).
* The hand-off works with whatever app the person films, edits and posts in, when they make the Reel.
* Music is picked with the person in the brief, from what the account may use, and added in the
  platform's own tools at posting; labels and disclosures are chosen there.
* No platform's review or audit stands between CMOKit and its first customer.

## Considered Options

* A hand-off the person takes to their own apps, and CMOKit records what was posted
* CMOKit posts through the platforms' APIs after the person approves
* CMOKit hands pieces to a scheduling tool through its API
* The person's own scheduler or editor connector, used by their Claude directly, with CMOKit brokering
  nothing

## Decision Outcome

Chosen option: "A hand-off the person takes to their own apps, and CMOKit records what was posted",
because it keeps posting with the person, needs no platform's review,
and works with any app.

> An approved piece is handed off as one card: hook, timed beats, on-screen text, caption with its call
> to action, shot list, its visuals, its tracked link and where to put it (ADR-0031), and the light
> check's reminders (ADR-0033). The brief names the media for each beat and one music track, and every option considered for each
> beat, slide, frame or image is kept on the piece in CMOKit: which the person saw, the one picked and those
> dropped, each with why, never in a file of the skill's own. Every value the person pastes while making and
> posting it (each hook, each screen's text, the script, the cover, the caption, the alt text, the Story
> sticker, the comment word and the track) is saved on the piece as fields beside the brief. Once the piece
> is approved, the make card (ADR-0049) guides the person through making and posting it, worked out from
> those fields: it opens with where to start and lists every step in order, each marked done, now or to
> do, and shows one step at a time: get the clips, put it together, voiceover, add a track (optional, with
> a Skip), each hook's version, post, Story, each with its values to copy and a Done that CMOKit records. The clips step
> lists every beat with how its clip is got (recorded by CMOKit, screen recorded or filmed on the phone,
> the person's own or stock, or a text card made in Edits) and whether it is ready, with a Got it on each
> beat that CMOKit records; the step is done once every beat is ready. On a Reel the person makes in
> Edits (`CNT-39`), they film, edit and post in their own apps, adding that track and choosing labels
> and disclosures there. On a Reel CMOKit makes, the clips step takes uploaded clips (ADR-0059) and
> CMOKit renders the video in place of the put-it-together and hook steps (ADR-0060); the person saves
> it and posts it in Instagram, adding a track and choosing labels and disclosures there, or finishes it
> in Edits, and the post step finds it the same way. Done on the
> card's post step finds the post among the recent posts on the brand's Instagram account (ADR-0045) by the
> caption saved on the piece, and records it with its link, when it went up and its cover, which the card
> then shows with a button to propose its boost; Done is refused until the post is there. With no Instagram
> connected, Done records the piece as posted then. Where no card shows, the skill gives the same steps one
> message at a time and, when the person says it is posted, finds it the same way, or records it with the
> link they give. A post whose caption matches more than one piece is left for the person to say which.
> A beat's media can also be a screen recording of one of CMOKit's own cards, which CMOKit records and
> keeps (ADR-0058); its option holds the clip's link, which the brief card and the make card's clips and
> put-it-together steps open, and a recorded clip counts as ready and is used before anything is picked; the person saves
> it to the phone and puts it together in Edits like any other clip. A person whose Claude already has a scheduling or editing connector of their
> own may ask Claude to pass the card to it; CMOKit is not part of that. CMOKit never posts or schedules
> anything, and sends no direct message on its own: the one it sends is a reply the person taps Send on,
> on the messages card (ADR-0062).

### Consequences

* Good, because no platform's review, audit or policy change can stop the content plugin.
* Good, because music is added and AI labels chosen in the platform's own tools, which know what
  the account may use, so a track the brief names that the account cannot use is swapped there.
* Good, because a post is recorded with its link and its real time, so a boost needs no link from the
  person and results are attributed to the day it went up.
* Bad, because a post is found only if its caption starts as the one saved on the piece, and a Story
  is never found, since an account's posts leave Stories out; those are recorded when the person says
  so.
* Bad, because Instagram may stop serving a cover's address after a while, so an old post's cover
  may not show.
* Bad, because no documented link opens Edits at a given screen, so the card can only say what to tap
  there, on a Reel the person makes in Edits.
* Neutral, because a person who wants scheduling brings their own scheduler.

### Confirmation

Enforced by review: CMOKit has no adapter that posts to a social platform, and its server has no tool
that does; the one tool that sends a direct message, `message_send`, is seen by the messages card alone
(ADR-0062).
`packages/content/test/make.test.ts`: the steps worked out from a piece's fields, in order, the hand-off
values saved and replaced together, and Done on the post step recording the piece as posted once.
`packages/content/test/posted.test.ts`: a post found by its caption and recorded once with its link and
cover, Done refused until it is there, and a post two pieces could be left for the person.

## Pros and Cons of the Options

### A hand-off the person takes to their own apps, and CMOKit records what was posted

* Good, because it meets every driver.
* Bad, because a post is found by its caption, so a caption changed at posting is not found.

### CMOKit posts through the platforms' APIs after the person approves

* Good, because posting and its record would be one step, and nothing would go unrecorded.
* Bad, because Instagram's publishing needs App Review and Business Verification, and TikTok's
  unaudited clients post privately, so nothing posts publicly until both reviews pass.
* Bad, because CMOKit would then answer for each platform's rules on music, labels and disclosure,
  which the person's own app presents at the moment of posting.

### CMOKit hands pieces to a scheduling tool through its API

* Good, because the person sees the week laid out in a familiar calendar.
* Bad, because it picks one scheduling vendor for everyone and puts CMOKit between the person and it.

### The person's own scheduler or editor connector, used by their Claude directly, with CMOKit brokering nothing

* Good, because a person who has one gets scheduling for free.
* Bad, because as the only path it would leave out everyone without one; it is kept as an addition
  to the chosen option.

## More Information

Sources: Meta's [Instagram Platform overview](https://developers.facebook.com/docs/instagram-platform/overview/)
and [content publishing](https://developers.facebook.com/docs/instagram-platform/content-publishing/);
TikTok's [Direct Post reference](https://developers.tiktok.com/doc/content-posting-api-reference-direct-post)
and [content sharing guidelines](https://developers.tiktok.com/doc/content-sharing-guidelines);
TikTok's [Commercial Music Library](https://ads.tiktok.com/help/article/commercial-music-library?lang=en)
and [AI-generated content](https://support.tiktok.com/en/using-tiktok/creating-videos/ai-generated-content);
Meta's [Sound Collection](https://www.facebook.com/sound) and
[labelling of AI content](https://transparency.meta.com/governance/tracking-impact/labeling-ai-content/);
Instagram's [partnership ads](https://creators.instagram.com/earn-money/partnership-ads) and
[Boost your Reels](https://business.instagram.com/blog/boost-instagram-reels) (2022).
TikTok's Direct Post reference and content sharing guidelines were read directly on 2026-11-06. Instagram's
partnership ads and Boost your Reels pages were read on 2026-11-28. The rest were read through
search extracts of the vendors' own pages on 2026-10-30, not fetched directly.

**Reversal cost.** Low: a posting adapter could be added later behind an interface without changing
the hand-off.

## Revisit when

* Most pieces go unrecorded as posted, or are posted under another caption, so attribution suffers.
* A platform lets an app post publicly for its users without a review CMOKit cannot pass.
