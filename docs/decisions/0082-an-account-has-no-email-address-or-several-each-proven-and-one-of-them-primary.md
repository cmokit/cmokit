---
status: "proposed"
kind: "requirement-driven"
date: 2026-12-23
decision-makers: [maintainer]
---

# ADR-0082: An account has no email address or several, each proven, and one of them primary

**Requirements served:** `HST-02`.

## Context and Problem Statement

A person signs in to their one CMOKit account with an email code, Instagram, Google, GitHub or Meta
(`HST-02`, ADR-0018). ADR-0018 held each account to at most one email address, because the issuer's
people are Better Auth's `user` rows, and that table has one address column:
`"email" text not null unique`. Two things follow from that column:

- An account that signs in only with Instagram or Facebook still needs a value there, so the issuer
  writes a made-up address at `no-email.cmokit.invalid` (`providers.ts`).
- Joining two accounts that have each proven an address keeps one address and drops the other without
  a word, so the person can no longer sign in with it (#247).

Identity products separate the three things that column runs together, as their documentation stood
in December 2026:

- **The person** has a stable id, never an email address. WorkOS: "stop using email as a primary
  key".
- **Ways in** are records of their own, one per provider and that provider's subject id. CMOKit's
  `account` table already holds them.
- **Email addresses** are records of their own too. Clerk gives a user a list of addresses and a
  primary one; GitHub lets a person add "as many email addresses to your account as you like". Each
  address is proven before it counts, and belongs to one person.
- **No address is required** when there is another way in: Clerk lets an app sign people in with a
  social provider alone, and asks for an address only when the app requires one. Supabase lets a
  person who signs in only with a provider add a second way in, so losing that provider doesn't lose
  the account.
- **Joining two accounts** needs proof of both (Auth0), keeps what both had, and refuses a clash
  rather than merging it quietly (WorkOS).

What each provider sends: Instagram's user has no email field. Facebook's address is never taken as
proven (ADR-0018). Google and GitHub say whether the address they send is verified. LinkedIn's sign-in
sends an address and whether it is verified, both optional; CMOKit has no LinkedIn sign-in yet.

An account with no address loses only two things in CMOKit: signing in by code, and a way back in if
its one way in stops working. Activation also works by the Instagram account a person proved
(ADR-0048), Stripe's checkout asks for its own receipt address (ADR-0017), and CMOKit sends no other
mail.

## Decision Drivers

- No one needs an email address to have an account (`HST-02`).
- Every address a person has proven signs them in, and joining two accounts loses none of them.
- An address belongs to one account, so an address never decides between two people.
- The model is the one identity products use, not one of CMOKit's own.
- Better Auth keeps owning codes, provider sign-ins, sessions and the protocol (ADR-0018, ADR-0035).

## Considered Options

- A table of email addresses of the issuer's own, beside Better Auth's `user` table
- One address per account, refusing a join that would drop one
- Each address as a Better Auth `account` row with an `email` provider
- A change to Better Auth's `user` table, through a fork or patch
- A bought identity service with several addresses per person, such as Clerk or WorkOS

## Decision Outcome

Chosen option: "A table of email addresses of the issuer's own, beside Better Auth's `user` table",
because it is the model identity products use, it changes nothing Better Auth owns, and it lets an
account have no address at all.

> The issuer keeps a person's email addresses in a table of its own, in its D1 database beside Better
> Auth's tables: the person, the address in lower case, when it was proven, and whether it is primary.
> An address is in the table only once proven, and belongs to one person: the table refuses a second.
> An account has none, one or several; when it has any, one is primary. The first address an account
> proves is its primary; the person makes another primary on the account page, removes any but the
> primary, and can't remove their last way in.
>
> An address proven by code signs in to the account that holds it, or makes a new account when none
> does. Google and GitHub, at an address they say is verified, reach the account that holds it, as
> ADR-0018 says, and an account one of them makes starts with that address as its primary. LinkedIn,
> when it is a way in, does the same when it says the address is verified. Facebook's and Instagram's addresses
> are never added. Adding an address another account holds is refused; the person joins the two
> accounts instead.
>
> Joining two accounts moves the ways in and the addresses of the one that is deleted to the other,
> whose primary stays primary. Activation is decided by any address the account has proven, or by its
> Instagram account (ADR-0048). Deleting an account erases its addresses with it (ADR-0053).
>
> Better Auth's `user.email` holds the primary address, and an account with none holds a value at
> `no-email.cmokit.invalid` there only because the column can't be empty. That value is never an
> address: it is never shown, sent to, counted, or used to find an account.

### Consequences

- Good, because an account needs no address, and Instagram alone is enough to have one.
- Good, because joining two accounts drops nothing, and every address a person proved signs them in.
- Good, because Better Auth's own tables and code are unchanged.
- Bad, because the issuer keeps `user.email` in step with the primary address itself, in the same
  writes.
- Bad, because an account with one way in and no address is lost if that way in stops working, so the
  account page suggests a second way in while an account has only one.

### Confirmation

Tests in the issuer check that: a migration fills the table from every address already proven and
from no value at `no-email.cmokit.invalid`; a code at any address an account holds signs in to that
account; a second account can't hold an address; joining two accounts that each proved an address
keeps both on the account that stays, and its primary; making another address primary changes
`user.email` with it; the primary and the last way in can't be removed; and an account made with
Instagram has no address. Tests of the account page check the list, its primary, and the suggestion
of a second way in.

## Pros and Cons of the Options

### A table of email addresses of the issuer's own, beside Better Auth's `user` table

- Good, because it is how Clerk, GitHub and WorkOS keep addresses: many per person, each proven, one
  primary, each on one person.
- Good, because Better Auth's tables and code stay as Better Auth ships them.
- Bad, because finding the account for a code's address is the issuer's own step before Better Auth
  checks the code.

### One address per account, refusing a join that would drop one

- Good, because it is the smallest change from ADR-0018.
- Bad, because a person who proved two addresses can't have one account, which no identity product
  asks of anyone.
- Bad, because Instagram accounts still carry a made-up address.

### Each address as a Better Auth `account` row with an `email` provider

- Good, because addresses would sit beside the other ways in.
- Bad, because Better Auth reads and writes `account` rows for its own providers, linking and
  unlinking them, and a row it didn't make is one it can change or drop.
- Bad, because a way in has no primary, so the primary would still need a place of its own.

### A change to Better Auth's `user` table, through a fork or patch

- Good, because one table would hold the person and their addresses.
- Bad, because every Better Auth upgrade would need the change made again, in code that signs people
  in.

### A bought identity service with several addresses per person, such as Clerk or WorkOS

- Good, because addresses, primaries and linking come built.
- Bad, because ADR-0018 refuted a bought service: it doesn't scale to zero on Cloudflare alone, and
  it makes sign-in depend on another company.

## Revisit when

- Better Auth supports several addresses per person, or a person with no address.
- CMOKit sends mail to a person other than sign-in codes, which would need to say which address it
  goes to.
- Passkeys or second factors are built, which give an account with one provider a way back in.
