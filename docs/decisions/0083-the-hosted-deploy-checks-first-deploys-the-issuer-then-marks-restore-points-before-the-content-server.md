---
status: "proposed"
kind: "requirement-driven"
date: 2026-12-23
decision-makers: [maintainer]
---

# ADR-0083: The hosted deploy checks first, deploys the issuer, then marks every brand's restore point before the content server

## Context and Problem Statement

Hosted CMOKit is two Workers (ADR-0016): the issuer, and the content server, whose ISSUER service
binding names the issuer and whose LIFECYCLE binding names the billing lifecycle, which binds back
to the content server (ADR-0017). Each brand's records are the content server's `Customer` objects
(ADR-0030), and a deploy that changes that class's name, storage or migrations can lose them. The
`deploy-hosted` workflow runs once All gates pass on a commit of `main` (ADR-0066), with no one
watching, so the order of its steps decides what a bad deploy can harm and what it leaves to undo.
Nothing recorded that order or why.

## Decision Drivers

* A deploy that would lose brands' records stops before anything ships.
* A Worker deploys only once every Worker its bindings name exists.
* A deploy that harms brands' records can be undone (NFR-07).
* A first deploy, onto an account with none of this yet, needs no step by hand.

## Considered Options

* A fixed order: checks, the issuer, the buckets, a restore point per brand, the content server, then
  the cleanup of what no Worker binds
* Both Workers in one step, in any order
* The content server first, then the issuer

## Decision Outcome

Chosen option: **a fixed order**, because each step needs what the one before it made, and every
check that can stop the deploy runs before the step it protects.

> A run deploys a commit only while it is still the newest commit of `main`. When CI on an older
> commit finishes after a newer one was pushed, that run is skipped: the newer commit's own run deploys
> both, so the Workers never go back to the older commit, and the workflow, which GitHub reads from
> `main`'s newest commit, always runs against the files it was written for.
>
> The `deploy-hosted` workflow runs these steps in this order, and stops at the first that fails:
>
> 1. **Checks, with no credentials:** the content server's configuration keeps the `Customer` class,
>    its storage and its Worker's name (`scripts/customers-snapshot.ts before`), and every required
>    variable and secret is set.
> 2. **The issuer,** since the content server's ISSUER binding names it.
> 3. **The buckets,** each made only if missing: the locked backup bucket, with its lock and expiry,
>    and the media bucket.
> 4. **A restore point for every brand,** through the content server's operator path, so whatever the
>    content server's deploy does to records can be undone (`docs/how-to/restore-a-brand.md`). A
>    failure to mark stops the deploy.
> 5. **The content server,** with a snapshot of its `Customer` objects saved before and checked after.
>    Its LIFECYCLE binding is left out only when Cloudflare answers that the lifecycle Worker does not
>    exist; any other failure to ask stops the deploy. Running the workflow again once the lifecycle
>    exists adds the binding.
> 6. **The cleanup** of what no Worker binds any longer: the issuer's old grants' namespace, from
>    before Better Auth (ADR-0035), deleted if it is still there.
>
> Each step that makes something makes it only when it is missing, so a first deploy and every later
> one run the same steps.

### Consequences

* Good, because a configuration that would lose brands' records never reaches Cloudflare.
* Good, because every content server deploy has a restore point for each brand from just before it.
* Good, because a first deploy, and the lifecycle arriving later, need no change to the workflow.
* Bad, because the issuer deploys before the restore points are marked: a deploy that harms the
  issuer's records is undone with D1 Time Travel, not with a restore point.
* Bad, because the content server runs without billing until the workflow runs again after the
  lifecycle's first deploy.
* Neutral, because the restore points are marked through the content server still running the
  version before, which is the one that knows those records.

### Confirmation

The steps and their order are in `.github/workflows/deploy-hosted.yml`. Nothing checks the order
itself: a change to it is a change to that file, reviewed like any other.

## Pros and Cons of the Options

### A fixed order

* Good, because each step can rely on what the one before made.
* Good, because the checks that can stop a deploy run before anything ships.
* Bad, because a deploy takes as long as all its steps one after another.

### Both Workers in one step, in any order

* Good, because it is shorter to write and a little faster to run.
* Bad, because the content server's ISSUER binding cannot name an issuer that does not exist yet,
  so a first deploy fails.
* Bad, because no restore point is marked between the checks and the change to brands' records.

### The content server first, then the issuer

* Good, because brands' records are changed before sign-in, and sign-in could follow a fix.
* Bad, because the content server's binding names the issuer, so a first deploy fails, and a later
  one runs against an issuer one version behind.

## More Information

**Follow-on obligations.** A new Worker that the content server's bindings name deploys before it; a
new store that a deploy can harm gets a check or a restore point before the step that changes it.

**Reversal cost.** Low: the order is one workflow file.

Related: ADR-0016, ADR-0017, ADR-0030, ADR-0066, NFR-07.

## Revisit when

* A third Worker joins hosted CMOKit, or the lifecycle and the content server stop binding to each
  other.
* Cloudflare can deploy several Workers together in one step with bindings between them.
* A deploy harms the issuer's records and D1 Time Travel is not enough to undo it.
