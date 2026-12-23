---
status: "proposed"
kind: "requirement-driven"
date: 2026-12-23
decision-makers: [maintainer]
---

# ADR-0084: Hosted CMOKit's Workers send every event to a tail Worker that keeps a year of logs and emails on failures

**Requirements served:** `NFR-05`, `NFR-06`.

## Context and Problem Statement

On Dec 21 sign-in and the account page failed for about eight minutes, and a person found it, not an
alert. Hosted CMOKit is the issuer and the content server (ADR-0016), each with Workers Logs on, which
keeps a few days of events and sends nothing anywhere. SOC 2 asks for logs kept 12 months, safe from
change, and for failures to reach someone within minutes. Cloudflare's error-rate notifications are
for Enterprise plans, its health checks for paid zones, and Workers Issues sends only to coding agents,
webhooks, chat and incident tools, set up by hand in the dashboard. Workers Logpush can write to R2,
but only with an R2 access key, a credential this repository would have to make and keep. Nothing may
run while CMOKit has no traffic (`NFR-06`), and no secret or token may be kept in a log (`NFR-05`).

## Decision Drivers

* A failure reaches the operator within minutes, without a person watching.
* A log line can be read for 12 months, and no one can change or delete it before then.
* With no traffic, nothing runs (`NFR-06`).
* No new credential, service or account.
* A log line never holds a token, a code or a header (`NFR-05`).
* Set up in code, by the deploy, with nothing done by hand.

## Considered Options

* A tail Worker, `cmokit-watch`, that every hosted Worker names as its tail consumer, writing lines to
  a locked R2 bucket and emailing through Email Sending
* Workers Logpush to R2, with Workers Issues automations for alerts
* An outside logging and alerting service
* Workers Logs as it is, read when something goes wrong

## Decision Outcome

Chosen option: **a tail Worker**, because it needs only bindings the account already has, runs only
when another Worker does, and is all in this repository.

> The issuer and the content server name `cmokit-watch` in `tail_consumers`, so each of their events
> goes to it. For each batch it writes one line per event to the bucket `cmokit-logs`, under
> `logs/<year>/<month>/<day>/<hour>/`: the Worker, the time, the outcome, the method, the path without
> its query, the status, the exceptions, and what the code logged. Headers and query strings are never
> kept. The bucket's lock keeps everything under `logs/` from being changed or deleted for 366 days,
> and its expiry deletes each line the day after.
>
> A failure is an outcome other than `ok`, an exception, or a status of 500 or more. When a batch holds
> one, the watch emails the address in the deploy's `ALERT_EMAIL` from `alerts@cmokit.ai`, naming each
> Worker that failed and listing the first five, unless it sent one in the last 15 minutes. It records
> when it sent under `state/`, outside the lock, and only once the mail went, so a failed send is tried
> again by the next failure.
>
> The deploy makes the bucket, its lock and its expiry if missing, and deploys the watch before the
> issuer, since a Worker can name only a tail consumer that exists. Without `ALERT_EMAIL`, lines are
> still kept, and the deploy says no one is emailed.

### Consequences

* Good, because an outage like Dec 21's, where every request threw, alerts within a minute.
* Good, because a year of logs is kept where no token can change it, with no credential made for it.
* Good, because the watch runs only when another Worker does, so an idle CMOKit costs nothing more.
* Bad, because a Worker that never runs, as when its domain or certificate fails, sends no events and so
  no alert. A check from outside would catch that, but it runs whether or not anyone uses CMOKit.
* Bad, because one R2 write per batch adds a small cost that grows with traffic.
* Neutral, because what the code logs is kept as logged, so code must keep secrets out of its logs, as
  CLAUDE.md already says.

### Confirmation

`packages/content/test/watch.test.ts` checks what a line keeps and leaves out, what counts as a failure,
where a batch is kept, what an alert says, and that alerts wait out the quiet period. The
`tail_consumers` lines are in `hosted/issuer/wrangler.jsonc` and `hosted/content/wrangler.jsonc`, and
the bucket's lock and expiry in `.github/workflows/deploy-hosted.yml`.

## Pros and Cons of the Options

### A tail Worker writing to a locked bucket

* Good, because its R2 and send_email bindings need no key.
* Good, because what it keeps and when it alerts is code, tested like any other.
* Bad, because it is one more Worker to deploy, and it must deploy first.

### Workers Logpush to R2, with Workers Issues automations

* Good, because Cloudflare writes the logs itself, and Issues groups failures.
* Bad, because Logpush to R2 needs an R2 access key the repository would make and keep.
* Bad, because Issues automations are set up by hand in the dashboard and send no email.

### An outside logging and alerting service

* Good, because it can also check from outside that a host answers.
* Bad, because it is a new vendor, account and credential, and the logs leave Cloudflare.

### Workers Logs as it is

* Good, because it needs nothing.
* Bad, because nothing alerts, and its events are gone long before 12 months.

## Revisit when

* The operator wants a check from outside that runs with no traffic, which needs a change to `NFR-06`.
* Cloudflare offers Logpush to R2 through a binding, or alerts on Workers errors on this plan.
