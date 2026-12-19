---
status: "proposed"
kind: "substrate"
date: 2026-12-19
decision-makers: [maintainer]
---

# ADR-0068: CI checks vulnerabilities and the workflows' security, and repository settings guard the rest

## Context and Problem Statement

CMOKit is public, holds its customers' brands and connections in its hosted offering, and takes
outside contributions. Nothing checked for known vulnerabilities in its dependencies (`npm audit`
found 11, one critical), for a secret pushed by mistake, or for a workflow that leaks a token or runs
untrusted input. There was no private way to report a vulnerability.

## Decision Drivers

* A known vulnerability, a leaked secret or an unsafe workflow is caught before it reaches `main`.
* Checks run on every pull request, without a service account or a stored key.
* A person who finds a vulnerability can report it privately.
* Outside contributors can see how the repository is kept.

## Considered Options

* GitHub's own scanning in the repository's settings, plus npm audit, dependency review and zizmor as
  CI gates, OpenSSF Scorecard weekly, and private vulnerability reporting
* A commercial scanning service
* Dependabot alerts alone

## Decision Outcome

Chosen option: "GitHub's own scanning, CI gates, Scorecard and private reporting", because each part
is free for a public repository, runs on every change, and needs no key of its own.

> The repository's settings turn on CodeQL code scanning (default setup), secret scanning with push
> protection, Dependabot alerts and security updates, and private vulnerability reporting. CI's job
> "vulnerabilities and workflows" fails on any high or critical advisory in a dependency
> (`npm audit --audit-level=high`) and on any zizmor finding in the workflows, which it may ignore
> only in `.github/zizmor.yml`, each with its reason. On a pull request, the job "new dependencies"
> fails on a dependency added or changed with a high or critical advisory, or under a license
> outside those CMOKit's dependencies already use. OpenSSF Scorecard runs weekly and publishes its
> score, shown in the README. `SECURITY.md` says how to report a vulnerability.

Both CI jobs are in All gates' `needs` (ADR-0065). The new dependencies job is skipped outside a pull
request, which has nothing to compare, and All gates accepts that skip alone.

### Consequences

* Good, because a pushed secret is blocked before it lands, and a vulnerable dependency or unsafe
  workflow fails the pull request that brings it.
* Good, because a vulnerability can be reported without telling everyone first.
* Bad, because an advisory published for a dependency already on `main` fails every pull request
  until it is fixed, which is the point, but holds unrelated work.
* Neutral, because the scanning settings live in GitHub, outside the repository, so a maintainer sets
  them and they are not reviewed in a pull request.

### Confirmation

The two jobs run in CI and are in All gates' `needs`. The settings are confirmed in the repository's
Advanced Security page. Scorecard's score is public.

## Pros and Cons of the Options

### GitHub's own scanning, CI gates, Scorecard and private reporting

* Good, because it is free, runs on every change, and stores no key.
* Bad, because its advisories are only as current as GitHub's database and npm's.

### A commercial scanning service

* Good, because some cover more advisories and give fix advice.
* Bad, because it is another account and token to hold, and outside contributors can't see its
  results.

### Dependabot alerts alone

* Good, because it needs nothing in CI.
* Bad, because an alert doesn't stop a merge, and nothing checks the workflows or blocks a pushed
  secret.

## More Information

**Follow-on obligations.** A high or critical advisory is fixed before other work merges. A new
license among the dependencies is added to the allow list in `ci.yml` in its own pull request, for
the maintainer to accept. A zizmor finding is fixed, or ignored in `.github/zizmor.yml` with its
reason.

**Reversal cost.** Low: each check is a job or a setting.

## Revisit when

* A check fails pull requests for findings that are never real.
* GitHub's code scanning covers what zizmor checks in the workflows.
