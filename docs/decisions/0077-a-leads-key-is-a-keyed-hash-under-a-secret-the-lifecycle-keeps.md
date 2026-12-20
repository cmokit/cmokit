---
status: "proposed"
kind: "requirement-driven"
date: 2026-12-20
decision-makers: [maintainer]
---

# ADR-0077: A lead's key is a keyed hash of their address, under a secret the lifecycle makes and keeps

**Requirements served:** `LEAD-01`, `LEAD-03`, `LEAD-04`.

## Context and Problem Statement

A lead's key names their Durable Object (ADR-0014), lives in their cookie so a later conversion can
end their sequence, and makes their referral code. The same address has to give the same key, so a
person who signs up twice is one lead. The key was a plain SHA-256 of the address, made in the edge.
Anyone who knew an address could work out its key, set it in their own cookie, and end that person's
sequence, and the cookie could be read by every script on the site's pages.

## Decision Drivers

* Knowing someone's address is not enough to act as their lead.
* The same address still gives the same key, with no lookup of its own.
* No setting for a site to make: a site deploys as it does today.
* Only the edge reads the lead's cookie.

## Considered Options

* A keyed hash under a secret the lifecycle makes on first use and keeps in a Durable Object
* A keyed hash under a secret the site's deploy sets
* A random key per lead, found again through an index from address to key
* A plain hash of the address, as before

## Decision Outcome

Chosen option: **a keyed hash under a secret the lifecycle makes on first use and keeps in a Durable
Object.**

> A lead's key is HMAC-SHA-256 of their address, trimmed and lowercased, under a 32-byte random
> secret. The lifecycle makes the secret the first time it needs one and keeps it in one object of
> its lead class, named `keys`, so the secret never leaves the site's own storage and no one sets it.
> The edge sends the lifecycle the lead without a key, and the lifecycle answers with the key. The
> edge keeps that key in the lead's cookie, marked `HttpOnly`, and makes the referral code from it. A
> lead the lifecycle cannot capture gets no cookie and no referral link, and the conversion is still
> recorded.

### Consequences

* Good, because an address alone names no lead, and the cookie is out of reach of the page's scripts.
* Good, because a site's deploy is unchanged.
* Bad, because a conversion that captures a lead now waits for the lifecycle's answer.
* Bad, because a lead captured before this change keeps its old key: their sequence runs on, and
  joining again makes a new lead.

### Confirmation

`packages/lifecycle/test/keys.test.ts` checks that the secret is made once and kept and that a key is
the HMAC of the address under it, against Node's own HMAC. The lifecycle's tests check that a
captured lead is answered with its key; the edge's check that the cookie carries the key the
lifecycle answered with, marked `HttpOnly`, and that a lead the lifecycle refuses gets no cookie.

## Pros and Cons of the Options

### A keyed hash under a secret the lifecycle makes and keeps

* Good, because nothing is set by hand, and the secret is made where it is used.
* Bad, because each capture reads the secret from its object, one more call.

### A keyed hash under a secret the site's deploy sets

* Good, because the secret is read from the environment, with no extra call.
* Bad, because every site has one more secret to make and set before it can capture a lead.

### A random key per lead, found again through an index

* Good, because the key says nothing about the address.
* Bad, because every capture and every stop goes through one more object holding every address.

### A plain hash of the address

* Good, because the edge makes the key with no call.
* Bad, because anyone who knows the address can end that person's sequence.

## Revisit when

* A lead's key has to be checked somewhere the lifecycle cannot answer.
