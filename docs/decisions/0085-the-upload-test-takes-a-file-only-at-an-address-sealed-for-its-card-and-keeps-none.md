---
status: "proposed"
kind: "requirement-driven"
date: 2026-12-23
decision-makers: [maintainer]
---

# ADR-0085: The upload test takes a file only at an address sealed for its card, and keeps none of it

## Context and Problem Statement

A creator records each beat's clip on their phone, and the account page's upload page takes it
(ADR-0059). Whether a card in Claude could take the clip itself, with no page to open, depends on
the host: whether a card's file picker reaches the phone's videos, and whether the card can send a
large file to CMOKit. The only way to know is to try it on each host where creators work. The
`upload_probe` tool and its card are that test: the person picks a video on the card, the card sends
it to CMOKit, and the card says how much of it arrived.

The test reads files as large as a clip, so the address it sends to must take a file only from the
card that the tool opened for a signed-in user of a brand, and must keep nothing it reads.

## Decision Drivers

* The test shows what a real clip upload does: the same size, the same type, from the same card host.
* Only a signed-in user of a brand, through the card the tool opened, can make CMOKit read a file.
* Nothing the test reads is kept, so it holds no one's media and needs no deletion.
* It reuses what the cards already have rather than a mechanism of its own (ADR-0049).
* Putting clips into CMOKit from a phone is a requirement (`CNT-38`), in the Claude apps where people work (`CNT-22`).

## Considered Options

* An address sealed for the upload test, like a card's tap address, that counts the bytes and keeps none
* The upload page's own route (ADR-0059), with the account page's session
* An open address that counts the bytes and keeps none

## Decision Outcome

Chosen option: **an address sealed for the upload test**, because a card already carries addresses
sealed for its person and brand (ADR-0049), so the test needs no sign-in of its own and no new secret.

> `upload_probe` answers with an address under `/probe/upload/` that holds a token sealed like a
> card's tap token, naming the person, the brand and the card, for the upload test alone (its use is
> `probe`), and lapsing as a tap's does. The content server reads a file there only when the token
> was sealed here for that use and has not lapsed; any other address, a tap's or a trace's included,
> is refused with 401 before any of the body is read. It reads at most the largest clip (ADR-0059),
> counts the bytes and keeps the first twelve to show the file's type, then answers how many arrived.
> It writes nothing, anywhere. It answers any origin, as a card's taps do, since the card's origin is
> the host's. A server that seals no addresses offers no upload test.

### Consequences

* Good, because only the card the tool opened, for a signed-in user, can send a file.
* Good, because a test is as large as a real clip, so it shows what a real upload would do.
* Good, because nothing is kept, so the test holds no one's media.
* Bad, because the Worker still reads every byte sent while the address lasts, which counts against
  its requests and time.
* Neutral, because the test is a throwaway: the tool and its card go once the answer is in.

### Confirmation

`packages/content/test/server.test.ts` checks that the tool's address takes a clip and answers its
size and type, that a tap's or trace's token, a lapsed token or an unsealed one is refused, and that a
server that seals no addresses refuses the test. `e2e/probe.spec.ts` uploads a clip on the card.

## Pros and Cons of the Options

### An address sealed for the upload test

* Good, because the card already holds sealed addresses, so nothing new is signed in or kept.
* Good, because the token's use keeps it from working as a tap's, and a tap's from working here.
* Bad, because anyone the person shares the address with can send to it until it lapses.

### The upload page's own route, with the account page's session

* Good, because it is the route real uploads take.
* Bad, because a card has no account page session, so the test would not test the card at all.

### An open address that counts the bytes and keeps none

* Good, because it is the simplest: no token, nothing to check.
* Bad, because anyone could make the Worker read large bodies at no cost to themselves.

## More Information

**Follow-on obligations.** When the answer is in, the tool, its card and this address are removed
together, and this record is superseded.

**Reversal cost.** Low: one tool, one card and one route.

Related: ADR-0049, ADR-0059, `CNT-22`, `CNT-38`.

## Revisit when

* Uploading on the card is shown to work, or not, on the hosts creators use, so the test is done.
* A host lets a card's upload go straight to storage without passing through the Worker.
