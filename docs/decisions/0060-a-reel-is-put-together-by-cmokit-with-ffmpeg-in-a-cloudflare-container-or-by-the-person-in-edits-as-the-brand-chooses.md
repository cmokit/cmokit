---
status: "proposed"
kind: "requirement-driven"
date: 2026-12-06
decision-makers: [maintainer]
---

# ADR-0060: A Reel is put together by CMOKit, with FFmpeg in a Cloudflare Container, or by the person in Edits, as the brand chooses

**Requirements served:** `CNT-17`, `CNT-38`, `CNT-39`.

## Context and Problem Statement

Putting a Reel together in Edits is the step people stall on: every beat's clip in order, each trimmed,
each screen's text typed in, the voiceover laid under it, once for each hook. Since ADR-0059 the clips
and the voiceover are on CMOKit, beside the brief that says each beat's length and text, so CMOKit can
make the video itself. Some people still want to make it themselves.
So who puts a Reel together is a choice: a default for the brand, and a switch on each Reel (`CNT-39`).
A Worker can't run FFmpeg; its memory and time are far below what a minute of 1080p video needs.
Cloudflare Containers run an image beside a Worker, started through a Durable Object, on the account
CMOKit already deploys to.

## Decision Drivers

- The person goes from uploaded clips to a video they can post with one tap, on their phone.
- The person who wants to make it in Edits keeps today's steps, and can switch either way on any Reel.
- No new vendor, secret or account: the render runs where the rest of CMOKit runs.
- The video is what the brief says: the beats in order, at their lengths, with their text, one version
  for each hook.
- No data is lost: an earlier video stays until a new one is made.

## Considered Options

- FFmpeg in a Cloudflare Container, run by the brand's Durable Object, the video kept in the media bucket
- A video API vendor (such as Shotstack or Creatomate) rendering from a JSON timeline
- FFmpeg compiled to WebAssembly, in the Worker or in the person's browser
- The person always makes it in Edits, as today

## Decision Outcome

Chosen option: "FFmpeg in a Cloudflare Container, run by the brand's Durable Object, the video kept in
the media bucket", because it needs no vendor or secret, runs the standard tool for the job, and keeps
clips and videos in the bucket ADR-0058 and ADR-0059 already use.

