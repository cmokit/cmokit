---
status: "proposed"
kind: "substrate"
date: 2026-11-07
decision-makers: [maintainer]
---

# ADR-0038: A pull request is opened ready for review, and a deterministic policy decides whether it may merge without the maintainer

## Context and Problem Statement

Every change to this repository is written by a model in a session, and one maintainer reviews it.
Nothing written down said what state a session should open a pull request in, or whether a session
may merge one, so sessions did whatever their own instructions said. Most opened pull requests ready
for review; some opened them as drafts. A draft says the work is unfinished, so when it is used as a
default the maintainer can no longer tell finished work from unfinished, and a draft cannot merge
until someone marks it ready.

## Decision Drivers

* One state means one thing to the maintainer.
* Nothing reaches `main` that the maintainer did not choose to merge, or did not choose to let a
  policy merge.
* Nothing a pull request says can make it mergeable: whatever decides is immune to the text it
  judges.
* The paths `CODEOWNERS` reserves for a person stay reserved, enforced by the platform.
* As little of the maintainer's attention as the risk allows.
* Inference is spent only when a review is wanted, never on every push.

## Considered Options

* A reviewing model approves, and a policy merges what it allows
* Open ready for review and stop; merge only when a maintainer says so
* Open as a draft; the maintainer marks it ready and merges
* The session merges once CI passes

## Decision Outcome

Chosen option: "A reviewing model approves, and a policy merges what it allows", with the model
able only to withhold, because it keeps every open pull request finished and waiting, keeps a person
on every path that matters, and stops routine changes, such as dependency updates, from needing one.

> A session opens a pull request ready for review, never as a draft, once `npm run check` and
> `npm test` pass, and stops. It merges only when a maintainer tells it to. A reviewer runs when the
> maintainer adds the `merge` label, and on a weekly sweep of Dependabot's open updates: a model
> reviews the pull request against `CLAUDE.md` and `REVIEW.md`, and a deterministic policy
> (`scripts/review-policy.ts`), which reads no prose, decides its tier. A pull request touching a
> code-owned path or the plugin, changing a manifest beyond versions, or a Dependabot update other
> than an npm patch or minor, goes to a person; anything else may merge on the reviewer's approval
> once All gates passes. The policy runs from `main`, the pull request is checked out as data, and a
> fork's is refused. The reviewer starts in shadow mode, commenting on what it would have done, until
> the maintainer switches it on.

### Consequences

* Good, because every open pull request is finished work waiting on one decision.
* Good, because a pull request cannot talk its way into a merge: the model can only withhold, and
  the policy reads no text it judges.
* Good, because once it is switched on, routine updates stop waiting for the maintainer.
* Bad, because once it is switched on, a low-risk pull request may merge, and so deploy, without
  the maintainer reading it.
* Bad, because each review spends inference, and the reviewing app's key is one more secret.
* Bad, because work in progress has no shared place to be seen; it stays on its branch until done.

### Confirmation

The "Pull requests are reviewed" ruleset requires a code owner's approval, so a code-owned path
cannot merge on the reviewer's approval alone. `scripts/test/review-policy.test.ts` pins the
policy's tiers and decisions. Nothing in CI checks a pull request's draft state.

## Pros and Cons of the Options

### A reviewing model approves, and a policy merges what it allows

* Good, because routine changes, such as dependency updates, stop needing a person.
* Good, because CFOKit runs the same reviewer, so the two projects share one way of working.
* Bad, because it needs a review workflow, a policy, a reviewing app and inference on each review.
* Bad, because a model that can approve can be talked into it, which is why it can only withhold.

### Open ready for review and stop; merge only when a maintainer says so

* Good, because nothing merges without a person choosing it.
* Bad, because the maintainer is the only path to `main`, so pull requests wait while they are away.

### Open as a draft; the maintainer marks it ready and merges

* Good, because it marks work as unfinished until a person has looked.
* Bad, because a session's pull request is finished when it is opened, so the draft state carries no
  information and adds a step to every merge.

### The session merges once CI passes

* Good, because nothing waits on a person.
* Bad, because CI checks types, records and tests, not whether a change is wanted, so changes would
  land that nobody read.

## More Information

**Reversal cost.** Low: switching `REVIEW_MODE` back to shadow, or removing the workflow, returns
every merge to the maintainer.

The reviewer is CFOKit's (its ADR-0048), ported to this repository: TypeScript in place of Python,
npm in place of uv, the plugin sent to a person since it has no eval gate here, and the model's
comment posted by a separate job, so no token that can write exists while a model runs.

## Revisit when

* The reviewer's verdicts, read in shadow mode, disagree with the maintainer's often enough that
  switching it on would let wrong changes through.
* A second maintainer gains write access.
* The plugin gains an eval gate, so a plugin change could merge on a passing run.
