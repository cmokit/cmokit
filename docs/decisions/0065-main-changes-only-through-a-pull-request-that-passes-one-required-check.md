---
status: "proposed"
kind: "substrate"
date: 2026-12-19
decision-makers: [maintainer]
---

# ADR-0065: `main` changes only through a pull request that passes one required check, All gates

## Context and Problem Statement

CI was one `check` job, and the recorded flows (ADR-0057) ran in a workflow of their own, only on
pull requests that touched the paths they show. Nothing required either to pass: `main` had no
branch protection, so a commit could reach it, and deploy (ADR-0066), with a failing check or none.

CMOKit takes outside contributions and is developed largely by agents. A maintainer accepting a pull
request should review what it does, and trust that every technical gate has already passed on it.
Gates are added over time (lint, security, coverage of changed lines), and each one that is required
must be named in the branch's rules.

## Decision Drivers

* Nothing reaches `main` without every gate passing on it.
* Adding a gate does not mean editing the branch's rules.
* A pull request that changes only prose doesn't wait for a browser run or an image build, and is still
  held to every gate a document can break.
* A skipped job counts as passed only for a reason the workflow itself decided.
* The same shape as CFOKit's CI, which already works this way.

## Considered Options

* One workflow of parallel jobs, an aggregate job "All gates" as the only required check, and a ruleset
  on `main` requiring it, with no force push or deletion
* Each job required by name in the branch's rules
* Separate workflows with path filters, each required
* No required check: review alone

## Decision Outcome

Chosen option: "One workflow of parallel jobs, an aggregate job "All gates" as the only required check,
and a ruleset on `main` requiring it", because it holds every gate without naming each one in the
branch's rules, and decides skips in one place that can be read.

> `main` changes only through a pull request on which All gates passed. All gates passes only when
> every job in CI succeeded, or was skipped because the pull request changes nothing it builds or runs.

`.github/workflows/ci.yml` runs on every pull request and every push to `main`. A job, `what changed`,
reads the pull request's diff: Markdown at the repository's root, `docs/` and `.claude/` are prose,
and every other path is code, the skills' Markdown and each package's README included. When a pull
request changes only prose, the renderer, build and flows jobs are skipped. A push to `main` always
runs everything. All gates compares each job's result exactly, and accepts a skip only for those three
jobs, only when `what changed` succeeded and found no code.

The ruleset "CI gates and history" on `main` requires All gates and forbids force pushes and deleting
the branch, with no one able to bypass it.

A pull request's branch is deleted when it merges: the repository's setting deletes head branches
automatically, so the only branches left are `main` and the work still open.

### Consequences

* Good, because a new gate is a new job in `ci.yml` and a line in All gates' `needs`, and nothing in
  the repository's settings changes.
* Good, because the recorded flows are now a gate on every pull request that changes code, not only on
  those that change what the flows show.
* Bad, because a pull request that changes code waits for the flows and the renderer image, the
  slowest jobs.
* Neutral, because the ruleset lives in GitHub's settings, outside the repository, so it is set by a
  maintainer and not reviewed in a pull request.

### Confirmation

All gates' own step fails on any result but success, or a skip the workflow decided. The ruleset is
confirmed in the repository's settings: All gates is its required status check and nobody is on its
bypass list. The setting that deletes a head branch on merge is on in the repository's
general settings.

## Pros and Cons of the Options

### One workflow, an aggregate job as the only required check, and a ruleset requiring it

* Good, because the rules name one check, so adding or renaming a gate needs no settings change.
* Good, because the skip rule is code in the workflow, reviewed like any other change.
* Bad, because a failure shows as All gates failing; the job that failed is one click further.

### Each job required by name in the branch's rules

* Good, because each failing gate shows by name in the pull request's merge box.
* Bad, because every new or renamed job needs a settings change, and a job skipped for prose leaves a
  required check that never reports, which blocks the merge.

### Separate workflows with path filters, each required

* Good, because each workflow stays small and runs only when its paths change.
* Bad, because a required check from a workflow its paths didn't trigger never reports, so it either
  blocks every other pull request or can't be required, which is how the flows were left optional.

### No required check: review alone

* Good, because it costs nothing to set up.
* Bad, because a merge can go ahead with a check failing, and the maintainer has to look every time.

## More Information

**Follow-on obligations.** Every new gate is a job in `ci.yml` listed in All gates' `needs`. The
ruleset is set in the repository's settings by a maintainer.

**Reversal cost.** Low: the workflow and the ruleset can be changed in an afternoon.

CFOKit's `ci.yml` is the model: the same `what changed` step and the same All gates check.

## Revisit when

* CI on a pull request that changes code takes long enough that contributors wait on it more than on
  review.
* GitHub's rules can require a check only when it runs, which would make the aggregate unnecessary.
