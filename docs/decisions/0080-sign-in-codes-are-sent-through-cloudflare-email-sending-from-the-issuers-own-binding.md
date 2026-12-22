---
status: "proposed"
kind: "requirement-driven"
date: 2026-12-22
decision-makers: [maintainer]
---

# ADR-0080: Sign-in codes are sent through Cloudflare Email Sending, from the issuer's own binding

**Requirements served:** `HST-02`, `NFR-05`, `NFR-06`.

## Context and Problem Statement

The issuer signs a person in with a six-digit code sent to their address (ADR-0018). It needs
something to send that mail. The code was written for SendGrid, the sender ADR-0015 chose for lead
sequences, with a Mail Send key as a Worker secret. Hosted CMOKit has never had that key, so email
codes have never been on, and a person activated from a waitlist by their address alone can't sign
in.

A sign-in code is transactional mail: one message, to one person, who just asked for it. It needs no
unsubscribe group, no marketing allowance and no event webhook. CMOKit runs on Cloudflare
(ADR-0003, ADR-0016), on the Workers Paid plan. As Cloudflare's documentation stood on 2026-12-22,
that plan includes Email Sending: 3,000 messages a month, then $0.35 per 1,000, sent from a Worker
through a `send_email` binding, from a domain set up for sending in its own Cloudflare zone, with no
key. Email Sending is in beta.

## Decision Drivers

- Codes are on as soon as hosted CMOKit is deployed, with no key for anyone to make, keep or rotate
  (`NFR-05`).
- Nothing but the issuer can send as the code address.
- Nothing to pay when no one signs in, and no vendor beyond Cloudflare, which CMOKit already runs
  on (`NFR-06`).
- A code's mail is plain and transactional, in no unsubscribe group (ADR-0018).

## Considered Options

- Cloudflare Email Sending, through the issuer's `send_email` binding
- SendGrid, with a Mail Send key of the issuer's own
- Cloudflare Email Sending, through its REST API with an API token

## Decision Outcome

Chosen option: "Cloudflare Email Sending, through the issuer's `send_email` binding", because it
needs no key, is part of the plan CMOKit already runs on, and the binding can be held to the one
address codes come from.

> The issuer's Worker sends each code through its `send_email` binding `EMAIL`, from `MAIL_FROM`,
> `signin@cmokit.ai`, as plain text with the code in the subject. The binding allows that sender
> alone. `cmokit.ai` is set up for Email Sending in its Cloudflare zone, which adds the sending
> subdomain's SPF and DKIM records and leaves the domain's own mail records as they are. Email codes
> are on when the binding and `MAIL_FROM` are both there. Lead sequences stay on SendGrid
> (ADR-0015).

### Consequences

- Good, because email codes need no secret, so nothing has to be made by hand before they work.
- Good, because the binding refuses any other sender, so the issuer can't be made to send as anyone
  else.
- Bad, because Email Sending is in beta, and its limits or behavior can change.
- Bad, because the codes and the leads' sequences go out through two senders, each with its own
  reputation.
- Neutral, because a different sender is another adapter behind `CodeMail`.

### Confirmation

The issuer's tests send codes through a stand-in for the binding and check what it was given: the
sender, the one recipient, the code in the subject and the text, and no HTML. A sign-in with no
binding offers no email code. The binding's `allowed_sender_addresses` in
`hosted/issuer/wrangler.jsonc` limits the sender at Cloudflare, and is kept by review.

## Pros and Cons of the Options

### Cloudflare Email Sending, through the issuer's `send_email` binding

- Good, because the binding takes no key.
- Good, because it can be held to one sender address.
- Good, because it is included in Workers Paid, which covers more codes than hosted CMOKit sends.
- Bad, because it is in beta.

### SendGrid, with a Mail Send key of the issuer's own

The code already sent through it, and ADR-0015 already uses SendGrid for lead sequences.

- Good, because it is a mature service with a known reputation.
- Bad, because it needs a key, made by hand in SendGrid and kept as a secret, which hosted CMOKit has
  never had, so codes have never been on.
- Bad, because it is a second vendor account, with its own domain authentication, for mail
  Cloudflare already sends for the plan's price.

### Cloudflare Email Sending, through its REST API with an API token

- Good, because it would work from outside a Worker.
- Bad, because it needs an API token as a secret, which the binding makes unnecessary for a Worker.

## More Information

**Follow-on obligations.** `cmokit.ai` stays set up for Email Sending in its zone. A self-hosted
issuer sets its own domain up the same way and points `MAIL_FROM` and the binding's allowed sender at
it.

**Reversal cost.** Low: `CodeMail` is one function, and moving back to SendGrid or to another sender
is a new adapter and one line in the Worker.

## Revisit when

- Email Sending leaves beta with terms that change its price or limits for transactional mail.
- Codes from Email Sending are found going to spam, or fail to arrive, for a mail provider people
  sign in with.
