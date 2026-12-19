---
status: "proposed"
kind: "substrate"
date: 2026-12-19
decision-makers: [maintainer]
---

# ADR-0069: Apache 2.0 is the license, and contributions come in under it with no CLA or sign-off

## Context and Problem Statement

`LICENSE` holds the Apache 2.0 text, `NOTICE` sits beside it, and every package declares
`Apache-2.0`, but no record chose the license or said how a contribution comes in. A decision nobody
made already carries weight: CI's dependency review allows only licenses compatible with an Apache 2.0
release (ADR-0068), and `CONTRIBUTING.md` says there is no CLA.

CMOKit is sold as a hosted service, so the code should spread as widely as possible and the name is
what is protected. It wants outside contributors, so whatever governs an inbound contribution is
what is actually in force.

## Decision Drivers

* Anyone can run, change or fork CMOKit with no obligation beyond attribution.
* A contributor who later asserts a patent over their own contribution is a real risk.
* The CMOKit name stays the project's, because the hosted service is sold under it.
* Contributing takes no paperwork beyond the pull request itself.
* One license across CMOKit and CFOKit, so the same contributor reads the same terms in both.

## Considered Options

* Apache 2.0, with contributions under its section 5 and nothing else to sign
* Apache 2.0, with a Developer Certificate of Origin sign-off on every commit
* Apache 2.0, with a contributor license agreement
* MIT
* A copyleft or source-available license, such as AGPL or BUSL

## Decision Outcome

Chosen option: **Apache 2.0, with contributions under its section 5 and nothing else to sign.**

> CMOKit is licensed under Apache 2.0. `LICENSE` carries the unmodified text and `NOTICE` the
> attribution. A contribution is accepted under the same license, as section 5 provides by default,
> with no CLA and no sign-off line.

### Consequences

* Good, because section 3 grants a patent license explicitly and ends it for anyone who sues over
  the software.
* Good, because section 5 makes an inbound contribution carry the outbound license, so a pull
  request needs nothing more.
* Good, because section 6 reserves the project's trade names, which matters because the hosted
  service is what is sold.
* Good, because it matches CFOKit, so neither project's contributors meet different terms.
* Bad, because the `NOTICE` file must be kept in anything distributed.
* Neutral, because it does not stop anyone hosting CMOKit in competition. Nothing permissive does.

### Confirmation

`LICENSE` holds the unmodified Apache 2.0 text, `NOTICE` sits beside it, and every package declares
`"license": "Apache-2.0"`. CI's dependency review refuses a new dependency under a license outside
the allowed list (ADR-0068). `CONTRIBUTING.md` states the inbound terms and asks for no signature.

## Pros and Cons of the Options

### Apache 2.0, with contributions under its section 5 and nothing else to sign

* Good, because it is the only permissive license that addresses patents, contributions and trade
  names explicitly.
* Good, because a contributor's only step is the pull request.
* Bad, because a contributor's authority to submit the code rests on the pull request alone, with no
  separate statement.

### Apache 2.0, with a Developer Certificate of Origin sign-off on every commit

* Good, because each commit carries a statement that the contributor may submit it.
* Bad, because section 5 already covers the inbound license, so the sign-off adds a step and a CI
  check that fails good contributions for a missing line.
* Bad, because CFOKit has no sign-off, so the two projects would differ for no reason.

### Apache 2.0, with a contributor license agreement

* Good, because it can grant the project rights beyond the license, such as relicensing.
* Bad, because a signature before the first pull request is the most common reason contributors
  give up.
* Bad, because relicensing is not something CMOKit plans, so it buys nothing it needs.

### MIT

* Good, because it is short and imposes almost nothing.
* Bad, because it says nothing about patents, inbound contributions or trade names.

### A copyleft or source-available license, such as AGPL or BUSL

* Good, because it would deter unpaid rehosting.
* Bad, because it places an obligation on anyone who changes and runs CMOKit, which works against
  wide adoption.
* Bad, because the value is in the hosted service, so protecting the code defends the wrong asset.

## More Information

Source files carry no per-file license header: the repository holds one license, and a header on
every file is noise.

Reversal is cheapest now. Copyright sits almost entirely with one person, so a change is a file
edit. Once outside contributions land under Apache 2.0, moving away from it needs their agreement.

## Revisit when

* A dependency or contribution arrives under terms Apache 2.0 cannot accept.
* Unpaid rehosting becomes a demonstrated commercial problem rather than an expected one.
* A contributor's authority to submit their code is disputed, which would make a sign-off worth its
  cost.
