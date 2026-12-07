---
status: "proposed"
kind: "requirement-driven"
date: 2026-10-30
decision-makers: [maintainer]
---

# ADR-0019: Setup is a conversation in Claude, and every credential is given on a page, never in the conversation

**Requirements served:** `HST-03`, `HST-04`, `HST-05`, `HST-10`, `NFR-05`.

## Context and Problem Statement

A hosted customer sets CMOKit up by talking to Claude, including subscribing and connecting its
event platform (`HST-03`). Setting up means paying for CMOKit, and giving CMOKit access to what is
the customer's: its event platform's calendar and, for a site running CMOKit's engine, read access to
its analytics (ADR-0036). Some vendors grant that access through OAuth or an app install, where the
credential goes from the vendor to CMOKit and the person only clicks. Others issue a key the person must copy:
Luma's API key is one per calendar and grants full access to it, with no read-only key documented.

A credential a customer gives CMOKit never passes through a conversation with a model (`HST-04`), as
CMOKit's own secrets never do (`NFR-05`). A key pasted into a chat sits in the conversation's history
and is sent to the model with every later turn. The person's Claude reaches CMOKit through an
authorization the person grants by signing in, never through a key they copy (`HST-05`).

## Decision Drivers

* The person never leaves the conversation for longer than one page.
* No credential is ever typed into, shown in, or returned to the conversation (`HST-04`).
* A link the conversation shows cannot be used by anyone but the person it was made for, for any
  customer but the one they act for (`HST-10`).
* Nothing to build that a vendor's own authorization already does.

## Considered Options

* The conversation drives setup; each credential is granted on the vendor's own authorization page,
  or entered on a page of CMOKit's, through a link the conversation shows
* A setup wizard on CMOKit's website, with Claude used only after it
* The person pastes each key into the conversation, and a tool stores it
* The person connects each vendor to their own Claude, and CMOKit holds no credential at all

## Decision Outcome

Chosen option: "The conversation drives setup; each credential is granted on the vendor's own
authorization page, or entered on a page of CMOKit's, through a link the conversation shows",
because it keeps setup a conversation while every credential travels from the vendor or the person
straight to CMOKit.

> The content skill asks CMOKit what is set up and what is missing. For each missing connection,
> CMOKit returns a link, made for that person and that customer, that expires within minutes and
> works once. The link opens the vendor's own page (an OAuth consent, or Stripe's hosted checkout
> for CMOKit's own subscription, whose link the lifecycle makes (ADR-0017)) or, for a vendor that
> only issues keys, a page of CMOKit's with one field. CMOKit verifies the credential with the
> vendor, keeps it encrypted in the customer's object (ADR-0030), and tells the conversation only
> that the connection works, never the credential. The MCP server has no tool that accepts a
> credential, and its instructions tell the model to stop a person who starts pasting one.
>
> Where CMOKit has its account page (ADR-0041), each connection has a page there, which names the
> brand: `/events/connect`, `/instagram/connect` and `/meta/connect`. A missing connection's link
> opens its page, whose button starts the vendor's sign-in or makes the one-time link to the key's
> page. A connection that is there gives its page too, which shows what it is connected as and
> disconnects it. The conversation and its cards only link to these pages; no tool connects or
> disconnects anything. Without the account page, the key's page is linked straight from the
> conversation, and a connection is disconnected nowhere else.

Setup, one connection at a time:

```mermaid
sequenceDiagram
  autonumber
  actor U as Person
  participant C as Content skill
  participant S as Content server
  participant P as One-time page
  participant V as Stripe, Luma or PostHog
  participant L as CMOKit lifecycle

  C->>S: account_status
  S-->>C: what is missing, and a one-time link for each
  C-->>U: open this link, never paste a key here
  alt Subscription
    S->>L: a checkout link for the person (ADR-0017)
    L-->>S: the link
    U->>V: Stripe's hosted Checkout, trial starts
    V->>L: subscription event
    L->>S: grant access
  else A vendor with OAuth
    U->>V: the vendor's consent page
    V-->>S: credential
  else A vendor with keys only, Luma or PostHog
    U->>P: CMOKit's one-field page (ADR-0032, ADR-0036)
    P->>S: the key
  end
  S->>V: verify the credential
  S->>S: encrypt it into the customer object (ADR-0030)
  S-->>C: the connection works, nothing more
  C-->>U: offer a design system and the weekly task (ADR-0021, ADR-0027)
```

### Consequences

* Good, because no credential is ever in a conversation's history or a model's context.
* Good, because a vendor's own consent page tells the person, in the vendor's words, what CMOKit is
  being given.
* Bad, because CMOKit serves a few pages of its own: one for each vendor that only issues keys.
* Bad, because a person on a phone switches to a browser and back for each connection.
* Neutral, because a credential given on CMOKit's page is still a secret CMOKit holds, which the
  deployment reference and the rules on secrets must now name.

### Confirmation

Tests assert that no MCP tool's input schema accepts a credential, that a link is refused after use,
after expiry and for another person or customer, and that no tool result or log carries a stored
credential. They also assert that `account_status` links each connection to its page on the account
page, that each page connects and disconnects its connection, and that no MCP tool disconnects one.

## Pros and Cons of the Options

### The conversation drives setup; each credential is granted on the vendor's own authorization page, or entered on a page of CMOKit's, through a link the conversation shows

* Good, because it meets every driver.
* Bad, because a key-only vendor still needs the person to copy a key, if only into CMOKit's page.

### A setup wizard on CMOKit's website, with Claude used only after it

* Good, because every step is on one site, designed once.
* Bad, because it breaks `HST-03`: setup becomes a website to learn, beside the conversation the
  customer already works in.

### The person pastes each key into the conversation, and a tool stores it

* Good, because it is the least to build and never leaves the chat.
* Bad, because the key is then in the conversation's history and the model's context, which `HST-04`
  forbids.

### The person connects each vendor to their own Claude, and CMOKit holds no credential at all

* Good, because CMOKit would hold no customer secrets. Luma, for one, offers an MCP server of its own.
* Bad, because CMOKit's hosted pieces, such as attributing registrations to pieces, could then only
  run inside a conversation, with every guest's personal data passing through the model.
* Bad, because each vendor's connector is different, so the skill would need to know each one.

## More Information

Sources: Luma's [API getting started](https://docs.luma.com/reference/getting-started-with-your-api)
and [MCP server](https://help.luma.com/p/mcp), read through search extracts on 2026-10-30.

**Follow-on obligations.** `NFR-05` says CMOKit's own secrets are supplied by the deploying
environment, and `HST-04` covers a customer's credentials. CLAUDE.md's rule that secrets are
supplied by the deploying environment only needs the same narrowing once this record is accepted.

**Reversal cost.** Low: the links and pages are a thin layer over the connections they create.

## Revisit when

* Every vendor CMOKit connects offers OAuth, so CMOKit's key pages can go.
* Claude offers a way for a connector to collect a credential from the person outside the
  conversation.
