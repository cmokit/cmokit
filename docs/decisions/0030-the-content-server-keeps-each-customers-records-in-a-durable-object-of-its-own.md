---
status: "proposed"
kind: "requirement-driven"
date: 2026-10-30
decision-makers: [maintainer]
---

# ADR-0030: The content server keeps each customer's records in a Durable Object of its own, and stores nothing it can read elsewhere

**Requirements served:** `CNT-07`, `CNT-09`, `CNT-11`, `CNT-17`, `HST-04`, `HST-10`, `HST-13`, `NFR-06`, `NFR-07`, `NFR-08`.

## Context and Problem Statement

The content server (ADR-0029) has to keep, per customer: the brand context and its versions
(ADR-0023), the pieces with their signals and posts (`CNT-07`, `CNT-17`, ADR-0025), and the customer's
connections, some of them credentials (`HST-04`). Beside it, the issuer keeps each person, their
ways in and the customers they belong to, in D1 through Better Auth (ADR-0018, ADR-0035). Nothing done for one customer reaches another's records
(`HST-10`); a customer exports everything and closes its account, which deletes it (`HST-13`); and
nothing runs or is billed while a customer is idle (`NFR-06`).

CMOKit already keeps per-customer and per-lead state in a Durable Object each (ADR-0006, ADR-0014): a
single instance, addressed by name, handling one request at a time over a SQLite database of its own,
billed for requests, rows and storage, and on Workers' free plan with daily limits of 100,000
requests, 100,000 rows written and 5 GB stored. A customer's content is small: a brand context of a
few thousand words, a few versions a month, and a handful of pieces a week.

## Decision Drivers

- Store nothing that is kept, and can be read, somewhere else.
- One customer's records cannot be addressed from another's request (`HST-10`).
- A credential is encrypted where it is kept, and never leaves except to its vendor (`HST-04`).
- Export and deletion are whole and simple (`HST-13`).
- Scales to zero, on the store CMOKit already uses (`NFR-06`).
- Every change to how records are kept is versioned, runs once and never loses a record (`NFR-08`).

## Considered Options

- A Durable Object per customer, holding only CMOKit's own records
- One Cloudflare D1 database for every customer, each row keyed by customer
- A copy of each customer's events and guests, kept in step with the event platform
- DynamoDB tables behind Lambda functions on AWS, each item keyed by customer
- One serverless Postgres database for every customer, such as Neon, each row keyed by customer

## Decision Outcome

Chosen option: "A Durable Object per customer, holding only CMOKit's own records",
because it gives each customer storage no other customer's request can address, on the store CMOKit
already relies on, and keeps the least.

