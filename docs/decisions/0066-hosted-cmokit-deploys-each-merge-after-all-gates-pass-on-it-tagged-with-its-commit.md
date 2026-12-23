---
status: "proposed"
kind: "substrate"
date: 2026-12-19
decision-makers: [maintainer]
---

# ADR-0066: Hosted CMOKit deploys each merge to `main` once All gates pass on it, and each Worker version carries its commit

## Context and Problem Statement

Hosted CMOKit (ADR-0016) is deployed by the `deploy-hosted` workflow. It ran on every push to `main`,
alongside CI rather than after it, so a merge whose checks then failed was already live. A Worker
version carried no mark of the commit it was built from, so the running build had to be worked out
from the time of the last run.

The one constraint on hosted CMOKit is that no customer's data is lost. Every deploy marks a restore
point and checks each brand's records after, and a deploy that a failing check would have
stopped is one more chance to need them.

## Decision Drivers

- Nothing is deployed that hasn't passed every gate (ADR-0065).
- A merge still deploys without a further step, so the maintainer's merge is the release.
- The running build is known by its commit, so a rollback names its target.
- A maintainer can still deploy by hand, for a change of settings with no new commit.

## Considered Options

- Deploy when CI completes successfully on a push to `main`, the commit CI passed on, tagged with it
- Deploy on every push to `main`, alongside CI
- Deploy as the last job of CI itself
- Deploy only from a release a maintainer makes

## Decision Outcome

Chosen option: "Deploy when CI completes successfully on a push to `main`", because it keeps the merge
as the release while making every gate a precondition of the deploy.

> Hosted CMOKit deploys a commit of `main` only after CI passed on it, and each Worker version is tagged
> with that commit.

`deploy-hosted` runs on CI's completion for a push to `main`, and goes ahead only when CI succeeded. It
checks out the exact commit CI passed on, deploys each Worker with that commit as the version's tag and
in its message, and names the commit in the run's summary. A maintainer can still run it from `main`
by hand, which deploys `main` as it is. The deploy, a restore and a recording of clips each change
live data, so all three wait in one queue, `production-data`, and run one at a time in the order they
were started; none waiting is dropped. GitHub runs the workflow as it is on `main` when the run
starts, not as it was at the commit being deployed, so once a deploy's turn comes it first checks
that the workflow it runs is that commit's own copy. If a later commit changed the workflow, the
deploy is skipped and says so: a deploy from that change ships the older commit's changes too, with
steps that match its code. Any other commit deploys, however far `main` has moved on, so a run of
merges faster than CI still goes live.
The boundary check fails the build if a workflow that runs in
the production environment is outside that queue.

### Consequences

- Good, because a merge with a failing gate is never deployed.
- Good, because the running version of each Worker names its commit, in Cloudflare's own list of
  versions, so rolling back to a known build is choosing a tag.
- Bad, because a merge takes as long as CI to go live, the browser flows included.
- Bad, because a commit merged just before a change to the deploy workflow goes live only with that
  change, and not at all while the change's CI fails; its deploy steps could not be trusted to match
  it anyway.
- Bad, because a commit whose CI finishes after a later commit's deploys after it, and the later
  commit's next deploy, or a run by hand, puts the newer code back.
- Neutral, because a run by hand skips the wait on CI, which is what it is for.

### Confirmation

The workflow's trigger and its job's condition: `workflow_run` on CI, for `main`, going ahead only on
`success` of a `push` run, or on `workflow_dispatch`; a deploy of a commit whose copy of the workflow differs from the
one running is skipped, which `scripts/test/deploy-hosted.test.ts` runs the step itself to show. Every Worker version's tag is the first twelve
characters of the commit it was built from.

## Pros and Cons of the Options

### Deploy when CI completes successfully on a push to `main`

- Good, because it needs no change to CI, and the deploy keeps its own environment, secrets and
  concurrency.
- Bad, because GitHub runs a `workflow_run` trigger from the default branch's copy of the workflow, so a
  change to the deploy workflow takes effect only once merged, and it runs that newest copy against
  whichever commit it deploys; skipping a commit whose own copy differs keeps the two matched.

### Deploy on every push to `main`, alongside CI

- Good, because a merge goes live as soon as possible.
- Bad, because a merge whose checks fail is deployed anyway, before anyone sees the failure.

### Deploy as the last job of CI itself

- Good, because one workflow shows the whole path from change to live.
- Bad, because CI runs on every pull request and from forks, and the deploy's secrets and environment
  would then sit in a workflow that runs untrusted code; keeping them apart keeps the secrets out.

### Deploy only from a release a maintainer makes

- Good, because nothing goes live without a deliberate step.
- Bad, because it adds a step to every change, and the maintainer's merge already is that deliberate
  step.

## More Information

**Follow-on obligations.** The deploy reads only `main`'s commit that CI passed on; anything that must
happen before a deploy is a gate in CI.

**Reversal cost.** Low: one trigger and one condition in the workflow.

ADR-0016 holds the hosted deployment itself; ADR-0065 holds the gates. CFOKit deploys production the
same way, on CI's success for a merge to `main`.

## Revisit when

- Hosted CMOKit has users for whom a staging step, or a deploy window, is worth the delay.
- A fix must go live before CI can finish, often enough that running the deploy by hand isn't enough.
