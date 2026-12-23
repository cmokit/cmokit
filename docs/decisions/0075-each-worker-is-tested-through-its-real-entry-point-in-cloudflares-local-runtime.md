---
status: "proposed"
kind: "substrate"
date: 2026-12-20
decision-makers: [maintainer]
---

# ADR-0075: Each Worker is tested through its real entry point in Cloudflare's local runtime

## Context and Problem Statement

The unit tests (ADR-0064) run each Worker's logic in Node, through the factories the packages export,
with stand-ins for Cloudflare's bindings. What they cannot run is a Worker as it is deployed: its
wrangler configuration, its entry point, the modules wrangler bundles into it (the cards' pages and
the fonts), its Durable Objects, its database and its bindings' names. The hosted entry points could
not be loaded in Node at all, so they sat on the list of untested files, and a wrong binding name, a
missing export or a broken bundle rule would be found only by deploying.

## Decision Drivers

* Each deployed Worker runs in a test, as deployed, before it is merged.
* No Cloudflare account, token or network in the tests: outside services have stand-ins.
* Node's test runner, as for every other test (ADR-0007).
* Fast enough for every pull request that changes code.

## Considered Options

* Each Worker started from its wrangler configuration in the local runtime, through wrangler, from
  Node's test runner
* Miniflare configured by hand for each Worker
* Cloudflare's Vitest pool
* Deploying to a preview and testing that

## Decision Outcome

Chosen option: **each Worker started from its wrangler configuration in the local runtime, through
wrangler, from Node's test runner.**

> `test/workers/` holds a test file for each deployed Worker: hosted CMOKit's content server and
> issuer, and the starter site's edge and lifecycle. Each starts the Worker from its own
> `wrangler.jsonc` with wrangler's `unstable_startWorker`, which bundles its entry point as a deploy
> would and runs it in workerd with the bindings it declares, local, with containers off. A variable
> naming an outside service is replaced by a stand-in on this machine, or emptied. The tests reach
> each Worker at its own addresses and check that its pieces are wired: its metadata, its refusals,
> its fonts, its database and its objects. Hosted CMOKit's two Workers also run together, in
> `test/workers/hosted.test.ts`, sharing a local registry so the content server reaches the issuer
> over its service binding as deployed, with a stand-in Worker for Email Sending: there the account
> page's sign-in, activation, adding a brand, the nightly backup with a rebuild from it, and deleting
> an account run across the binding. `npm run test:workers` runs them; CI runs it after the
> build, which makes the pages the content server bundles. Code that runs only in Cloudflare's
> runtime, the hosted entry points and the fonts they bundle, has no Node coverage area; everything
> those entry points wire up keeps its unit tests and floors.

### Consequences

* Good, because a broken configuration, bundle or binding fails the pull request, not the deploy.
* Good, because the hosted entry points leave the list of untested files.
* Bad, because the tests need the build first, so they run in the build job, not with `npm test`.
* Bad, because `unstable_startWorker` is wrangler's own API and may change with a wrangler release.
* Neutral, because the local runtime keeps no point-in-time history of an object's store, so a
  restore to a restore point and its undo stay tested at the package's level.

### Confirmation

The build job in `.github/workflows/ci.yml` runs `npm run test:workers` after `npm run build`.

## Pros and Cons of the Options

### Each Worker started from its wrangler configuration in the local runtime, through wrangler

* Good, because the configuration under test is the one deployed, so nothing is restated.
* Good, because each Worker starts in a second or two.
* Bad, because it depends on an API wrangler marks unstable.

### Miniflare configured by hand for each Worker

* Good, because Miniflare's options are stable.
* Bad, because each Worker's bindings and bundle rules would be written twice, and could differ.

### Cloudflare's Vitest pool

* Good, because it is Cloudflare's own recommendation.
* Bad, because it needs Vitest beside Node's test runner, a second runner to learn and keep.

### Deploying to a preview and testing that

* Good, because it is the real platform.
* Bad, because it needs an account, a token and the network in CI, and leaves preview Workers behind.

## Revisit when

* wrangler's API for starting a Worker is stable, or changes.
* Two Workers can run beside each other with their binding wired, so the account page can be tested
  across it.