> Each brand keeps who makes its Reels, `cmokit` or `edits`, in its settings, read and set by
> `brand_maker`; the skill asks once at setup, and unset means CMOKit wherever the server renders.
> Each approved Reel may override it, set by `piece_maker` or the make card's switch at the top ("Make
> this one in Edits", "Have CMOKit make this one"); the switch keeps uploaded clips either way, and a
> `made` signal records it. On CMOKit's way the make card's steps are: upload your clips, record the
> voiceover, make the video, post, Story; a track is Instagram's to add. Got it is not offered on a beat, which
> needs a clip kept by CMOKit (uploaded, recorded, or a text card). Once every beat's clip is there and
> the voiceover is recorded or its step tapped Done, approving the brief on the brief card, Make it (or
> `piece_render`) queues a render on the piece, unless a video of the brief as it stands is made or
> being made, and sets the brand's Durable Object alarm. A render reads only files kept under its own
> brand: one whose clip or voiceover names another brand's file is refused when asked for and fails
> when it runs. The alarm renders each queued piece: for each hook,
> one job of the beats' clips, the voiceover and each line of on-screen text as files, every file and the
> render itself sent to the same one of five `Renderer` containers (`standard-4`, no internet, asleep after
> two idle minutes), chosen from the job's id, since each container keeps its own files. The container
> first measures the job's files (each clip's length, and where the voiceover is silent, by FFmpeg's
> `silencedetect`, and, for a voiceover joined from takes, each take's loudness and noise floor, as
> ADR-0091 joins them), then runs FFmpeg on them and streams back a 1080 by 1920, 30 fps, H.264 and AAC MP4.
> From the measures (`pace.ts`), the voiceover's silence before the first word and after the last is
> cut to a tenth of a second and any pause longer than 0.4 seconds to a fifth; each cut between beats
> aims where the take says the next beat's line came to the teleprompter (ADR-0059), in the trimmed
> voice's time, or, for a recording with no such starts, at the beats' planned seconds scaled to the
> trimmed voice, and moves to the pause nearest that aim; the last beat holds 0.6 seconds after the
> last word. Each beat is split into shots of at most 2.5 seconds, every
> other one zoomed in 8%, so the picture changes as Reels' does. That is the brief's tight cut, its
> default; a brief may say natural instead, which keeps the voice's pauses as recorded and plays each
> beat as one shot with no zoom, and the skill says natural only when the person asks. The brief card
> shows a Reel CMOKit makes as "How this Reel is cut", Tight or Natural, with its beats drawn as the
> shots the cut gives them, worked out by the same measures, and the person changes it on the card's
> change form, as a change that waits for their Approve (CNT-34); a clip longer than its beat is sped up
> to fit, at most twice as fast, and one shorter plays at no less than three-quarter speed and loops
> rather than freezing; a beat with text shows its text
> on a dark band just below the top seventh of the frame, which Instagram covers, and its clip fitted
> whole below it, so the text never covers the clip; a clip with no text fills the frame; a text card is
> a dark screen with its text centred; the text is drawn in Inter Bold; beat 1 shows the hook's text; the voiceover
> runs under the whole Reel, or silence; there is no music. Each video is kept in the media bucket at
> `<brand>/<piece>/render-<hook>-<name>.mp4` and served like the clips, and the videos before it are
> kept until every link given out to them has lapsed (ADR-0061), then deleted at a later render. A
> render the person asks Claude for in the chat is made again even with nothing changed, as after the
> renderer itself was fixed, while the make card's own Make it, a tap from a card that can be behind
> what is there now, makes none with nothing changed since the video was made. CMOKit tells the card's
> calls from Claude's: a tap reaches it at the card's address, and a call the card asks Claude to make
> carries the card's mark (ADR-0049, ADR-0081). The render keeps a fingerprint of what it was made from, so a
> change to the brief or a clip shows the video as out of date and Make it again. A render still running
> after twenty minutes is run again, and one that fails says why in plain words, with what to do: a
> clip, by its beat, or the voiceover that could not be read, with Upload a new one or Record again to
> that clip's or the voiceover's own card on the upload page; the video maker not answering; running too
> long; or, for anything else, to ask Claude, as what the renderer said is kept for Claude and never
> shown on the card. A clip on CMOKit and a recorded voiceover can each be redone from their steps the
> same way. Approving the brief turns the brief card into the make card (ADR-0049), so the person sees
> the video being made there: while it is queued or rendering, the card's badge says so, the render step
> says it shows on the card when ready and that the person can leave, and lists what comes next; the card
> reads the piece again every few seconds while it is made, and whenever it is shown again. Once made, the
> card plays each hook's video with Post to Instagram (ADR-0028), Save video, Change and Finish in Edits,
> three steps to add the video there. Change lists each beat's on-screen text and clip and the
> voiceover, each with the upload page's card that changes it (ADR-0059), and Make it again once any
> changed. On the person's way the make card is ADR-0049's, unchanged. Saved and posted in Instagram, or
> finished in Edits, the post is found by its caption (ADR-0028).

### Consequences

- Good, because a person with clips uploaded is one tap from a Reel to post, with a version for each hook.
- Good, because FFmpeg's filters, which the arguments are written for, run the same in a test on a
  laptop, in CI's container and in Cloudflare's.
- Good, because no text is ever written into FFmpeg's arguments; each line is a file it reads.
- Bad, because Containers need the Workers Paid plan, and the deploy builds the image with Docker.
- Bad, because the clips' own sound is dropped; only the voiceover is heard.
- Good, because the Reel runs as long as the voiceover with its pauses cut, and each beat lands on a
  pause in the speech, so the cuts follow what is said.
- Bad, because a beat uses its clip from the start, so the person trims a clip before uploading it if
  the part they want is later; and HDR clips from an iPhone are not tone mapped, so they may look flat.
- Bad, because a voiceover with background noise above -35 dB shows no pauses, so it is used whole and
  the beats keep their planned shares of it.
