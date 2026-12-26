---
status: "proposed"
kind: "requirement-driven"
date: 2026-12-05
decision-makers: [maintainer]
---

# ADR-0028: The person posts each piece, from their own tools or by Post now on a Reel CMOKit made, and CMOKit records what was posted

**Requirements served:** `CNT-14`, `CNT-16`, `CNT-17`, `CNT-18`, `CNT-22`, `CNT-39`.

## Context and Problem Statement

Nothing is posted without a person's approval, nothing is posted automatically and no direct message
is automated (`CNT-16`). Each approved piece is handed off in a form the person's own editing and
posting tools take, or, for a Reel CMOKit makes, as a video made from the person's own clips, and what
was posted, where and when, is recorded so its results can be attributed (`CNT-17`). Who puts a Reel
together, CMOKit or the person in Edits, is the brand's default and each Reel's switch (`CNT-39`);
CMOKit's way is ADR-0060, and this record is the person's way and the posting both share. Music rights and AI disclosure are reminders, not CMOKit's to enforce (`CNT-18`).

Posting through the platforms' APIs is gated. On Instagram, publishing needs
`instagram_business_content_publish` (or `instagram_content_publish`), which an account with a role on
the app has at once, and which for any other account needs Advanced Access through App Review and
Business Verification; only professional accounts can be published to, and a Reel is published from a
public link to its video, with no track from Instagram's own library. On TikTok, "all content posted by unaudited clients will be restricted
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
* A Reel CMOKit made goes up without the person moving a file between apps, once they have watched it.
* No platform's review or audit stands between CMOKit and its first customer.

## Considered Options

* A hand-off the person takes to their own apps, and CMOKit records what was posted
* That hand-off, and for a Reel CMOKit made, Post now on the make card, the person's tap that posts it
  through Instagram's API
* CMOKit posts through the platforms' APIs after the person approves
* CMOKit hands pieces to a scheduling tool through its API
* The person's own scheduler or editor connector, used by their Claude directly, with CMOKit brokering
  nothing

## Decision Outcome

Chosen option: "That hand-off, and for a Reel CMOKit made, Post now on the make card, the person's tap
that posts it through Instagram's API", because it keeps posting with the person, works with any app,
and lets a Reel CMOKit made go up in one tap with no review for the brand's own account.

