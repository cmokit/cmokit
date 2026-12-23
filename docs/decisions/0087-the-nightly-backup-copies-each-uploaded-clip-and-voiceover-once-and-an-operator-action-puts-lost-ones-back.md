---
status: "proposed"
kind: "requirement-driven"
date: 2026-12-23
decision-makers: [maintainer]
---

# ADR-0087: The nightly backup copies each uploaded clip and voiceover once, and an operator action puts lost ones back

**Requirements served:** `NFR-07`, `CNT-17`.

## Context and Problem Statement

A brand's people upload their own clips and voiceovers from their phones (ADR-0059). Those can't be
made again: the moment was filmed once. `NFR-07` left only screen recordings out of the nightly copy,
but ADR-0059 said uploads were left out too, so the record and the requirement disagreed, and a lost
upload had no way back. The media bucket `cmokit-media` also holds clips CMOKit records (ADR-0058),
which running the recorder makes again, and the Reels it renders (ADR-0060), which rendering the
uploads makes again. An upload can be hundreds of megabytes and rarely changes once kept, so copying
every upload every night would copy the same bytes again and again. A Worker has 128 MB of memory, so
a copy must stream. A restore must never bring back a person who deleted their account (`NFR-07`).

## Decision Drivers

* An upload lost from the media bucket can come back.
* The same upload is not copied every night.
* Nothing that recording or rendering makes again is copied.
* A deleted account's uploads never come back.
* The copy is kept as safe as the rest of the nightly backup: no one can change or delete it for 90 days.

## Considered Options

* Each upload copied once into the locked backup bucket, under `uploads/`, with an operator action that
  puts back the lost ones of pieces the brand still has
* Every upload copied into each night's folder
* Uploads left out of the backup, as ADR-0059 said
* R2 replication of the whole media bucket to another bucket

## Decision Outcome

Chosen option: **each upload copied once**, because it keeps one locked copy of every upload for the
cost of copying it a single time.

> Each night, after it copies a brand's records, the backup copies each of the brand's uploads, the
> files named `up-<beat>-<name>` and `voice-<name>`, that `cmokit-backups` does not hold yet, to
> `uploads/<brand>/<piece>/<file>`, streamed, with the file's type. Clips CMOKit records and videos it
> renders are not copied. The night's manifest counts each brand's uploads and how many were copied.
> The backup bucket's lock keeps each copy unchanged for 90 days and its expiry deletes it the day
> after; while the upload is still in the media bucket, the next night copies it again.
>
> The operator path's `uploads` action, run from the `restore` workflow with a brand's slug, copies
> back each of the brand's copied uploads that the media bucket no longer holds, for the pieces the
> brand has now, and counts those of pieces it no longer has, which stay out. Run after a `restore` or
> a `rebuild`, it puts back the uploads of the pieces those brought back, and none of an account
> deleted since.

### Consequences

* Good, because a lost or overwritten upload comes back for up to 90 days after its last copy.
* Good, because an upload is copied once, not every night, so a night's copy stays small.
* Good, because the requirement and the records now say the same thing.
* Bad, because the backup bucket now holds a second copy of every upload, which costs storage.
* Bad, because the copy is replaced only once it expires, so for about a day after 91 days an upload
  has no copy.
* Neutral, because deleting a brand deletes its uploads at once (ADR-0053), while their copies stay
  locked until they expire, like the rest of the nightly backup.

### Confirmation

`packages/content/test/upload-copies.test.ts` checks that each upload is copied once with its type, that
recorded and rendered files are not, that the manifest counts them, and that putting back skips what
is still there and what belongs to a piece the brand no longer has. `operator-path.test.ts` checks the
`uploads` action. `docs/how-to/restore-a-brand.md` says when to run it.

## Pros and Cons of the Options

### Each upload copied once, put back by an operator action

* Good, because each upload's bytes are read once.
* Good, because putting back follows the brand's own pieces, so deletion holds.
* Bad, because putting back is a separate action, run after a restore.

### Every upload copied into each night's folder

* Good, because every night's folder stands alone.
* Bad, because the same large files are copied every night, and 90 nights of them are kept.

### Uploads left out

* Good, because it costs nothing.
* Bad, because a lost upload is gone for good, and it breaks `NFR-07`.

### R2 replication of the media bucket

* Good, because Cloudflare copies each object as it is written.
* Bad, because a replica follows deletes and overwrites, so it doesn't protect against a mistake, and
  the replica has no lock.

## Revisit when

* Uploads are edited in place often, so one copy no longer stands for them.
* The backup's storage cost from uploads matters.
