---
status: "proposed"
kind: "requirement-driven"
date: 2026-12-06
decision-makers: [maintainer]
---

# ADR-0058: Marketing clips are recorded from a read-only copy of a brand on the local stack, and kept with the piece they are for

**Requirements served:** `CNT-14`, `NFR-07`.

## Context and Problem Statement

CMOKit markets itself with CMOKit, so many of its own Reels show its cards: the brief with its beats,
the make card step by step, a boost being proposed. A beat that shows a card needs a screen recording
of it, at a Reel's 1080 by 1920, showing the brand's own records, not the fictional studio ADR-0057's
flows record. Recording them by hand on a phone means a person scripting the same taps every time a
card changes, and a recording of the live product would show whatever the brand holds that day,
including its people.

ADR-0057 already runs every card in a browser against a local stack with stand-ins for every outside
service, cuts each passing step into its own clip, and the nightly backup (ADR-0030) already reads a
whole brand's records without changing them, and `Customer.restore` loads such a copy into Node's
SQLite. The repository is public: anyone signed in to GitHub can download its workflow artifacts.

## Decision Drivers

* Nothing a recording does may change or lose a production record.
* No person's records leave production, and nothing of the brand's is published on GitHub.
* The clip shows the brand as it is when the clip is asked for, not as it was last night.
* The clip reaches the beat that asked for it, where the person making the Reel finds it on a phone.
* The same stack, host and cutter as ADR-0057, so a card change that breaks a moment fails its pull request.

## Considered Options

* A copy of the brand read at run time, played on CI's local stack, clips kept in a private bucket and linked from the beat
* A demo brand made in production for recording
* Recording the live product with the brand's own sign-in
* Clips uploaded as workflow artifacts or release assets

## Decision Outcome

Chosen option: "A copy of the brand read at run time, played on CI's local stack, clips kept in a
private bucket and linked from the beat", because it records the brand's real records with nothing
written in production but the clip and its link.

> A beat's media option whose `source` is `screen` asks for a moment, as `moment: <name>` or, for a
> moment that shows one piece, `moment: <name> <piece>`. The moments are a catalog in
> `e2e/recorder/` (status, plan, setup, brand, brief, make, boost and boosts), each a card shown alone with
> no host around it, then one `test.step` that is the clip, begun only once the camera holds a frame
> of the card fully drawn, cut from the film with no lead-in, and held until the beat's seconds are up. The
> brief and boosts moments time their moves to the beat before they play (`e2e/recorder/timing.ts`):
> a pan moves at a steady 400 pixels a second for the distance it goes, each other move gets the least
> it needs, the rest goes by shares, and a beat too short for them stops the recording with why, so no
> clip runs over. The
> boosts moment shows made-up boosts the beat keeps as its `example`, saved with the `media` signal
> and never in the repository, for a Reel about what the brand has no records of yet: each for visits
> to the piece's tracked link from the brand's own audience and ad account, part of none of its
> experiments, stored on the runner's
> brand in place of its boosts, with the screen labeled Example throughout and the one the beat is
> about ringed. The Example tag sits on an opaque strip the card scrolls under, and a clip whose last
> screen shows content through the tag or over it stops the recording with why (`e2e/recorder/tag.ts`). Three more (question, ask and answer)
> replay a conversation the beat keeps as its `chat` (its title, the question, the answer and the
> choice tapped), saved with the `media` signal and never in the repository, on a plain chat page
> drawn by the recorder; it shows no other product's screen, so nothing is scripted against one. The
> `stock` moment plays nothing: the run downloads the video files the beat's stock options link to,
> takes the first seconds of each, fills the 1080 by 1920 frame and joins them with ffmpeg. The `record-clips` workflow, started by a
> maintainer on main with a piece's id and, when it is not CMOKit's own, a brand, calls the content
> server's operator path (ADR-0030) for `snapshot`: a copy of the brand's context, proposals, pieces,
> signals, experiments, boosts and visits, and three of its settings, read with the nightly backup's
> own read. It leaves out its users, sign-in links, terms, Instagram sign-in starts, Claude
> connections and invites; keeps each connection as its service and display name only; and gives its
> waitlist as made-up addresses and codes with the true times, so counts and rates read true. The run
> downloads, through the operator path's `media`, the clips the piece's beats link to, loads the copy
> into the local stack with those clips kept there under it so its cards play them, connects stand-ins under the brand's own names, plays each
> asked moment in Chromium at 360 by 640 CSS pixels drawn three times over, films it at 1080 by
> 1920 from the page's own screenshots (Playwright's video keeps a page's CSS size, which leaves the
> screen in a corner of grey), cuts it, and gives each clip to the operator path's `clip`. The server keeps it in the
> private R2 bucket `cmokit-media` at `<brand>/<piece>/<beat>-<moment>.<name>.mp4`, a file of its own for
> each recording, with eight letters and digits of its own as its name, and puts its link,
> `https://app.cmokit.ai/media/<brand>/<piece>/<file>`, on the option that asked for it, as a `media`
> signal by the run, so the change is in the piece's history; a clip no option asked for is not kept.
> The account page serves a clip only to a signed-in user of its brand, as a download, as it serves
> the clips a person uploads (ADR-0059). The make card's
> clips step shows the beat as recorded by CMOKit and ready, with Open, and its put-it-together step
> opens the same clip; a recorded clip is the one the beat uses until another option is picked. A re-run
> records every linked option of the piece again, except a dropped one, each as a new file: only the
> piece's own option moves to it, so another piece that links the earlier recording keeps playing and
> rendering that one, and the piece's video shows as made from an older clip. The earlier recording goes
> once no piece links it, as a replaced upload does (ADR-0059). A tap like Approve during a moment changes only
> the runner's copy. Nothing is uploaded as an artifact; the run's summary says how each beat went.

