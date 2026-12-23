---
status: "proposed"
kind: "requirement-driven"
date: 2026-12-23
decision-makers: [maintainer]
---

# ADR-0089: A card's tap address works once, for an hour, and each tap is an audit log line

**Requirements served:** `CNT-34`, `NFR-05`.

## Context and Problem Statement

A card's taps reach CMOKit at an address its answer carries (ADR-0049). The address is a bearer
credential: whoever holds it runs that card's tools as the person it names. Until now it worked any
number of times for twelve hours. CMOKit recorded its uses only in the card trace, which keeps the
latest rows and no person. SOC 2 expects a credential like this to be short-lived and of narrow use,
and each use to be recorded where it can be read later and not changed.

## Decision Drivers

* An address taken from a card does nothing once the card has used it, and little for long.
* A card in use keeps working without the person noticing anything, in every host.
* An address used twice is detected and recorded.
* Each use is kept for a year where no one can change it, with no token in the record.
* No new service or credential.

## Considered Options

* One use per address, a new address in every answer, an hour's life, and one audit line per tap
* The same address for every tap, an hour's life, and one audit line per tap
* One use per address for writes only, with reads free for twelve hours

## Decision Outcome

Chosen option: "One use per address, a new address in every answer, an hour's life, and one audit
line per tap", because it is how rotating credentials are kept safe (OAuth's refresh token rotation,
RFC 9700): a stolen address is good for at most one call, and its use shows when the card's own next
tap is refused.

> Each address carries a random id. The first tap at an address spends it: the brand's store keeps the
> id until the address lapses, and a second tap at it is answered `401`, so the card makes the call
> through Claude, as for a lapsed address (ADR-0049). Every answer to a tap carries the card's next
> address, a refusal or a tool that shows no card included; a tap that opens another card carries that
> card's address, unless the call says it only reads (`cmokit/stay`), as the brief card's read of what
> comes next. `callTool` sends a card's calls one at a time, so each goes with the address the last
> answer gave.
>
> An address lasts an hour from when it was given, the inactivity limit NIST SP 800-63B-4 sets at
> AAL2. Since each answer gives the next one, the hour runs from the card's last tap.
>
> Each tap CMOKit receives writes one JSON line to the Worker's log, `audit: "tap"`, with the brand, the
> person's id, the card, the tool, the address's id and the outcome: `done`, `refused`, `failed`,
> `lapsed` or `used twice`. A lapsed address is still read for whose it was. The tail Worker keeps the
> line for a year where it cannot be changed (ADR-0084). The token itself is never logged.

### Consequences

* Good, because an address copied from a card works for one call at most, and for an hour at most.
* Good, because a reused address is refused and recorded, which names the card and the person.
* Good, because every tap is on the record for a year, with nothing secret in it.
* Bad, because a card's calls no longer run side by side, so a card that reads two things waits for
  the first.
* Bad, because a card drawn again from the answer it was handed, or left an hour without a tap, makes
  its next call through Claude, which some hosts ask the person to allow.
* Neutral, because the brand's store keeps one row per address used, for an hour.

### Confirmation

`packages/content/test/taps.test.ts`: an address works once and a second tap at it is answered
`401`; every answer, `media_play`'s included, carries the card's next address; a read that opens no
card keeps the tapping card's address; a spent address is forgotten once it lapses; each tap is one
audit line, by its address's id, with no token in it, and a lapsed one is audited as whose it was.
`packages/content/test/card-call.test.ts`: a card's calls go one at a time, each at the address the
last answer gave. `packages/content/test/fresh.test.ts`: a card drawn again after its address was used
reads through Claude.

## Pros and Cons of the Options

### One use per address, a new address in every answer, an hour's life, and one audit line per tap

* Good, because a copied address is worth one call.
* Good, because reuse is caught, not only expiry.
* Bad, because the card's calls go one at a time.

### The same address for every tap, an hour's life, and one audit line per tap

* Good, because the card's calls can run side by side.
* Bad, because a copied address works as often as the card's own for the whole hour, and nothing
  tells them apart.

### One use per address for writes only, with reads free for twelve hours

* Good, because a card drawn again reads with its first address.
* Bad, because a copied address reads the brand's briefs and plans for twelve hours.
* Bad, because two rules for one address are harder to check than one.

## Revisit when

* Claude's hosts make every card call without asking, so a call through Claude costs the person
  nothing and the hour can be shortened.
* A card needs two calls at once that cannot wait for each other.
