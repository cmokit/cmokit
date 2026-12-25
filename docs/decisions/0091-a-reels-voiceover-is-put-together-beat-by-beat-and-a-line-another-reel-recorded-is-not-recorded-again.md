---
status: "proposed"
kind: "requirement-driven"
date: 2026-12-25
decision-makers: [maintainer]
---

# ADR-0091: A Reel's voiceover is put together beat by beat, and a line another Reel recorded is not recorded again

**Requirements served:** `CNT-38`, `CNT-39`.

## Context and Problem Statement

A Reel's voiceover was one recording (ADR-0059), and CMOKit cut the video's beats to it (ADR-0060). An
experiment's Reels often differ in one beat only, such as the hook, and say the rest word for word. Each
still had to be recorded whole, and a changed line asked for the whole voiceover again, though the
brief and the make card spoke as if only the changed beat needed it. Recording the same lines again
costs the person time, and makes each Reel of a test sound a little different where the test means
to hold everything but one beat the same.

## Decision Drivers

- A test holds every beat but the one it tests the same, the voice included.
- The person records only what is new, a beat at a time, on their phone.
- Joined takes sound like one recording: as loud as each other, in the same room, with no cut heard.
- A voiceover kept before keeps everything it had: its file, who, when, its starts and its script.
- No new service: the join runs in the renderer CMOKit already has, with FFmpeg.

## Considered Options

- A voiceover of takes, each giving some beats, joined in a pause when the video is made
- A voiceover of takes, joined into one file on the person's phone before it is sent
- One recording, and an experiment's Reels recorded together in one session

## Decision Outcome

Chosen option: "A voiceover of takes, each giving some beats, joined in a pause when the video is
made", because each take stays as it was recorded, a beat can be recorded again without touching the
rest, and the join is worked out from what the renderer measures of each take, where it can be tested.

> A Reel's voiceover is its takes, oldest first. A take keeps its file, who saved it and when, the
> beats it gives, where each of their lines came to the teleprompter's band, and the lines as read; a
> take of the whole script, as one kept before, keeps the script. The newest take that gives a beat is
> the one heard, and a newer take of the whole script gives every beat. A take no beat uses any more is
> dropped, and its file deleted once no piece links it.
>
> Where every beat has a spoken line and seconds and CMOKit makes the Reel, the upload page records a
> beat, or a run of beats, on the teleprompter, after the end of the beat before has played, and plays
> the take back on into the beat after it. A beat whose line, word for word, another Reel of the same
> experiment recorded is offered that recording; recording the Reel's own beats takes it. Of several
> Reels, the one giving the most beats gives them all. Where that Reel records again, the page offers
> its newer recording. A take is refused where it would leave a beat with no recording to cut from.
>
> The make card's voice step, and the approved brief card, name the beats to record and the Reel the
> rest come from. The video joins the takes in order: each cut in the middle of the pause nearest where
> its beats begin and end, or a breath from its first and last word where the take begins or ends with
> them; matched to the loudness of the take kept longest, by at most 12 dB; its room noise cleaned
> where, matched, it is more than 3 dB above that take's; crossfaded into the next for 30 ms in that
> pause. The joined voice's silences and beat starts are worked out from each take's own, so the tight
> cut and the beats' timing run on it as on one take. A Reel with one take of its own is made as before.

### Consequences

- Good, because the person records only what differs, and a test's Reels say their shared lines the
  same way.
- Good, because a changed line is recorded alone.
- Good, because a recording kept before is one take, unchanged.
- Bad, because a beat recorded in another room or on another day can still sound apart, which the page
  asks the person to avoid and the cleaning only lessens.
- Bad, because a Reel made in Edits still takes one recording, since Edits takes one file.
- Neutral, because a Reel with several hooks plays the same voiceover under each.

### Confirmation

`packages/content/test/voice.test.ts` works out which take gives each beat, what another Reel offers
and how a render plays the takes. `packages/content/test/takes-join.test.ts` works out the cuts, the
gain, the cleaning and the joined voice's silences and starts from each take's measures.
`packages/content/test/voice-retakes.test.ts`: a second Reel takes the first's recording of their
shared lines and records its first beat alone, the make and brief cards name that beat, the render
plans the takes, a newer recording is offered and taken, and a file another Reel uses stays.
`packages/content/test/migrations.test.ts`: a voiceover kept before becomes one take with nothing lost.
`packages/content/test/render.test.ts`, in the renderer's image: a first beat recorded alone, 10 dB
quieter and in a room 6 dB noisier, comes out as loud as the rest with its room near the rest's.
`packages/content/test/retakes-page.test.ts` covers the page's beats, pre-roll and lines. The recorded
flow `e2e/retakes.spec.ts` records a second hook's first beat at phone width.

## Pros and Cons of the Options

### A voiceover of takes, each giving some beats, joined in a pause when the video is made

- Good, because each take stays whole, and the join can change without recording again.
- Good, because the renderer measures each take's pauses, loudness and noise, so the join is worked
  out, not guessed.
- Bad, because the render measures more files and runs a longer filter.

### A voiceover of takes, joined into one file on the person's phone before it is sent

- Good, because the render takes one file, as before.
- Bad, because a phone's browser can't measure loudness and noise as FFmpeg does, and a join made
  there can't be made again better.

### One recording, and an experiment's Reels recorded together in one session

- Good, because nothing in CMOKit changes.
- Bad, because the person still records the shared lines once for each Reel, and a changed line still
  asks for everything again.

## Revisit when

- People record a beat in another room often enough that the cleaning is heard.
- Edits, or another tool CMOKit hands a Reel to, takes a voiceover in parts.
- A Reel's hooks each need a voiceover of their own.