### Consequences

* Good, because nothing in production is written but one object in the media bucket and one option's link.
* Good, because a clip shows the brand as it is at the run, so moments named during the day are recorded.
* Good, because the clips of every moment, against the demo brand, are recorded on every pull request
  that changes code, so a broken moment fails before a real run.
* Bad, because the copy leaves the content server for a GitHub runner, held only for the run, and the
  run's log shows the brand's records as the moments do.
* Bad, because the stand-ins answer for Instagram, Meta and the event platform, so a moment that shows
  numbers from them shows the stand-ins' own.
* Neutral, because clips are not in the nightly copy (`NFR-07`): running the workflow again makes them.

### Confirmation

`packages/content/test/recorder.test.ts` checks what the copy leaves out, that a copy restores into
another store, that both operator actions answer nothing without the operator token, that a clip is kept only for an option that asked for it and only as an MP4, that the
account page serves a clip only to its brand's users, and that deleting a brand erases its clips. The
`record` workflow plays every moment against the demo brand and fails when a clip does not fill
its 1080 by 1920 frame, and the run keeps no clip that does not.

## Pros and Cons of the Options

### A copy of the brand read at run time, played on CI's local stack, clips kept in a private bucket and linked from the beat

* Good, because it reuses ADR-0057's stack, host and cutter and ADR-0030's backup read and operator path.
* Bad, because a moment that needs a record the copy lacks (a brand change waiting on Approve, a
  posted piece) fails until the brand has one.

### A demo brand made in production for recording

Attractive because the recording would run against the real server.

* Good, because nothing is a stand-in but the outside services.
* Bad, because it writes a brand into production that a mistake could leave behind or confuse with a
  customer, and it would need to be kept in step with the real brand by hand.

### Recording the live product with the brand's own sign-in

* Good, because it is exactly what the person sees.
* Bad, because a recording's taps would approve briefs and propose boosts for real, it would show the
  brand's people, and it needs a Claude session that CI can't drive.

### Clips uploaded as workflow artifacts or release assets

Attractive because ADR-0057 already publishes its clips that way.

* Good, because no bucket or route is needed.
* Bad, because the repository is public, so the brand's records, as the clips show them, would be
  downloadable by anyone signed in to GitHub.

## More Information

**Follow-on obligations.** A new moment is added to `e2e/recorder/catalog.ts` and `moments.ts`, and
plays against the demo brand on pull requests; the chat moments play the demo's made-up chat there, and
`stock`, which needs the beat's own links, is cut only on a real run. A table added to the customer's store is either added
to the copy deliberately or left out of it. Deleting a brand deletes its clips (ADR-0053). How to ask
for and run a moment is in `docs/how-to/record-marketing-clips.md`.

**Reversal cost.** Low: the workflow, `e2e/recorder/`, two operator actions, one route and one bucket.
A clip's link stays on its option as text if the route goes.

Related: ADR-0057 (recorded flows), ADR-0030 (backups and the operator path), ADR-0028 (editing stays
in the person's own tools), ADR-0053 (deleting an account), ADR-0059 (the clips a person uploads, kept
in the same bucket and served the same way).

## Revisit when

A moment needs a record the stand-ins can't fake; clips are wanted for brands other than CMOKit's own
at scale, so a person rather than a maintainer should start the run; or the copy's size makes a
single operator call too slow.
