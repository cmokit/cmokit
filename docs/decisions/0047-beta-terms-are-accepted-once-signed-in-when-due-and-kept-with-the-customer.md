---
status: "proposed"
kind: "requirement-driven"
date: 2026-11-12
decision-makers: [maintainer]
---

# ADR-0047: Beta terms are accepted once signed in, when due, and kept with the customer

**Requirements served:** `HST-15`, `HST-03`, `HST-10`, `HST-11`, `HST-13`.

## Context and Problem Statement

ADR-0039 had each user accept the beta terms on a one-time page that account_status links to, after
their Claude had connected. In the onboarding flow that design produced, a creator signs in, names
their brand, adds CMOKit to Claude Desktop, signs in again from Claude, and only then meets a
second page to accept the terms before anything works. That is one more stop than the flow needs,
at the point where a new user is most likely to give up. The person already looks at one screen of
CMOKit's own before anything else happens: the issuer's sign-in screen. Something has to say
whether acceptance can happen there, without the issuer keeping a record no customer's export
carries, which is why ADR-0039 turned that option down.

## Decision Drivers

- Acceptance is the person's own act, not something a model says on their behalf.
- No extra stop in the onboarding flow (`HST-03`).
- It is kept per customer, apart from every other's (`HST-10`), and leaves with its export
  (`HST-13`).
- A self-hosted server asks for no terms unless its operator sets some (`HST-11`).
- The issuer keeps no record of its own about acceptance.

## Considered Options

- A box on a page of the sign-in's, once the person is signed in and only when their account has
  not accepted the current version, with the version carried in the grant and recorded by the
  content server
- A box on the sign-in screen, with the version carried in the grant and recorded by the content
  server
- Keep the one-time page of ADR-0039 alone
- A box on the sign-in screen, with acceptance kept by the issuer

## Decision Outcome

Chosen option: "A box on a page of the sign-in's, once the person is signed in and only when their
account has not accepted the current version", because a person who has accepted the current terms
is not asked again, a new person meets it inside the sign-in they are already doing, and the record
still lives with the customer.

> The issuer takes the same variable as the content server, `TERMS_URL`, and asks for nothing when
> it is unset. Both read the terms' version from the published page's line "Version …", again every
> five minutes, keeping the last version read when the page cannot be read and refusing to go on
> when it has never been read, so publishing new terms is all it takes to ask everyone again. Each
> reads the page only for a request that needs the terms, so a page that cannot be read holds up
> nothing else. With
> it set, once Instagram, GitHub or another way in has sent the person back and before they choose
> a brand, a person whose account has not accepted the current version sees a page linking to the
> terms and naming their version, with a box that must be ticked to go on. The sign-in screen
> itself has no box, since it cannot know who is signing in until they are back. The issuer keeps
> only the version the person last accepted, with the person, and the tokens it issues carry it,
> alongside the person and their customer. Consent refuses a sign-in whose account has not accepted
> the current version, so no way around the page issues a token. Adding a way in to an account
> asks for no terms, since that account already accepted them. At a person's first call with such a token, the content
> server records the
> person, the version and the time in the customer's Durable Object, as ADR-0039's page did, and the
> record is in the customer's export. A person sees the page once for each version. ADR-0039's one-time page
> stays, for a connection made before the box existed or a token carrying an older version: such a
> user is still offered account_status alone until they accept there, or sign in again and accept on the page.

### Consequences

- Good, because acceptance takes no stop of its own outside the sign-in, and a person who has
  accepted the current version is never asked again.
- Good, because the record is where ADR-0039 put it, so exports and the one-time page need no
  change.
- Bad, because a new person's sign-in has one more page than a returning person's.
- Good, because new terms take effect within five minutes of being published, with no variable to
  change or deploy to run.
- Bad, because the published page must keep its line "Version …", and both Workers read it.
- Neutral, because a person who is a user of two customers is still recorded once for each.

### Confirmation

A test of the issuer asserts that, with the variables set, the sign-in screen has no box, that once
signed in an account that has not accepted the current version is asked and cannot go on without
the tick, that accepting puts the version in the token, that the next sign-in goes straight
through, that an account that accepted an older version is asked again, and that without the
variables nothing asks. A test of the content server asserts that a token carrying
the current version is recorded at the first call and appears in the export, and that a token
carrying an older version is still asked to accept, and a test of the content Worker that a request
needing no terms is served while the terms page cannot be read.

## Pros and Cons of the Options

### A box on a page of the sign-in's, once signed in and only when due

- Good, because it meets every driver.
- Good, because a person who has accepted is not asked again.
- Bad, because a new person sees one more page in their sign-in.

### A box on the sign-in screen, with the version carried in the grant and recorded by the content server

- Good, because it meets every driver.
- Bad, because the box shows at every sign-in, even to a person who has accepted.

### Keep the one-time page of ADR-0039 alone

- Good, because nothing changes.
- Bad, because acceptance stays a stop of its own, after setup in Claude, where a new user meets it
  last.

### A box on the sign-in screen, with acceptance kept by the issuer

- Good, because a person who has accepted would not see the box again.
- Bad, because the issuer serves every product on the server, and it would keep a record about a
  person that no customer's export carries.

## More Information

Supersedes ADR-0039, whose one-time page this record keeps as a fallback.

**Follow-on obligations.** The deployment reference names the variables for both Workers, and the
hosted deploy passes them to both.

**Reversal cost.** Low: the box is one page of the sign-in and one property of the grant.

## Revisit when

- The closed beta ends, and the terms become the service's ordinary terms of use.
