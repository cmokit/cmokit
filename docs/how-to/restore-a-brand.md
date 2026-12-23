# Restore a brand

This guide is for whoever runs hosted CMOKit. It says how to put one brand's records back after a
mistake, how to put back the sign-in records, and how the restore drill works (`NFR-07`, ADR-0030).
Every restore runs from the `restore` workflow in the Actions tab, so GitHub records who ran it and
when, and the run keeps its result.

## Choose the way back

| What happened | Action | `brand` | `at` |
|---|---|---|---|
| See a brand's restore points | `points` | its slug | |
| A brand's records went wrong in the last 30 days | `restore` | its slug | a restore point `points` listed, as `2026-12-04T07:00:00.000Z` |
| The restore was wrong | `undo` | its slug | the `undo` bookmark the restore returned |
| Older than 30 days, or the brand's object is lost | `rebuild` | its slug | the night, as `2026-12-04` |
| A brand's uploaded clips or voiceover are lost | `uploads` | its slug | |
| The sign-in records went wrong | see below | | |
| Proving the ways back work | `drill` | | |
| Taking a restore point of every brand now | `mark` | | |

1. In GitHub, open **Actions**, then **restore**, then **Run workflow**.
2. Pick the action, fill in `brand` and `at`, and run it on `main`.
3. Read the run's summary. Keep the `undo` bookmark of a `restore` until you're sure.

A restore point is taken of every brand each night, just before its copy, and before each deploy.
Run `mark` to take one by hand before a risky change. Restores go to these points rather than to a
time, because the store's lookup of a time can land minutes before it. Pick the newest point before
the mistake; points older than 30 days can't be restored to, so use `rebuild` instead.

A restore touches only the brand named. After it, every account deleted since the point is deleted
again, so no deleted person comes back; the result says how many (`deletionsRedone`). A person who
was removed from the brand, or invited to it, after that point is back as they were then.

`rebuild` reads `<night>/brands/<slug>.json` from the bucket `cmokit-backups`. Each night's
`manifest.json` lists which brands were copied and how many rows each held. Copies older than 90
days are gone. Before it replaces anything, it marks a restore point named `before rebuild from` the
night, and its result's `undo` is that point's bookmark: run `undo` with it to put the brand back as
it was. A copy the brand can't hold changes nothing, and the run fails with what was wrong.

`uploads` puts back each of a brand's uploaded clips and voiceovers that the media bucket no longer
holds, from `uploads/<slug>/` in `cmokit-backups`, where the nightly backup copies each upload once
(ADR-0087). It puts back only uploads of pieces the brand has now, so run it after a `restore` or a
`rebuild` that brings back a piece, and an account deleted since never gets its clips back. Its result
says how many came back (`putBack`) and how many were of pieces the brand no longer has (`left`). A
copy is kept 90 days: an upload lost longer ago than that, with no newer copy, can't come back.
Recorded clips and rendered Reels aren't copied, since recording or rendering again makes them.

## Put back the sign-in records

The issuer's records are in the D1 database `cmokit-issuer`, which Cloudflare can restore to any
minute in the last 30 days.

1. On a computer signed in to Cloudflare, run:

   ```
   npx wrangler d1 time-travel restore cmokit-issuer --timestamp=2026-12-04T15:30:00Z
   ```

2. Run the `restore` workflow with `forget-again` and the same moment in `at`. It deletes again every
   account deleted since then, in the issuer and in their brands.

Everyone signed in after that moment signs in again. Older than 30 days, the issuer's copy is
`<night>/issuer.json` in the bucket, which has to be loaded by hand.

## The drill

The drill runs by itself at 12:00 UTC on the first day of each quarter, and any time from **Run
workflow** with `drill`. In a store of its own, `restore-drill`, it takes a restore point between two
writes, restores to it and undoes it, then rebuilds the latest nightly copy of CMOKit's own brand and
checks every row came back. The copy comes without the brand's connections and one-time links, which
belong to the brand alone, so emptying the store after leaves CMOKit's Instagram and Meta connections
working. The run fails if any check fails.

Each run's result is kept with the run, and in the bucket `cmokit-evidence` at
`drills/<started>.json`, locked for 400 days, as the evidence of a tested restore that an audit a year
later can still read. A failed drill is an incident: fix the cause and run it again.