> **A customer's object**, named by the customer's id, holds: the brand context's versions, each
> with who approved it, when, why and its signals; the pieces, each with its offer, format,
> audience, drafts, the words approved, any rejection and its reason, the brand context version it
> was written from, its tracked links, where and when it was posted, and its weekly result counts;
> the customer's users, of whom the hosted service offers one, the person who paid (ADR-0017),
> though they are kept as a list so that more need no change to the records; its connections, each a
> vendor, an identifier such as a Luma calendar or a PostHog project, and any credential; and its
> access as the lifecycle last set it (ADR-0017).
>
> **A person's brands**, kept by the issuer beside the person (ADR-0035), list the customers they
> belong to. The customer's object is the authority on who its users are; the person's list is an
> index of it, written in the same step, for a person to choose between their customers (`HST-10`).
>
> **Credentials** are encrypted with AES-GCM under a key that is a Worker secret of the deployment,
> and are decrypted only to call their vendor.
>
> **Requests that overlap.** The object runs one request at a time only until that request waits on
> an outside call, such as Meta, Instagram, the event platform or SendGrid; another request for the
> same customer can then run before it resumes. So a request that waited reads its records again
> before writing and changes only what it learned: results read from Meta or the event platform are
> written onto the record as it stands, never over a pause or numbers saved meanwhile. A one-time
> link is used up in the same step as the key given on it is kept. A boost is approved or changed
> one request at a time, and a second request for it is refused while the first waits on Meta, so
> one approval cannot make two campaigns. A lead stopped while its message is being sent stays
> stopped (ADR-0014).
>
> **Not stored**: events, which are read from the event platform when needed; guests' names, emails
> and answers, of which only counts per piece are kept; visual identity, footage and media; anything
> about money; any password; and the person's conversations.
>
> **Schema changes** are numbered migrations, kept in code in order (`MIGRATIONS` in the content
> package). Each runs once per customer's object, in a transaction of its own, and is recorded in the
> object's `migrations` table with its number, name and when it ran. The object runs any it has not
> recorded in its constructor, which finishes before it answers a request, so no request sees records
> part way through a change. A migration that fails is rolled back, the object stays at the last
> version that finished, and it answers nothing until the code is fixed. A migration that has shipped
> is never edited, only followed by another, and calls nothing that can still change: what it needs
> beyond SQL is a frozen copy of its own in `frozen.ts`, which imports nothing. An object whose records are newer than the code refuses
> to start, so an older deployment never writes over them. Records kept as JSON need no version of
> their own: the object's version says what shape every record in it has.
>
> **Backups.** Each night at 07:00 UTC the content server's cron trigger copies every customer's
> object, every row of every table with its schema version, to the R2 bucket `cmokit-backups`, as
> `<date>/brands/<slug>.json`, beside the issuer's records (ADR-0035) and a manifest of what was
> copied. The customers are those the issuer lists a person under, and the one that runs CMOKit's
> waitlist. Credentials stay sealed as they are kept. The bucket's lock keeps each copy from being
> changed or deleted for 90 days, by anyone, and its expiry deletes it the day after. A customer
> that fails to copy does not stop the others; the run fails after writing the manifest, so the
> failure shows in the Worker's logs. Each object's own point-in-time recovery, 30 days on
> Cloudflare, stays the first way back from a mistake; the bucket is the way back when an object, the
> namespace or the account is lost.
>
> **Restores.** The restore workflow, run by a maintainer from the Actions tab, calls the content
> server's `/operator/` path with the operator token, which the workflow derives on its runner from
> the credential key as the server derives it, so it is never stored; the server checks it before
> doing anything. It restores one customer to a restore point with its
> object's point-in-time recovery and returns the bookmark that undoes it, or rebuilds one customer
> from a night's copy: a restore point marked, then, in one transaction, every table dropped, made
> again at the copy's schema version, filled, and migrated to the latest; it returns the restore
> point's bookmark, which undoes it. Each restore then deletes again every account deleted since the restore
> point, from the deletion records ADR-0053 writes to the same bucket. A drill, quarterly and on
> demand, restores a store of its own to a point, undoes it and rebuilds the latest copy of CMOKit's
> own brand into it, checks each step, then empties it; its result is kept with the workflow run and
> in the bucket `cmokit-evidence`, whose lock keeps it for 400 days.
> Every call's whole record, who called, what was asked and what came of it, brands named, is kept
> in the locked bucket at `operator/<at>-<action>.json`; the answer the workflow prints, keeps and
> summarizes names no brand and counts failures, since the run's log is public, and the workflow
> reads the brand it is given from the run's event and masks it.
> A copy rebuilt into a store other than its brand's own leaves behind what belongs to that brand
> alone: its connections with their sealed credentials, and its one-time links, invites and Instagram
> sign-ins. So no other store can post or spend as the brand, and emptying one revokes nothing of the
> brand's at Meta.
> A restore point is the object's exact bookmark, recorded in the locked bucket at
> `points/<slug>/<at>.json` each night before the copy and before each deploy. Restores go to
> recorded points, not to a time, because the store's lookup of a time can land minutes before it.
> How to run each is in `docs/how-to/restore-a-brand.md`. The same path, with the same check, also
> answers the recorder of marketing clips (ADR-0058): `snapshot` reads a copy of one brand with the
> nightly backup's own read, leaving its people's records out, and `clip` keeps a recorded clip in the
> media bucket and links it from the beat that asked for it.
>
> Export writes the customer's object as Markdown and JSON. The JSON is every table as the nightly
> backup reads it, less credentials and their hashes, so a table added later is exported without
> anyone listing it. Closing an account deletes the customer's object, after its users are told. The server's logic is written against the same small SQL
> interface as the ledger, tested on Node's SQLite.

