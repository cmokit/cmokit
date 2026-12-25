---
status: "proposed"
kind: "requirement-driven"
date: 2026-12-06
decision-makers: [maintainer]
---

# ADR-0059: A person's clips and voiceover are uploaded in parts on the account page, and kept with the piece they are for

**Requirements served:** `CNT-17`, `CNT-22`, `CNT-38`.

## Context and Problem Statement

A Reel's beats need clips only the person can make: their face, their hands, their product, a screen
recording on their own phone. Today the make card tells them to get each one onto their phone and tap
Got it, so CMOKit never sees the clips, and a Reel CMOKit puts together on the server (the next step of
the marketing associate plan) has nothing to put together. Claude's chat takes small attachments only,
and a minute of 4K from an iPhone is several hundred megabytes. ADR-0058 already keeps clips CMOKit
records in the private bucket `cmokit-media`, linked from the beat they are for and served only to the
brand's users, and the account page (ADR-0041, ADR-0051) is where a person is already signed in on
their phone. A request to a Worker carries at most 100 MB.

## Decision Drivers

* A clip of any length a phone takes goes up from the phone, with no app to install.
* Nothing but the brand's own users sends or sees its clips.
* An upload lands on its beat at once, where the make card and a later render find it.
* No new secret, service or bucket.
* A dropped connection loses one part, not the whole clip.

## Considered Options

* Uploads in parts through the account page's Worker into the media bucket, on a page the make card links
* Presigned URLs to R2, the browser sending straight to the bucket
* Attachments in Claude's chat, saved by the skill
* A shared cloud folder the person drops clips into

## Decision Outcome

Chosen option: "Uploads in parts through the account page's Worker into the media bucket, on a page
the make card links", because it needs nothing but the binding the server already has, and goes past a
request's size limit.