- Bad, because every byte of a clip passes from the bucket through the Durable Object to the container.
- Neutral, because FFmpeg is built with libx264, which is GPL; it runs as a separate program on
  CMOKit's own servers and is not distributed.

### Confirmation

`packages/content/test/pace.test.ts` checks, against generated takes, beats and clips, that silences
are read, long pauses cut, beats cut at pauses and fitted to the voice, shots split, and clips sped up
or looped within their limits, and that a natural cut keeps the pauses and one shot a beat.
`packages/content/test/take-starts.test.ts` checks that each cut goes to the pause nearest where the
next beat's line was read, or to where it was read with no pause near, and that the video follows a
take's starts only with one a beat. `packages/content/test/reel-cut.test.ts` checks the brief's cut, its section and choice on the brief
card, the person's pick waiting for Approve and kept when the brief is saved again, and the video made
as the brief says. `packages/content/test/render.test.ts` checks the text wrapping, where
each beat's text and clip go (worked out and, where FFmpeg is installed, rendered), FFmpeg's arguments
with their shots, speeds and the voice's cuts, the container measuring a job's files and refusing a
bad name, a large video
kept in parts, the brand's default and a Reel's switch, that a server with no renderer makes every
Reel in Edits, that a render waits for the voiceover, makes one video for each hook from the right
files, shows out of date after a change, makes no video again from the card when nothing changed but makes
it again when asked for in the chat, keeps the videos before it until their links lapse and then deletes them, that a failed render says why
and a stuck one runs again, and, where FFmpeg is installed or a renderer is given by `RENDERER_URL`, a
real render checked by `ffprobe` as 1080 by 1920 H.264 with AAC. CI builds the renderer's image, runs
it, and runs that test against it. `e2e/render.spec.ts` checks the make card's switch, Make it, the card
checking on its own until the video is made, Save video, Finish in Edits, Change, and Post to Instagram
with its caption changed. `packages/content/test/migrations.test.ts` checks that pieces kept
before have neither.

## Pros and Cons of the Options

### FFmpeg in a Cloudflare Container, run by the brand's Durable Object, the video kept in the media bucket

- Good, because it meets every driver.
- Bad, because Containers are newer than the rest of the stack, and the image is built at deploy.

### A video API vendor (such as Shotstack or Creatomate) rendering from a JSON timeline

Attractive because nothing runs on CMOKit's side.

- Good, because templates, fonts and transitions come ready.
- Bad, because it is a new vendor, a new secret and a per-minute charge, and the clips must be
  reachable from the vendor's servers, which the private bucket does not allow.

### FFmpeg compiled to WebAssembly, in the Worker or in the person's browser

- Good, because nothing new is deployed.
- Bad, because a Worker's memory and time can't render a minute of 1080p, and a phone's browser would
  have to download every clip and keep the page open while it renders.

### The person always makes it in Edits, as today

- Good, because nothing is built.
- Bad, because it keeps the step people stall on; it stays as the choice for those who want it.

## More Information

**Follow-on obligations.** Music on a Reel CMOKit makes comes with "Post from the make card", the next
step of the marketing associate plan. A Reel's other kinds (carousel, photo, Story) are not rendered.
The deploy token needs the permission to push the image and manage the containers.

**Reversal cost.** Low: the switch already falls back to Edits where no renderer is bound, so
unbinding it leaves every Reel on the person's way, with the videos made kept in the bucket.

Sources: `@cloudflare/containers` 0.3.7's README and Wrangler's configuration schema, as installed
(sleep after idle, `enableInternet`, `instance_type` and `max_instances`); FFmpeg's own filter
documentation for `scale`, `crop`, `tpad`, `drawtext` and `concat`, checked by running them.

Related: ADR-0028 (posting, and editing on the person's way), ADR-0049 (the make card), ADR-0058
(clips CMOKit records), ADR-0059 (uploads).

## Revisit when

Renders queue for longer than people will wait; people ask for a part of a clip other than its start,
its own sound, or transitions; or a video API becomes cheaper than running the containers.