### Consequences

- Good, because isolation is structural: a request reaches only the objects it names, after the
  customer check.
- Good, because a customer's whole record is one object to export or delete.
- Bad, because a question across customers, such as how many pieces were posted last week, has no
  store to ask; it is answered by reading each customer's object in turn, or not at all.
- Bad, because drafts and their edits are kept for as long as the account is, and grow with use.
- Bad, because a customer's records stay in the locked bucket for 90 days after the customer is
  deleted (ADR-0053).
- Bad, because a migration reaches an object only when that object next starts, so a customer idle
  since an old deployment is upgraded on its next request, not at deploy.

### Confirmation

Tests on Node's SQLite assert that no credential is returned by any read, that export contains every
table the backup reads, row for row, and that deletion leaves nothing. Tests assert that a new object reaches the latest version
and records each migration once, that an object made before migrations were recorded upgrades and
keeps every record, that a failed migration leaves nothing of itself, and that records newer than the
code are refused. The boundary check fails the build if `frozen.ts` imports anything. Tests assert that a customer's backup holds every table with credentials still
sealed, that the nightly run copies the issuer and every customer it lists, and that one customer
failing leaves the others copied and the run failed. Tests assert that a rebuild holds exactly what
was copied at the latest version, from a copy at an older version too, that a copy newer than the code
is refused, that a copy the store can't hold leaves it as it was, that a rebuild returns the bookmark
that undoes it, that a restore deletes again only the accounts deleted after the restore point, that the
drill checks each way back and empties its store, that the restore path's answer names no brand
while its whole record is kept in the bucket, and that the restore path answers nothing to a
token other than the operator token, or to anyone when the server has no credential key. The boundary check fails the build if any package depends
on a database client.

## Pros and Cons of the Options

### A Durable Object per customer, holding only CMOKit's own records

- Good, because it meets every driver.
- Bad, because a question across customers means reading every customer's object.

### One Cloudflare D1 database for every customer, each row keyed by customer

- Good, because questions across customers are one query.
- Bad, because isolation rests on every query's `WHERE` clause, so one missing clause leaks every
  customer, and export and deletion are queries across every table.

### A copy of each customer's events and guests, kept in step with the event platform

- Good, because results would read from CMOKit with no call to the platform.
- Bad, because CMOKit would hold attendees' personal data it does not need, and a copy goes stale the
  moment someone registers.

### DynamoDB tables behind Lambda functions on AWS, each item keyed by customer

- Good, because it scales to zero and has point-in-time recovery and AWS Backup built in.
- Bad, because isolation rests on every key, as with a shared database, and its items have no schema,
  so changing their shape needs the same migrations written by hand, with no transaction across them.
- Bad, because it moves CMOKit off Cloudflare (ADR-0003), and Better Auth (ADR-0035) has no
  maintained DynamoDB adapter.

### One serverless Postgres database for every customer, such as Neon, each row keyed by customer

- Good, because questions across customers are one query, with mature migration tools and branching.
- Bad, because isolation rests on every query's `WHERE` clause, as with D1, and it adds a vendor and
  a database client to a store CMOKit already has.

## More Information

Sources: Cloudflare's [Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/),
read through search extracts on 2026-10-30; and the
[SQLite storage API](https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/), whose
`transactionSync` runs a migration as one transaction, read on 2026-12-03.

**Follow-on obligations.** The encryption key's entry in the deployment reference, and how it is
rotated. People, their ways in and the tokens the issuer issues are kept in D1 through Better Auth
(ADR-0035), not in these objects.

**Reversal cost.** Moderate: the logic stays behind its SQL interface, and another store needs an
adapter and a move of each customer's records.

## Revisit when

- Questions across customers are asked every week.
- One customer's object nears a Durable Object's storage limit.
- A customer asks for its drafts to be deleted after a period.
- A migration needs to run on every object at deploy, not when each next starts.
- Questions across customers, or a customer's own reporting, need queries a single object cannot answer.