> `piece_make` and `piece_step` give the make card the page's link,
> `https://app.cmokit.ai/upload?b=<brand>&p=<piece>`, which the clips step opens and the voice step
> opens until a recording is kept; each beat on the clips step links the page at its own card
> (`&beat=<n>`), and the voice step at the voiceover's (`&step=voice`). The page is a row of cards the
> person swipes or steps through with Back and Next, in any order: one for each beat but a text card,
> then, for a Reel, the voiceover. Over them, "Beat N of M" and a bar with a segment for each card,
> filled once it has its clip or recording, and tapped to jump there. A beat's card has what it shows,
> one instruction for getting its clip (the beat's recording steps, `shot`, written by the skill with
> the brief, or else a line for how its clip is got), one upload button, a preview of the clip just
> sent, and for a screen recording how to make one on an iPhone; the first card says to turn on Do Not
> Disturb when any beat is a screen recording. The voiceover's card opens on the whole script to read through,
> with a file chooser for a recording made elsewhere. Its Teleprompter switch, on a Reel whose every
> beat has a spoken line and its seconds, is paced to the beats: it shows the line to say now in a
> reading band with a bar for the time it has left, the whole line always, the band growing to hold it however long it runs past its beat's time, the line before and the line after it dimmed,
> Beat N of M with the beat's seconds, and a bar of the beats in their lengths filling as they pass, so
> each line is read in the time its beat has. On any other script it shows the script a few lines at a
> time, scrolling through a reading band at a steady pace, 150 words a minute at 100%, so its last line
> reaches the band as its last word is read. Either way it stands still at the start until the person presses Play,
> which counts down 3, 2, 1 over the text, saying Starting in N, with Cancel in Play's place, and under it Start over,
> Back (to the start of the beat, or within a second and a half of its start to the beat before; a
> line back on a scrolling script), Play or Pause, and Next (the next beat, or a line on) move it, and
> a tap on a beat in the bar goes to that beat. A tap anywhere on the text pauses it while it runs,
> said under it as Tap the text to pause, and paused under way the text dims with Paused. Tap to play.,
> which a tap carries on from, as Play does. Under the controls a Speed slider, from Slower to Faster,
> 75% to 125% of that pace in steps of 5%, sets how fast it goes while the person practices (with
> pause), so they find their own cadence, and a Text size slider, from Smaller to Larger, 75% to 150%
> of the text's usual size in steps of 5%, sets how large it reads; the band grows with the text, so
> the line to say now still shows whole, and the size holds for the take.
> Practice records nothing; when it ends, Record the voiceover asks for the microphone, counts down
> 3, 2, 1, and records (`MediaRecorder`, a phone's own `audio/mp4` first) while the teleprompter
> follows the beats or scrolls at the speed practiced; Pause holds the take and the teleprompter
> together, showing Paused and the take's time, Resume carries both on, a tap on the text does the
> same as Pause and Resume, and Stop recording ends it; the
> take is listened back before it is saved.
> A take read to the beats keeps when each beat's line came to the band, which shows under its player
> as Where each beat starts, a bar of the beats with each one's number and time, and is sent with the
> take, kept with the voiceover, for the video to cut each beat where its line was read (ADR-0060);
> a recording chosen as a file has none. A take is gathered
> whole when it stops, with no timeslice, since WebKit can drop a recording's end when it stops during
> a timeslice; each take records afresh, as many as the person likes. A take that failed, holds
> nothing or won't play back is not kept and the card says so; one the microphone cut short is kept
> and says it ends early. The card shown is kept in the page's link, so a reload comes back to it; a link with no
> card opens on the first beat still without a clip. When every card is ready the page says to go back
> to Claude. Edit the text, on every beat's card, changes its on-screen text, and Edit the script, on
> the voiceover's, changes the script (`POST /upload/text`), on an approved piece only. Saving it is the
> person's approval of the brief with that change (CNT-34): the piece stays approved, by them, and the
> edit and the approval are kept as an `edited` and an `approved` signal. Empty text takes a beat's
> on-screen text away; the script can't be empty. Ask Claude, on every card, takes what is on the person's mind and keeps it on the piece as
> `left`, with the card, who and when (`POST /upload/ask`); a later question replaces it. `piece_make`
> gives it with a link back to that card, the status card puts it first, and Claude answers it in any
> chat, ends with that link, and saves `answered`, which clears it. Coming back to the page, it reads
> the piece again (`GET /upload/view`) and shows what changed. Opened signed out, it is kept
> in the connect cookie and signing in comes back to it; opened by someone who is not a user of the
> brand, it goes to their own account. A file goes up in four calls from the page's own origin, each
> answered in JSON: `start` checks the person, the piece, the beat or voiceover, the file's type and
> its size (a clip up to 1 GB as MP4, MOV or WebM; a voiceover up to 100 MB), and starts an R2
> multipart upload at `<brand>/<piece>/up-<beat>-<name>.<ending>` or `voice-<name>.<ending>`, the name
> eight letters and digits of its own; `part` sends one 10 MiB part, tried up to three times;
> `done` completes it and records it; `abort` drops an upload left unfinished. A clip becomes the
> beat's picked option, `source: own`, as a `media` signal by the person, so the piece keeps its
> approval and history and the make card shows the beat uploaded and ready; the pick before stays an
> option, an earlier upload is replaced and its file deleted once no piece of the brand links it, as
> the Reels of an experiment share the clips they have in common. A voiceover is kept on the piece as
> `voice`, its takes, each with who recorded it and when, as a `media` signal, and its file the same
> way; where it is put together beat by beat, the card records a beat at a time and takes another
> Reel's recording of the same lines (ADR-0091). Files are served as ADR-0058's clips are:
> only to a signed-in user of the brand, as downloads, with the type they were kept as. A rejected
> piece takes no uploads.

### Consequences

* Good, because a clip of any size a phone takes reaches the beat it is for, from the phone, in a page.
* Good, because a server render can read every beat's clip and the voiceover from one bucket.
* Good, because nothing new is configured: the media binding, the session and the Origin check exist.
* Bad, because every byte passes through the Worker, which counts against its requests and time; at
  10 MiB a part, a 1 GB clip is about a hundred requests.
* Bad, because the page can't resume an upload after it is closed or reloaded: the person chooses the
  file again.
* Neutral, because each upload is copied once to the nightly backup's bucket (`NFR-07`, ADR-0087),
  unlike ADR-0058's clips, and deleting a brand deletes them with its clips (ADR-0053).

### Confirmation

`packages/content/test/upload.test.ts` checks how an upload is named and typed, that a beat's recording
steps are saved with its media and keep the approval, that the page opens on the card its link names,
that text edited and saved on the page changes the piece and approves it as it then reads, that a
question left on the page waits on the piece with a link back to its card until answered, that a
clip becomes its beat's pick and keeps the piece's approval, that a new upload replaces the last and
deletes its file once no piece links it, that a Reel alone takes a voiceover, that the page and its calls answer only the
brand's users from the page's origin, that a clip goes up in parts and comes back with its type, and
that an unfinished upload is dropped. `packages/content/test/migrations.test.ts` checks that pieces
kept before have no voiceover and no question waiting. `packages/content/test/teleprompter.test.ts`
checks that the teleprompter's pace follows its speed and stops at the script's end, that the speed
stays within its range on a step, that the text size stays within its range on a step and scales
the text from its usual size, that a tap on the text pauses what runs and plays what is paused, but
not while counting down, that paced to the beats it shows each line for its beat's time, in
order, with each beat's share of the bar, each beat stretched or shrunk by the speed, that Back, Next and a tap on a beat go where they say and a take's time leaves out its pauses, and that a
take's starts give each beat its time and share of the take,
`packages/content/test/prompter-band.test.ts` that the band shows a beat's whole line, never cut to a fixed height, however short its beat, at any text size, that only practice makes the bar's beats buttons, that counting down shows the number left with Starting in N, and that the text is a button that pauses or plays, with Tap the text to pause under it while it runs and Paused. Tap to play. once paused under way,
`packages/content/test/take-starts.test.ts` that a take's starts are kept with the voiceover only
as one a beat in order, `packages/content/test/upload.test.ts` that the beats are given only when every one has a
line and its seconds,
`packages/content/test/recording.test.ts` that a take is recorded in the best type the browser makes
and is kept, kept as cut short, or dropped with its reason by how it ended, and
`e2e/upload.spec.ts` practices a script on it.

## Pros and Cons of the Options

### Uploads in parts through the account page's Worker into the media bucket, on a page the make card links

* Good, because it reuses ADR-0058's bucket, routes and serving, and ADR-0041's sign-in.
* Bad, because the Worker carries the bytes.

### Presigned URLs to R2, the browser sending straight to the bucket

Attractive because the bytes skip the Worker.

* Good, because a part's time and size count only against R2.
* Bad, because it needs an R2 API token kept as a secret, CORS on the bucket, and the S3 API's
  signing in the Worker, for a saving that matters only at volumes CMOKit does not have.

### Attachments in Claude's chat, saved by the skill

* Good, because the person never leaves Claude.
* Bad, because a chat's attachments are far smaller than a phone's clips, and the skill has no way to
  send a file's bytes to CMOKit's tools.

### A shared cloud folder the person drops clips into

* Good, because phones already upload to one.
* Bad, because it needs a connection to each person's cloud, and a clip in a folder is not on its beat
  until something reads it there and guesses which beat it is for.

## More Information

**Follow-on obligations.** A Reel rendered on the server reads the beats' picked clips and the
voiceover from here. A new kind of file a phone makes is added to `media.ts`'s types and endings. The
page is mobile first and opens from the make card on a phone.

**Reversal cost.** Low: one page, four calls, one field on the piece and one migration. Links stay on
their options as text if the route goes.

Related: ADR-0058 (clips CMOKit records), ADR-0041 and ADR-0051 (the account page), ADR-0049 (the make
card), ADR-0028 (editing stays in the person's own tools), ADR-0053 (deleting an account).

## Revisit when

Uploads are big or many enough that the Worker's requests or time cost more than presigned URLs would;
people ask to resume an upload after leaving the page; or a phone's camera makes a type the page
refuses.
