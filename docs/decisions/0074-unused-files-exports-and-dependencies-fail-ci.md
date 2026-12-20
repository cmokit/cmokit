---
status: "proposed"
kind: "substrate"
date: 2026-12-20
decision-makers: [maintainer]
---

# ADR-0074: Unused files, exports and dependencies fail CI

## Context and Problem Statement

The compiler reports an unused local or parameter (ADR-0007), but not an export nothing imports, a
file nothing reaches, or a dependency nothing uses. Each of those costs a reader time and an agent
context: code that looks in use, and a package that looks needed, when neither is. A first run, with
the real entry points named, finds about 100 unused exports and types, a dependency listed in the
wrong package, and three used without being listed.

## Decision Drivers

* Code nothing uses goes, or is never added.
* Every dependency is listed where it is used, and only there.
* One check for files, exports and dependencies, run on every pull request.
* No change to what a published package offers its users.

## Considered Options

* knip, configured with the repository's real entry points
* The compiler's own unused checks alone
* depcheck for dependencies, and nothing for exports

## Decision Outcome

Chosen option: **knip, configured with the repository's real entry points.**

> `knip.json` names each workspace's entry points: its package exports and command, its tests, the
> cards' pages, the hosted Workers, the browser flows and the scripts. `npm run check:unused`, part of
> `npm run check`, runs knip and fails on an unused file, export, type or dependency, an unlisted
> dependency, or an unlisted command other than the system tools the recorder and renderer run. An
> export kept only because a published contract names it (ADR-0071) is marked as an entry, or
> `@public` with the reason, until the contracts cover only what a package's exports reach.

### Consequences

* Good, because dead code and stray dependencies fail the pull request that would add them.
* Good, because each package lists what it uses, so a package installs alone.
* Bad, because a new kind of entry point, such as a new card or Worker, needs a line in `knip.json`.
* Neutral, because three modules of the published packages stay entries for now, since their
  declarations are in the contracts though no user can import them.

### Confirmation

`npm run check:unused` runs in CI's check job, as part of `npm run check`.

## Pros and Cons of the Options

### knip, configured with the repository's real entry points

* Good, because it covers files, exports, types and dependencies in one run, across workspaces.
* Bad, because it is one more development dependency.

### The compiler's own unused checks alone

* Good, because nothing to add.
* Bad, because it sees one file at a time, so an unused export or file passes.

### depcheck for dependencies, and nothing for exports

* Good, because it is small.
* Bad, because it leaves unused exports and files, which are most of what is found.

## Revisit when

* The contracts cover only what a package's exports reach, so the entries kept for them can go.
* The compiler reports unused exports itself.