> An approved piece is handed off as one card: hook, timed beats, on-screen text, caption with its call
> to action, shot list, its visuals, its tracked link and where to put it (ADR-0031), and the light
> check's reminders (ADR-0033). The brief names the media for each beat and one music track, and every option considered for each
> beat, slide, frame or image is kept on the piece in CMOKit: which the person saw, the one picked and those
> dropped, each with why, never in a file of the skill's own. Every value the person pastes while making and
> posting it (each hook, each screen's text, the script, the cover, the caption, the alt text, the Story
> sticker, the comment word and the track) is saved on the piece as fields beside the brief. Once the piece
> is approved, the make card (ADR-0049) guides the person through making and posting it, worked out from
> those fields: it heads with the piece's title and where it stands, and lists every step in order, each
> marked done, now or to do, with the step to do now open under its line: get the clips, put it together,
> voiceover, add a track (optional, with a Skip), each hook's version, post, Story, each with its values
> to copy and a Done that CMOKit records; a tap on any step's line opens it. Instagram's API can post a
> new Story but can't reshare a post to one or add a link sticker, so once a Reel's post is on record the
> Story step opens it in Instagram, where Share and the sticker are. The clips step
> lists every beat with how its clip is got (recorded by CMOKit, screen recorded or filmed on the phone,
> the person's own or stock, or a text card made in Edits) and whether it is ready, with a Got it on each
> beat that CMOKit records; the step is done once every beat is ready. On a Reel the person makes in
> Edits (`CNT-39`), they film, edit and post in their own apps, adding that track and choosing labels
> and disclosures there. On a Reel CMOKit makes, the clips step takes uploaded clips (ADR-0059) and
> CMOKit renders the video in place of the put-it-together and hook steps (ADR-0060), with no track step,
> since a track is Instagram's to add. Once it is made, the card plays each hook's video with Post to
> Instagram, Save video, Change and Finish in Edits. Post to Instagram shows the video, the account it
> posts to and that anyone can see it, and the caption, which the person can change there and which stays
> approved; only Post now, the person's tap, posts it. CMOKit then gives Instagram a link to that video
> and the caption through its content publishing API, checks until Instagram has taken the video, and
> publishes it as a Reel, as made and with no track, while the card says it is posting and the person can
> leave; the post is recorded with its link, as Done records one, and a post Instagram refuses shows why
> on the card. Once a posted Reel CMOKit made has a newer video, the card offers Replace on Instagram in
> place of Post to Instagram, since two versions of one Reel split its views: its screen names what the
> Reels it replaces lose (their views, likes, comments, shares and saves, and links to them) and that CMOKit
> keeps their numbers and the tracked link, and only Replace now, the person's tap, replaces them. CMOKit
> posts the new Reel first and, once it is up, reads each replaced Reel's numbers onto the piece and
> deletes it from Instagram (`DELETE /<IG_MEDIA_ID>`, which needs `instagram_manage_contents`; its views,
> reach, shares and saves need `instagram_manage_insights`), so the brand is never left with neither. A
> new Reel Instagram refuses deletes nothing; a Reel Instagram won't delete stays up, and the card says so
> with a button to open it there. A Reel a running or paused boost uses, or a connection without the
> permission to delete, stops the replace before anything is posted. The piece keeps every post, and its
> newest one not replaced is the one the card opens, the Story step shares and a boost runs. To add a track or choose labels in Instagram, the person saves the video and posts it there,
> or finishes it in Edits, and Done on the post step finds it the same way. Posting needs
> `instagram_content_publish` on the brand's Instagram connection. Done on the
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
> own may ask Claude to pass the card to it; CMOKit is not part of that. CMOKit posts nothing but a Reel
> it made, on the person's tap of Post now or Replace now, deletes nothing but the Reels a replace takes
> down, schedules nothing, and sends no direct message on its own:
> the one it sends is a reply the person taps Send on, on the messages card (ADR-0062).

### Consequences

* Good, because no platform's review, audit or policy change can stop the content plugin: Post now is
  one more way to post a Reel CMOKit made, beside saving it and posting it from Instagram.
* Good, because a Reel CMOKit made goes up from the card it was watched on, in one tap, and is recorded
  with its link at once.
* Bad, because a Reel posted with Post now has no track from Instagram's library; for one, the person
  posts it from Instagram or Edits.
* Bad, because before a brand whose account has no role on the Meta app can use Post now, the app needs
  Advanced Access to `instagram_content_publish` through App Review.
* Good, because music is added and AI labels chosen in the platform's own tools, which know what
  the account may use, so a track the brief names that the account cannot use is swapped there.
* Good, because a re-made Reel replaces the one posted, so its views aren't split between two versions.
* Bad, because a replaced Reel's likes, comments and links are lost on Instagram; the screen before
  Replace now names them, and CMOKit keeps its numbers.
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

Enforced by review: the one tool that posts, `piece_post`, is seen by the make card alone and posts only
a Reel CMOKit made, approved and unchanged since; the one tool that sends a direct message,
`message_send`, is seen by the messages card alone (ADR-0062).
`packages/content/test/posting.test.ts`: Post now publishing the video made for the hook with the
caption, waiting until Instagram has taken it, recording the post once; refused when Instagram is not
connected, the hook has no video or the clips changed since it was made; Instagram's refusal shown on
the card; and a caption changed on the card keeping the piece approved.
`packages/content/test/make.test.ts`: the steps worked out from a piece's fields, in order, the hand-off
values saved and replaced together, and Done on the post step recording the piece as posted once.
`packages/content/test/posted.test.ts`: a post found by its caption and recorded once with its link and
cover, Done refused until it is there, and a post two pieces could be left for the person.

## Pros and Cons of the Options

### A hand-off the person takes to their own apps, and CMOKit records what was posted

* Good, because it keeps posting with the person and works with any app.
* Bad, because a Reel CMOKit made must be saved and moved to Instagram to post it.
* Bad, because a post is found by its caption, so a caption changed at posting is not found.

### That hand-off, and for a Reel CMOKit made, Post now on the make card, the person's tap that posts it through Instagram's API

* Good, because it meets every driver.
* Bad, because a Reel posted this way carries no track from Instagram's library.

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
